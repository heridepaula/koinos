"use server";

import { refresh } from "next/cache";
import { ActionError, authActionClient } from "@/features/auth/server";
import { withLock } from "@/shared/db/lock";
import { formatMonth } from "@/shared/lib/format";
import {
  addMonths,
  currentMonthKey,
  monthKeyOfTradeDate,
  parseTradeDate,
  todayTradeDate,
} from "@/shared/lib/time";
import { isCardCategory } from "./domain/card-categories";
import { INFLOW_IGNORED, isInflowCategory } from "./domain/bank-inflows";
import { renameName } from "./domain/merchant-groups";
import { PASS_THROUGH, PASS_THROUGH_PREPAID } from "./domain/pass-through";
import { buildCategories, DEFAULT_CATEGORIES } from "./domain/categories";
import { recurringSuggestions } from "./domain/recurring";
import { maxTurnoverAporte, pendingTurnover } from "./domain/turnover";
import type { CashEntry } from "./domain/types";
import {
  categoryProblem,
  entryProblem,
  startedProblem,
  startMonthProblem,
  unhideProblem,
} from "./domain/validate";
import { replayCashFlow } from "./domain/view";
import {
  cardCategoryInputSchema,
  categoryInputSchema,
  deleteEntrySchema,
  entryInputSchema,
  launchRecurringSchema,
  settingsInputSchema,
  turnoverInputSchema,
  inflowCategoryInputSchema,
  merchantGroupInputSchema,
} from "./schemas";
import {
  applyTurnoverAporte,
  countEntriesOfCategory,
  deleteCashFlowEntry,
  findCashFlowSettings,
  insertCashFlowEntries,
  insertCustomCategory,
  listCashFlowEntries,
  listCustomCategories,
  markTurnoverReviewed,
  saveCardRule,
  saveCashFlowSettings,
  updateCashFlowEntry,
  updateCustomCategory,
  acceptMerchantGroup,
  declineMerchantGroup,
} from "./server/cash-flow-repo";
import { loadCashFlowState } from "./server/cash-flow-state";

// As escritas do fluxo de caixa (spec §8.2). Toda regra que depende do que está gravado é refeita
// aqui, no servidor, com o estado lido na hora.

const NOT_CONFIGURED = "Configure o fluxo de caixa primeiro.";
const ALREADY_CLOSED = "Esse mês já foi fechado.";

/** As padrão que o dono pode esconder (as obrigatórias, não). */
const HIDEABLE = new Set(DEFAULT_CATEGORIES.filter((c) => !c.required).map((c) => c.key));

const earliestMonth = (entries: readonly CashEntry[]) =>
  entries.reduce<string | null>((earliest, entry) => {
    const month = monthKeyOfTradeDate(entry.date);
    return earliest === null || month < earliest ? month : earliest;
  }, null);

/** Cria ou atualiza a configuração (início, teto, reserva, cobertura e categorias escondidas). */
export const saveCashFlowSettingsAction = authActionClient
  .metadata({ actionName: "saveCashFlowSettings" })
  .inputSchema(settingsInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { portfolioId } = ctx.tenant;
    const { initial = false, ...input } = parsedInput;
    const [current, entries, customs] = await Promise.all([
      findCashFlowSettings(portfolioId),
      listCashFlowEntries(portfolioId),
      listCustomCategories(portfolioId),
    ]);
    const hiddenCategories = [...new Set(input.hiddenCategories)].filter((key) =>
      HIDEABLE.has(key),
    );
    const problem =
      startedProblem({ initial, configured: current !== null }) ??
      startMonthProblem(input.startMonth, earliestMonth(entries), currentMonthKey(new Date())) ??
      unhideProblem(buildCategories(customs, hiddenCategories), hiddenCategories);
    if (problem) throw new ActionError(problem);
    await saveCashFlowSettings(portfolioId, { ...input, hiddenCategories });
    refresh();
    return { ok: true as const };
  });

/** Registra um lançamento novo ou edita um existente (com `id`). */
export const saveCashFlowEntryAction = authActionClient
  .metadata({ actionName: "saveCashFlowEntry" })
  .inputSchema(entryInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { portfolioId } = ctx.tenant;
    const [settings, entries, customs] = await Promise.all([
      findCashFlowSettings(portfolioId),
      listCashFlowEntries(portfolioId),
      listCustomCategories(portfolioId),
    ]);
    if (!settings) throw new ActionError(NOT_CONFIGURED);
    const existing = parsedInput.id
      ? entries.find((entry) => entry.id === parsedInput.id)
      : undefined;
    if (parsedInput.id && !existing) throw new ActionError("Lançamento não encontrado.");
    const categories = buildCategories(customs, settings.hiddenCategories);
    const category = categories.get(parsedInput.category);
    const date = parseTradeDate(parsedInput.date);
    const problem = entryProblem({
      category,
      keepCategory: existing?.category ?? null,
      date,
      startMonth: settings.startMonth,
      today: todayTradeDate(new Date()),
    });
    if (problem || !category) throw new ActionError(problem ?? "Categoria não encontrada.");
    const entry = {
      direction: category.direction,
      category: category.key,
      amount: parsedInput.amount,
      date,
      description: parsedInput.description,
      recurring: parsedInput.recurring,
    };
    if (existing) {
      const updated = await updateCashFlowEntry(portfolioId, existing.id, entry);
      if (!updated) throw new ActionError("Lançamento não encontrado.");
    } else {
      await insertCashFlowEntries(portfolioId, [entry]);
    }
    refresh();
    return { ok: true as const };
  });

/** Exclui um lançamento desta carteira. */
export const deleteCashFlowEntryAction = authActionClient
  .metadata({ actionName: "deleteCashFlowEntry" })
  .inputSchema(deleteEntrySchema)
  .action(async ({ parsedInput, ctx }) => {
    const deleted = await deleteCashFlowEntry(ctx.tenant.portfolioId, parsedInput.id);
    if (!deleted) throw new ActionError("Lançamento não encontrado.");
    refresh();
    return { ok: true as const };
  });

/** Lança de uma vez os fixos do mês passado cujo dia já chegou (§5.8). */
export const launchRecurringAction = authActionClient
  .metadata({ actionName: "launchRecurring", traceInput: ["month"] })
  .inputSchema(launchRecurringSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { portfolioId } = ctx.tenant;
    const now = new Date();
    const month = currentMonthKey(now);
    if (parsedInput.month !== month) throw new ActionError("Só lançamentos do mês atual.");
    // Duas abas ao mesmo tempo: só uma passa pela trava; a outra recebe o aviso e, tentando de
    // novo, refaz as sugestões, que já não têm o que lançar.
    const count = await withLock(`cash-flow-fixos:${portfolioId}`, 30_000, async () => {
      const [settings, entries, customs] = await Promise.all([
        findCashFlowSettings(portfolioId),
        listCashFlowEntries(portfolioId),
        listCustomCategories(portfolioId),
      ]);
      if (!settings) throw new ActionError(NOT_CONFIGURED);
      const ofMonth = (key: string) =>
        entries.filter((entry) => monthKeyOfTradeDate(entry.date) === key);
      const suggestions = recurringSuggestions({
        previous: ofMonth(addMonths(month, -1)),
        current: ofMonth(month),
        month,
        today: todayTradeDate(now),
        categories: buildCategories(customs, settings.hiddenCategories),
      });
      await insertCashFlowEntries(
        portfolioId,
        suggestions.map((suggestion) => ({ ...suggestion, recurring: true })),
      );
      return suggestions.length;
    });
    if (count === null) {
      throw new ActionError("Os fixos já estão sendo lançados em outra aba: tente de novo.");
    }
    refresh();
    return { count };
  });

/** Cria uma categoria própria ou edita uma (com `id`): nome, sentido, grupo, ícone, fixa, arquivada. */
export const saveCashFlowCategoryAction = authActionClient
  .metadata({ actionName: "saveCashFlowCategory" })
  .inputSchema(categoryInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { portfolioId } = ctx.tenant;
    const [settings, customs] = await Promise.all([
      findCashFlowSettings(portfolioId),
      listCustomCategories(portfolioId),
    ]);
    if (!settings) throw new ActionError(NOT_CONFIGURED);
    const categories = buildCategories(customs, settings.hiddenCategories);
    const id = parsedInput.id ?? null;
    if (id !== null && !categories.get(id)?.custom) {
      throw new ActionError("Categoria não encontrada.");
    }
    const entriesOfCategory = id === null ? 0 : await countEntriesOfCategory(portfolioId, id);
    const problem = categoryProblem({
      id,
      name: parsedInput.name,
      direction: parsedInput.direction,
      categories,
      customCount: customs.length,
      entriesOfCategory,
    });
    if (problem) throw new ActionError(problem);
    const input = {
      name: parsedInput.name,
      direction: parsedInput.direction,
      group: parsedInput.group,
      icon: parsedInput.icon,
      fixed: parsedInput.fixed,
      archived: parsedInput.archived,
    };
    let key: string;
    if (id === null) {
      key = await insertCustomCategory(portfolioId, input);
    } else {
      if (!(await updateCustomCategory(portfolioId, id, input))) {
        throw new ActionError("Categoria não encontrada.");
      }
      key = id;
    }
    refresh();
    return { key };
  });

/**
 * A virada do mês anterior (§5.4): acumular a sobra, usá-la num novo aporte (um lançamento de
 * Reinvestimento, gravado com a decisão numa transação) ou dar ciência de um déficit.
 */
export const resolveTurnoverAction = authActionClient
  .metadata({ actionName: "resolveTurnover", traceInput: ["month"] })
  .inputSchema(turnoverInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { portfolioId } = ctx.tenant;
    const now = new Date();
    const state = await loadCashFlowState(ctx.tenant);
    if (!state.settings) throw new ActionError(NOT_CONFIGURED);
    const { months, currentMonth, startMonth } = replayCashFlow({
      now,
      settings: state.settings,
      entries: state.entries,
      customCategories: state.customCategories,
      dividends: state.dividends,
      cards: state.cards,
    });
    const pending = pendingTurnover({
      months,
      currentMonth,
      startMonth,
      reviewedThrough: state.settings.reviewedThrough,
    });
    if (!pending || pending.month !== parsedInput.month) throw new ActionError(ALREADY_CLOSED);

    // A sobra vai para um novo aporte (Reinvestimento) ou para a reserva (Guardar na reserva), no
    // todo ou em parte; o que não for usado continua como saldo, nas entradas do mês atual.
    if (parsedInput.choice === "NOVO_APORTE" || parsedInput.choice === "RESERVA") {
      const amount = parsedInput.amount ?? 0;
      if (pending.kind !== "SURPLUS" || amount > maxTurnoverAporte(pending)) {
        throw new ActionError(`O valor passa da sobra de ${formatMonth(pending.month)}.`);
      }
      const applied = await applyTurnoverAporte(portfolioId, pending.month, {
        direction: "OUT",
        category: parsedInput.choice === "RESERVA" ? "guardar-reserva" : "reinvestimento",
        amount,
        date: todayTradeDate(now),
        description: `Sobra de ${formatMonth(pending.month)}`,
        recurring: false,
      });
      if (!applied) throw new ActionError(ALREADY_CLOSED);
      refresh();
      return { amount, choice: parsedInput.choice };
    }

    if (!(await markTurnoverReviewed(portfolioId, pending.month))) {
      throw new ActionError(ALREADY_CLOSED);
    }
    refresh();
    return { amount: null, choice: parsedInput.choice };
  });

/** A categoria de uma compra do cartão, só dela ou das próximas do mesmo estabelecimento. */
export const setCardCategoryAction = authActionClient
  .metadata({ actionName: "setCardCategory" })
  .inputSchema(cardCategoryInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { portfolioId } = ctx.tenant;
    const state = await loadCashFlowState(ctx.tenant);
    if (!state.settings) throw new ActionError(NOT_CONFIGURED);
    const tx = state.cards.transactions.find((item) => item.id === parsedInput.id);
    if (!tx) throw new ActionError("Compra não encontrada.");
    const byMerchant = parsedInput.scope === "MERCHANT" && tx.merchantKey !== "";
    if (parsedInput.passThrough) {
      // Repasse (spec cartões §13): o estabelecimento ganha a regra automática (repasse quando a
      // fatura recebe um adiantamento do mesmo valor), e esta compra fica marcada de qualquer jeito.
      if (byMerchant) {
        await saveCardRule(
          portfolioId,
          { scope: "MERCHANT", key: tx.merchantKey, category: PASS_THROUGH_PREPAID },
          tx.id,
        );
      }
      await saveCardRule(portfolioId, { scope: "TX", key: tx.id, category: PASS_THROUGH }, null);
      refresh();
      return { ok: true as const };
    }
    const categories = buildCategories(state.customCategories, state.settings.hiddenCategories);
    if (!isCardCategory(categories.get(parsedInput.category))) {
      throw new ActionError("Escolha uma categoria de gasto.");
    }
    await saveCardRule(
      portfolioId,
      {
        scope: byMerchant ? "MERCHANT" : "TX",
        key: byMerchant ? tx.merchantKey : tx.id,
        category: parsedInput.category,
      },
      byMerchant ? tx.id : null,
    );
    refresh();
    return { ok: true as const };
  });

/**
 * O agrupamento das compras (spec cartões §14): juntar uma loja a um grupo ou separá-la, recusar
 * uma sugestão, ou renomear um grupo. Cada decisão vira regra e volta ao Gemini como exemplo.
 */
export const decideMerchantGroupAction = authActionClient
  .metadata({ actionName: "decideMerchantGroup" })
  .inputSchema(merchantGroupInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { portfolioId } = ctx.tenant;
    if (parsedInput.kind === "JOIN") {
      await acceptMerchantGroup(
        portfolioId,
        parsedInput.name,
        parsedInput.label,
        parsedInput.source,
      );
    } else if (parsedInput.kind === "DECLINE") {
      await declineMerchantGroup(
        portfolioId,
        parsedInput.name,
        parsedInput.label,
        parsedInput.source,
      );
    } else {
      await acceptMerchantGroup(
        portfolioId,
        renameName(parsedInput.from),
        parsedInput.label,
        "OWNER",
      );
    }
    refresh();
    return { ok: true as const };
  });

/**
 * A categoria de uma entrada da conta (spec cartões §15): uma categoria de entrada ou "ignorar",
 * só desta entrada ou das próximas do mesmo pagador.
 */
export const setInflowCategoryAction = authActionClient
  .metadata({ actionName: "setInflowCategory" })
  .inputSchema(inflowCategoryInputSchema)
  .action(async ({ parsedInput, ctx }) => {
    const { portfolioId } = ctx.tenant;
    const state = await loadCashFlowState(ctx.tenant);
    if (!state.settings) throw new ActionError(NOT_CONFIGURED);
    const tx = state.cards.transactions.find(
      (item) => item.id === parsedInput.id && item.accountType === "BANK" && item.amount > 0,
    );
    if (!tx) throw new ActionError("Entrada não encontrada.");
    const categories = buildCategories(state.customCategories, state.settings.hiddenCategories);
    if (
      parsedInput.category !== INFLOW_IGNORED &&
      !isInflowCategory(categories.get(parsedInput.category))
    ) {
      throw new ActionError("Escolha uma categoria de entrada.");
    }
    const byPayer = parsedInput.scope === "MERCHANT" && tx.merchantKey !== "";
    await saveCardRule(
      portfolioId,
      {
        scope: byPayer ? "MERCHANT" : "TX",
        key: byPayer ? tx.merchantKey : tx.id,
        category: parsedInput.category,
      },
      byPayer ? tx.id : null,
    );
    refresh();
    return { ok: true as const };
  });

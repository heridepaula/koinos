import {
  canRefresh,
  connectionState,
  type CardBill,
  type CardConnectionRecord,
  type CardSyncErrorCode,
  type CardTransaction,
  type ConnectionState,
} from "@/features/credit-cards";
import { cashSales, type YieldSource } from "@/features/independence";
import { monthPurchases as ledgerPurchasesOf } from "@/features/portfolio";
import type { LedgerEntry } from "@/features/transactions";
import {
  addMonths,
  currentMonthKey,
  monthKeyOfTradeDate,
  parseTradeDate,
  todayTradeDate,
} from "@/shared/lib/time";
import { bankInflows, INFLOW_IGNORED } from "./bank-inflows";
import { buildForecastMonth, forecastMonths, type ForecastMonthView } from "./forecast";
import { installmentOutlook, type InstallmentOutlook } from "./installments";
import { daysInMonth, monthOptions, viewMonth } from "./calendar";
import type { CardRule } from "./card-categories";
import {
  bankOutflows,
  billLines,
  closedBills,
  monthPurchases,
  openBills,
  type CardBillView,
  type CardItemView,
} from "./card-month";
import { cashFlowMonths, type CashMonth } from "./cash-month";
import { ceilingSpending, type CeilingSpending } from "./ceiling-spending";
import { buildCategories } from "./categories";
import { cashFlowHistory, type HistoryPoint } from "./insights";
import { fromCents, toCents } from "./money";
import { budgetUse, dailyPacing, dividendCeiling, type Pacing } from "./pacing";
import { freedomSummary, opportunityCost, type FreedomSummary } from "./ratios";
import { recurringSuggestions, type RecurringSuggestion } from "./recurring";
import {
  groupBook,
  groupSuggestions,
  merchantCounts,
  groupOfBase,
  type MerchantGroupRule,
  type MerchantSuggestion,
} from "./merchant-groups";
import {
  carriedInstallments,
  monthIncomeItems,
  monthSpendItems,
  type SpendItem,
} from "./spend-items";
import { pendingTurnover, type PendingTurnover } from "./turnover";
import { dailySpending, type DailySpending } from "./daily-spending";
import { purchaseHistory, purchaseItems } from "./purchase-months";
import type { CashEntry, CashFlowSettings, CategoryDef, DividendCredit } from "./types";

// A tela do fluxo de caixa montada a partir do que está gravado (spec §8.1): pura, para testar.

/** O que o fluxo de caixa lê dos cartões (spec cartões §6). */
export type CardFlowInput = {
  /** As variáveis da Pluggy estão no servidor. */
  enabled: boolean;
  connections: readonly CardConnectionRecord[];
  bills: readonly CardBill[];
  transactions: readonly CardTransaction[];
  rules: readonly CardRule[];
  /** As decisões de grupo das lojas (spec cartões §14). */
  merchantRules?: readonly MerchantGroupRule[];
};

const NO_CARDS: CardFlowInput = {
  enabled: false,
  connections: [],
  bills: [],
  transactions: [],
  rules: [],
};

/** Uma conexão na tela, sem os ids da Pluggy. */
export type CardConnectionView = {
  id: string;
  label: string;
  cards: string[];
  state: ConnectionState;
  lastSyncAt: Date | null;
  itemUpdatedAt: Date | null;
  error: CardSyncErrorCode | null;
  canRefresh: boolean;
};

/**
 * Desde quando a tela precisa das transações do cartão: os 12 meses antes do início. O ciclo da
 * fatura que fecha no mês de início começou no mês anterior, e a página Gastos compara as compras
 * com até 11 meses antes do mês visto, também antes do controle (comitê de 2026-11-29).
 */
export function cardsSince(startMonth: string): Date {
  return parseTradeDate(`${addMonths(startMonth, -12)}-01`);
}

export type ConfiguredCashFlowView = {
  configured: true;
  month: string;
  currentMonth: string;
  isCurrent: boolean;
  /** Os meses do seletor, do mais novo ao mais velho. */
  months: string[];
  settings: CashFlowSettings;
  /** Todas as categorias, com as escondidas e as arquivadas marcadas. */
  categories: CategoryDef[];
  cashMonth: CashMonth;
  /** Os até 12 meses do controle até o visto, do mais velho ao mais novo (tendência e comparação). */
  history: HistoryPoint[];
  /** Os gastos do mês um a um, das mesmas fontes dos totais (lista da categoria e vilões). */
  spendItems: SpendItem[];
  /** Dos gastos do mês, as parcelas de compras de meses anteriores (a barra do topo as separa). */
  carriedInstallments: number;
  /** As entradas do mês uma a uma (a página Para onde foi). */
  incomeItems: SpendItem[];
  /** O agrupamento das compras do cartão (spec cartões §14). */
  merchantGroups: MerchantGroupsView;
  /**
   * O teto do mês pelos proventos da B3 (spec 2026-12-01): no mês aberto, a média mensal dos 12
   * meses fechados antes dele; no fechado, o que a B3 pagou no mês. Nulo sem proventos. Só a
   * leitura (o topo, o ritmo, o uso do teto); o replay soma todas as entradas.
   */
  budget: number | null;
  /** Só no mês atual e com teto (média de proventos acima de zero). */
  pacing: Pacing | null;
  /** O consumo de cada dia do mês (o calendário), até hoje no mês aberto. */
  daily: DailySpending;
  /**
   * Os gastos pela data da compra (comitê de 2026-11-29): a série com as categorias de consumo das
   * compras e os gastos do mês um a um, para a página Gastos e o card Para onde foi.
   */
  byPurchase: { history: HistoryPoint[]; items: SpendItem[]; cardItems: CardItemView[] };
  /** O consumo contra o teto (`spending.consumption`) ÷ teto; nulo sem teto. */
  budgetUse: number | null;
  freedom: FreedomSummary;
  /** Só no mês atual, com o mês anterior ainda sem decisão. */
  turnover: (PendingTurnover & { opportunity: number | null }) | null;
  /** O que a sobra que chegou ao mês renderia por mês se aportada. */
  opportunity: number | null;
  /** De onde veio o rendimento do custo de oportunidade: o DY da carteira ou a referência. */
  yieldSource: YieldSource | null;
  /** Os lançamentos do mês visto, do mais novo ao mais velho. */
  entries: CashEntry[];
  b3: { amount: number; count: number; asOf: Date | null };
  /** O que a carteira registrou no mês contra o Reinvestimento lançado (§5.7). */
  ledgerCheck: { purchases: number; sales: number; reinvested: number };
  suggestions: RecurringSuggestion[];
  earliestEntryMonth: string | null;
  /** Falta o rendimento da carteira para o custo de oportunidade: a view busca e monta de novo. */
  needsYield: boolean;
  /**
   * O consumo contra o teto, pelas faturas (plano 2026-12-01-parcelas-no-teto): os lançamentos, os
   * Pix e boletos, as faturas fechadas no mês e, no mês corrente, a fatura aberta estimada.
   */
  spending: CeilingSpending;
  /** As faturas que fecharam no mês visto e, com cartão conectado, as compras do mês. */
  cards: { bills: CardBillView[]; purchases: { amount: number; count: number } | null };
  /** Com conta conectada: as saídas da conta corrente no mês (Pix e boletos, spec cartões §12). */
  bank: { amount: number; count: number; items: CardItemView[] } | null;
  /**
   * Com conta conectada: as entradas Pix e TED do mês (spec cartões §15). `amount` e `count` são as
   * que contam (com categoria); as ignoradas aparecem na lista para o dono escolher.
   */
  bankIn: { amount: number; count: number; ignored: number; items: CardItemView[] } | null;
  /** Com cartão conectado: as parcelas a vencer das compras já feitas (spec parcelas-a-vencer). */
  installments: InstallmentOutlook | null;
  /** Os meses de previsão, do seguinte ao da última parcela (spec parcelas-a-vencer §3.1). */
  forecasts: ForecastMonthView[];
  cardSetup: { enabled: boolean; connections: CardConnectionView[] };
};

/** As junções que o dono aceitou, as sugestões para validar e as divergências do Gemini. */
export type MerchantGroupsView = {
  rules: Pick<MerchantGroupRule, "name" | "label" | "status">[];
  suggestions: MerchantSuggestion[];
  divergences: { name: string; label: string; reason: string }[];
};

export type CashFlowView = { configured: false; currentMonth: string } | ConfiguredCashFlowView;

/**
 * O replay do início do controle até o mês atual de São Paulo, com as categorias da carteira. A
 * tela e as actions (a virada, os fixos) usam a mesma conta.
 */
export function replayCashFlow(input: {
  now: Date;
  settings: CashFlowSettings;
  entries: readonly CashEntry[];
  customCategories: readonly CategoryDef[];
  dividends: readonly DividendCredit[];
  cards?: CardFlowInput;
}): {
  currentMonth: string;
  startMonth: string;
  categories: Map<string, CategoryDef>;
  months: CashMonth[];
  bills: CardBillView[];
  bank: CardItemView[];
  bankIn: CardItemView[];
} {
  const { settings } = input;
  const currentMonth = currentMonthKey(input.now);
  // O início nunca passa do mês atual (a action recusa), mas a tela não quebra se passar.
  const startMonth = settings.startMonth <= currentMonth ? settings.startMonth : currentMonth;
  // O replay só vê o cartão desde o ciclo da fatura do mês de início: o histórico mais antigo que
  // `cardsSince` carrega é só para a série da página Gastos e mudaria as faturas e a reserva.
  const replayFrom = parseTradeDate(`${addMonths(startMonth, -1)}-01`).getTime();
  const all = input.cards ?? NO_CARDS;
  const cards = {
    ...all,
    transactions: all.transactions.filter((tx) => tx.date.getTime() >= replayFrom),
  };
  const categories = buildCategories(input.customCategories, settings.hiddenCategories);
  const bills = closedBills({
    startMonth,
    today: todayTradeDate(input.now),
    connections: cards.connections,
    bills: cards.bills,
    transactions: cards.transactions,
    rules: cards.rules,
    categories,
  });
  const bank = bankOutflows({
    transactions: cards.transactions,
    bills: cards.bills,
    rules: cards.rules,
    categories,
  });
  const bankIn = bankInflows({ transactions: cards.transactions, rules: cards.rules, categories });
  const months = cashFlowMonths({
    startMonth,
    untilMonth: currentMonth,
    currentMonth,
    entries: input.entries,
    dividends: input.dividends,
    categories,
    reserveStart: settings.reserveStart,
    // Regra fixa desde 2026-11-29 (escolha do dono): o mês fechado no vermelho sai da reserva.
    autoCoverDeficit: true,
    cardBills: bills.map((bill) => ({ closedOn: bill.closedOn, lines: billLines(bill) })),
    bankOutflows: bank.map((item) => ({
      date: item.day,
      category: item.category,
      amount: item.amount,
    })),
    // As entradas da conta com categoria (o plano de saúde sozinho, o resto pela escolha do dono).
    bankInflows: bankIn
      .filter((item) => item.category !== INFLOW_IGNORED)
      .map((item) => ({ date: item.day, category: item.category, amount: item.amount })),
  });
  return { currentMonth, startMonth, categories, months, bills, bank, bankIn };
}

export function buildCashFlowView(input: {
  now: Date;
  requestedMonth: string | null;
  settings: CashFlowSettings;
  entries: readonly CashEntry[];
  customCategories: readonly CategoryDef[];
  dividends: readonly DividendCredit[];
  ledger: readonly LedgerEntry[];
  forecastAsOf: Date | null;
  /** O rendimento mensal da carteira (o DY ÷ 12, ou a referência sem DY); nulo enquanto não foi buscado. */
  monthlyYield: { rate: number; source: YieldSource } | null;
  cards?: CardFlowInput;
  /** O "a receber" da B3 (valor e data prevista): os proventos anunciados dos meses de previsão. */
  announced?: readonly { payDate: Date | null; amount: number }[];
}): ConfiguredCashFlowView {
  const { settings } = input;
  const cards = input.cards ?? NO_CARDS;
  const today = todayTradeDate(input.now);
  const { currentMonth, startMonth, categories, months, bills, bank, bankIn } =
    replayCashFlow(input);
  const month = viewMonth(input.requestedMonth, startMonth, currentMonth);
  const isCurrent = month === currentMonth;
  const cashMonth = months.find((item) => item.month === month)!;
  // O teto é a régua dos proventos (spec 2026-12-01). No mês aberto, a média dos 12 meses
  // fechados; no fechado, o que a B3 pagou. O caixa não o usa.
  const budget = dividendCeiling({
    month,
    closed: cashMonth.closed,
    monthDividends: cashMonth.b3Dividends,
    dividends: input.dividends,
  });
  const installments = connectedCards(cards)
    ? installmentOutlook({
        today,
        accounts: cards.connections.flatMap((conn) => conn.accounts),
        bills: cards.bills,
        transactions: cards.transactions,
        rules: cards.rules,
        categories,
      })
    : null;
  const ofMonth = (key: string) =>
    input.entries.filter((entry) => monthKeyOfTradeDate(entry.date) === key);
  const entries = ofMonth(month);
  const connected = cards.connections.length > 0;
  const cardPurchases = monthPurchases({
    month,
    transactions: cards.transactions,
    rules: cards.rules,
    categories,
  });
  const monthBank = bank.filter((item) => monthKeyOfTradeDate(item.day) === month);
  const monthIn = bankIn.filter((item) => monthKeyOfTradeDate(item.day) === month);
  const counted = monthIn.filter((item) => item.category !== INFLOW_IGNORED);
  const monthBills = bills.filter((bill) => monthKeyOfTradeDate(bill.closedOn) === month);
  const book = groupBook(cards.merchantRules ?? []);
  const spendItems = monthSpendItems({ entries, bills: monthBills, bank: monthBank, book });
  // A fatura aberta estimada só existe no mês corrente: num mês fechado não há fatura aberta.
  const openCards =
    isCurrent && connectedCards(cards)
      ? openBills({
          today,
          connections: cards.connections,
          bills: cards.bills,
          transactions: cards.transactions,
          rules: cards.rules,
          categories,
        })
      : [];
  const spent = ceilingSpending({
    month,
    entries,
    bank: monthBank,
    bills: monthBills,
    openBills: openCards,
    categories,
  });

  const history = cashFlowHistory(months, month);
  const pending = isCurrent
    ? pendingTurnover({
        months,
        currentMonth,
        startMonth,
        reviewedThrough: settings.reviewedThrough,
      })
    : null;
  const yieldOn = (amount: number) =>
    input.monthlyYield === null ? null : opportunityCost(amount, input.monthlyYield.rate);

  const purchases = ledgerPurchasesOf(input.ledger, month).reduce(
    (sum, item) => sum + toCents(item.total),
    0,
  );
  const reinvested = entries
    .filter((entry) => entry.category === "reinvestimento")
    .reduce((sum, entry) => sum + toCents(entry.amount), 0);
  const firstEntry = input.entries.reduce<string | null>((earliest, entry) => {
    const key = monthKeyOfTradeDate(entry.date);
    return earliest === null || key < earliest ? key : earliest;
  }, null);

  return {
    configured: true,
    month,
    currentMonth,
    isCurrent,
    months: monthOptions(startMonth, currentMonth),
    settings,
    categories: [...categories.values()],
    cashMonth,
    history,
    byPurchase: {
      history: purchaseHistory({
        history,
        month,
        entries: input.entries,
        transactions: cards.transactions,
        // As saídas da conta de todo o histórico carregado, também antes do controle.
        bank: bankOutflows({
          transactions: cards.transactions,
          bills: cards.bills,
          rules: cards.rules,
          categories,
        }),
        rules: cards.rules,
        categories,
      }),
      items: purchaseItems({ entries, purchases: cardPurchases.items, bank: monthBank, book }),
      cardItems: cardPurchases.items,
    },
    spendItems,
    carriedInstallments: carriedInstallments(spendItems, categories),
    merchantGroups: merchantGroupsView(cards, book),
    incomeItems: monthIncomeItems({
      entries,
      bankIn: counted,
      b3: {
        amount: cashMonth.b3Dividends,
        count: cashMonth.b3Count,
        day: parseTradeDate(`${month}-01`),
      },
    }),
    daily: dailySpending({
      month,
      untilDay: isCurrent ? today.getUTCDate() : undefined,
      entries,
      card: cardPurchases.items,
      bank: monthBank,
      categories,
    }),
    pacing: isCurrent
      ? dailyPacing({
          budget,
          consumption: spent.consumption,
          fixedConsumption: spent.fixed,
          committed: spent.committed,
          day: today.getUTCDate(),
          daysInMonth: daysInMonth(month),
        })
      : null,
    budget,
    budgetUse: budgetUse(budget, spent.consumption),
    freedom: freedomSummary(months, cashMonth),
    turnover: pending
      ? { ...pending, opportunity: pending.kind === "SURPLUS" ? yieldOn(pending.carryOut) : null }
      : null,
    opportunity: cashMonth.carryIn > 0 ? yieldOn(cashMonth.carryIn) : null,
    yieldSource: input.monthlyYield?.source ?? null,
    entries,
    b3: { amount: cashMonth.b3Dividends, count: cashMonth.b3Count, asOf: input.forecastAsOf },
    ledgerCheck: {
      purchases: fromCents(purchases),
      sales: fromCents(toCents(cashSales(input.ledger, month))),
      reinvested: fromCents(reinvested),
    },
    suggestions: isCurrent
      ? recurringSuggestions({
          previous: ofMonth(addMonths(month, -1)),
          current: entries,
          month,
          today,
          categories,
        })
      : [],
    earliestEntryMonth: firstEntry,
    needsYield:
      input.monthlyYield === null && (cashMonth.carryIn > 0 || pending?.kind === "SURPLUS"),
    spending: spent,
    cards: {
      bills: monthBills,
      purchases: connected ? { amount: cardPurchases.amount, count: cardPurchases.count } : null,
    },
    bank: connected
      ? {
          amount: fromCents(monthBank.reduce((sum, item) => sum + toCents(item.amount), 0)),
          count: monthBank.length,
          items: monthBank,
        }
      : null,
    installments,
    forecasts: forecastMonths(currentMonth, installments).map((future) =>
      buildForecastMonth({
        month: future,
        currentMonth,
        outlook: installments,
        entries: input.entries,
        dividends: input.dividends,
        announced: input.announced ?? [],
        categories,
      }),
    ),
    bankIn: connected
      ? {
          amount: fromCents(counted.reduce((sum, item) => sum + toCents(item.amount), 0)),
          count: counted.length,
          ignored: monthIn.length - counted.length,
          items: monthIn,
        }
      : null,
    cardSetup: {
      enabled: cards.enabled,
      connections: cards.connections.map((conn) => ({
        id: conn.id,
        label: conn.label,
        cards: conn.accounts.filter((a) => a.type === "CREDIT").map((a) => a.name),
        state: connectionState(conn, input.now),
        lastSyncAt: conn.lastSyncAt,
        itemUpdatedAt: conn.itemUpdatedAt,
        error: conn.lastSyncError,
        canRefresh: canRefresh(conn, input.now),
      })),
    },
  };
}

/**
 * O agrupamento para a tela: só as decisões aceitas vão para o navegador (o resto do histórico de
 * decisões fica no servidor), as sugestões sobre as lojas que estão nos dados lidos e as
 * divergências ainda válidas (a loja continua no grupo que o Gemini questionou).
 */
function merchantGroupsView(
  cards: CardFlowInput,
  book: ReturnType<typeof groupBook>,
): MerchantGroupsView {
  const rules = cards.merchantRules ?? [];
  const counts = merchantCounts(
    cards.transactions
      .filter((tx) => tx.accountType !== "BANK" && (tx.kind === "CHARGE" || tx.kind === "REFUND"))
      .map((tx) => tx.description),
  );
  return {
    rules: rules
      .filter((rule) => rule.status === "ACCEPTED")
      .map(({ name, label, status }) => ({ name, label, status })),
    suggestions: groupSuggestions({ counts, rules, book }),
    divergences: rules
      .filter((rule) => rule.status === "FLAGGED" && counts.has(rule.name))
      .filter((rule) => groupOfBase(rule.name, book).label === rule.label)
      .map((rule) => ({ name: rule.name, label: rule.label, reason: rule.reason ?? "" })),
  };
}

const connectedCards = (cards: CardFlowInput) => cards.connections.length > 0;

import { cashSales, type YieldSource } from "@/features/independence";
import { monthPurchases } from "@/features/portfolio";
import type { LedgerEntry } from "@/features/transactions";
import { addMonths, currentMonthKey, monthKeyOfTradeDate, todayTradeDate } from "@/shared/lib/time";
import { daysInMonth, monthOptions, viewMonth } from "./calendar";
import { cashFlowMonths, type CashMonth } from "./cash-month";
import { buildCategories } from "./categories";
import { fromCents, toCents } from "./money";
import { budgetUse, dailyPacing, type Pacing } from "./pacing";
import { freedomSummary, opportunityCost, type FreedomSummary } from "./ratios";
import { recurringSuggestions, type RecurringSuggestion } from "./recurring";
import { pendingTurnover, type PendingTurnover } from "./turnover";
import type { CashEntry, CashFlowSettings, CategoryDef, DividendCredit } from "./types";

// A tela do fluxo de caixa montada a partir do que está gravado (spec §8.1): pura, para testar.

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
  /** Só no mês atual e com teto. */
  pacing: Pacing | null;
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
}): {
  currentMonth: string;
  startMonth: string;
  categories: Map<string, CategoryDef>;
  months: CashMonth[];
} {
  const { settings } = input;
  const currentMonth = currentMonthKey(input.now);
  // O início nunca passa do mês atual (a action recusa), mas a tela não quebra se passar.
  const startMonth = settings.startMonth <= currentMonth ? settings.startMonth : currentMonth;
  const categories = buildCategories(input.customCategories, settings.hiddenCategories);
  const months = cashFlowMonths({
    startMonth,
    untilMonth: currentMonth,
    currentMonth,
    entries: input.entries,
    dividends: input.dividends,
    categories,
    reserveStart: settings.reserveStart,
    autoCoverDeficit: settings.autoCoverDeficit,
  });
  return { currentMonth, startMonth, categories, months };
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
}): ConfiguredCashFlowView {
  const { settings } = input;
  const today = todayTradeDate(input.now);
  const { currentMonth, startMonth, categories, months } = replayCashFlow(input);
  const month = viewMonth(input.requestedMonth, startMonth, currentMonth);
  const isCurrent = month === currentMonth;
  const cashMonth = months.find((item) => item.month === month)!;
  const ofMonth = (key: string) =>
    input.entries.filter((entry) => monthKeyOfTradeDate(entry.date) === key);
  const entries = ofMonth(month);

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

  const purchases = monthPurchases(input.ledger, month).reduce(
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
    pacing: isCurrent
      ? dailyPacing({
          budget: settings.monthlyBudget,
          carryIn: cashMonth.carryIn,
          consumption: cashMonth.consumption,
          fixedConsumption: cashMonth.fixedConsumption,
          day: today.getUTCDate(),
          daysInMonth: daysInMonth(month),
        })
      : null,
    budgetUse: budgetUse(settings.monthlyBudget, cashMonth.consumption),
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
  };
}

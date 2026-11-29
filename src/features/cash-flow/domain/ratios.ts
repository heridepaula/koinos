import type { CashMonth } from "./cash-month";
import { RATIO_WINDOW } from "./constants";
import { fromCents, toCents } from "./money";

// Os índices de liberdade (spec §5.6): quanto do consumo a renda passiva já paga, nos últimos 12
// meses fechados (somas, não média de razões: os proventos de ações chegam em poucos meses).

export type FreedomSummary = {
  /** Meses fechados da janela (0 quando usa o próprio mês). */
  windowMonths: number;
  /** Sem nenhum mês fechado: os valores principais são os do mês visto. */
  usesMonth: boolean;
  /** Renda passiva ÷ consumo. */
  freedom: number | null;
  /** Renda passiva ÷ essencial líquido. */
  essentialCovered: number | null;
  /** (Entradas − consumo) ÷ entradas. */
  savingsRate: number | null;
  monthFreedom: number | null;
  /** Entradas − consumo, no mês visto. */
  monthCapacity: number;
  /** Quantos meses do essencial médio dos meses fechados a reserva cobre; nulo sem mês fechado. */
  reserveMonths: number | null;
};

/**
 * O reembolso que abateu o consumo, em centavos: o gasto bruto (saídas fora investimento) menos o
 * consumo líquido. Ele é entrada no saldo, mas já desconta do consumo; nos índices, contá-lo também
 * como renda faria o mesmo real valer duas vezes.
 */
export function refundsAppliedCents(month: CashMonth): number {
  return Math.max(
    0,
    toCents(month.outflows) - toCents(month.invested) - toCents(month.consumption),
  );
}

/** As entradas sem o reembolso que já abateu o consumo, em centavos. */
export function netInflowsCents(month: CashMonth): number {
  return toCents(month.inflows) - refundsAppliedCents(month);
}

const ratio = (numerator: number, denominator: number) =>
  denominator > 0 ? numerator / denominator : null;

export function freedomSummary(months: readonly CashMonth[], viewed: CashMonth): FreedomSummary {
  const closed = months
    .filter((month) => month.closed && month.month <= viewed.month)
    .toSorted((a, b) => a.month.localeCompare(b.month))
    .slice(-RATIO_WINDOW);
  const usesMonth = closed.length === 0;
  const window = usesMonth ? [viewed] : closed;
  const sum = (pick: (month: CashMonth) => number) =>
    window.reduce((total, month) => total + toCents(pick(month)), 0);
  const passive = sum((month) => month.passive);
  const consumption = sum((month) => month.consumption);
  const essential = sum((month) => month.essentialNet);
  const inflows = window.reduce((total, month) => total + netInflowsCents(month), 0);
  // A cobertura da reserva só usa meses fechados (§5.3): o essencial do mês aberto ainda é parcial.
  const essentialAverage = usesMonth ? 0 : essential / closed.length;
  return {
    windowMonths: closed.length,
    usesMonth,
    freedom: ratio(passive, consumption),
    essentialCovered: ratio(passive, essential),
    savingsRate: ratio(inflows - consumption, inflows),
    monthFreedom: ratio(toCents(viewed.passive), toCents(viewed.consumption)),
    monthCapacity: fromCents(netInflowsCents(viewed) - toCents(viewed.consumption)),
    reserveMonths:
      essentialAverage > 0 ? Math.max(0, toCents(viewed.reserveEnd)) / essentialAverage : null,
  };
}

/** O que a sobra parada renderia por mês se aportada: a sobra × o rendimento mensal, no centavo. */
export function opportunityCost(amount: number, monthlyYield: number): number {
  return amount > 0 ? fromCents(Math.round(toCents(amount) * monthlyYield)) : 0;
}

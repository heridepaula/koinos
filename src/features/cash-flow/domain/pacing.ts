import { PACE_TOLERANCE } from "./constants";
import { averageMonthlyDividends } from "./forecast";
import { fromCents, toCents } from "./money";
import type { DividendCredit } from "./types";

// O ritmo diário de gastos (spec §5.5): quanto ainda dá para gastar por dia sem passar do teto do
// mês (o dos proventos, `dividendCeiling`). Só o consumo conta (essencial e estilo de vida); investimento e reserva ficam de fora.

export type PaceStatus = "HEALTHY" | "WARNING" | "EXCEEDED";

export type Pacing = {
  /** O teto do mês (os proventos): a sobra do mês anterior não soma. */
  available: number;
  spent: number;
  /** O consumo em contas fixas, já lançado. */
  fixed: number;
  /** O consumo não fixo já decidido antes do dia 1º (parcelas e compras antigas): entra na curva. */
  committed: number;
  remaining: number;
  daysLeft: number;
  /** O restante pelos dias que faltam, para baixo no centavo. */
  dailyTarget: number;
  /** Consumo ÷ disponível; nulo com o disponível zerado. */
  percentSpent: number | null;
  /** A fração do disponível esperada até hoje: as fixas inteiras e o resto proporcional ao dia. */
  expected: number | null;
  status: PaceStatus;
};

export function dailyPacing(input: {
  budget: number | null;
  consumption: number;
  fixedConsumption: number;
  /** Consumo não fixo já decidido antes do dia 1º; entra inteiro na curva, como as fixas. */
  committed?: number;
  /** O dia de hoje em São Paulo. */
  day: number;
  daysInMonth: number;
}): Pacing | null {
  if (input.budget === null || input.budget <= 0) return null;
  const available = toCents(input.budget);
  const spent = toCents(input.consumption);
  const fixed = toCents(input.fixedConsumption);
  const committed = toCents(input.committed ?? 0);
  const remaining = available - spent;
  const daysLeft = Math.max(1, input.daysInMonth - input.day + 1);
  const percentSpent = available > 0 ? spent / available : null;
  // As contas fixas vencem em dias certos e o comprometido já estava decidido: entram inteiros no
  // esperado (até o teto), e só o resto segue o dia.
  const decided = Math.min(fixed + committed, available);
  const expected =
    available > 0
      ? (decided + (available - decided) * (input.day / input.daysInMonth)) / available
      : null;
  const status: PaceStatus =
    remaining <= 0 || percentSpent === null || expected === null
      ? "EXCEEDED"
      : percentSpent > expected + PACE_TOLERANCE
        ? "WARNING"
        : "HEALTHY";
  return {
    available: fromCents(available),
    spent: fromCents(spent),
    fixed: fromCents(fixed),
    committed: fromCents(committed),
    remaining: fromCents(remaining),
    daysLeft,
    dailyTarget: remaining > 0 ? fromCents(Math.floor(remaining / daysLeft)) : 0,
    percentSpent,
    expected,
    status,
  };
}

/**
 * O teto do mês pelos proventos da B3 (spec 2026-12-01-teto-pelos-proventos-design.md). No mês
 * aberto, a média mensal dos 12 meses fechados antes dele; no fechado, o que a B3 pagou no mês.
 * Nulo sem proventos. Só serve de régua: o replay do caixa não o usa.
 */
export function dividendCeiling(input: {
  /** O mês visto (AAAA-MM). */
  month: string;
  /** O mês fechado usa o provento do mês; o aberto, a média dos 12 meses fechados antes dele. */
  closed: boolean;
  /** Os proventos da B3 pagos no mês (`CashMonth.b3Dividends`). */
  monthDividends: number;
  /** Todos os proventos guardados, também os de antes do início do controle. */
  dividends: readonly DividendCredit[];
}): number | null {
  const ceiling = input.closed
    ? input.monthDividends
    : averageMonthlyDividends(input.dividends, input.month);
  return ceiling > 0 ? ceiling : null;
}

/** O consumo de um mês contra o teto (0,92 = 92%); nulo sem teto. */
export function budgetUse(budget: number | null, consumption: number): number | null {
  return budget !== null && budget > 0 ? consumption / budget : null;
}

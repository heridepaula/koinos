import { PACE_TOLERANCE } from "./constants";
import { fromCents, toCents } from "./money";

// O ritmo diário de gastos (spec §5.5): quanto ainda dá para gastar por dia sem passar do teto do
// mês. Só o consumo conta (essencial e estilo de vida); investimento e reserva ficam de fora.

export type PaceStatus = "HEALTHY" | "WARNING" | "EXCEEDED";

export type Pacing = {
  /** O teto mais a sobra do mês anterior (negativa diminui). */
  available: number;
  spent: number;
  /** O consumo em contas fixas, já lançado. */
  fixed: number;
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
  carryIn: number;
  consumption: number;
  fixedConsumption: number;
  /** O dia de hoje em São Paulo. */
  day: number;
  daysInMonth: number;
}): Pacing | null {
  if (input.budget === null || input.budget <= 0) return null;
  const available = toCents(input.budget) + toCents(input.carryIn);
  const spent = toCents(input.consumption);
  const fixed = toCents(input.fixedConsumption);
  const remaining = available - spent;
  const daysLeft = Math.max(1, input.daysInMonth - input.day + 1);
  const percentSpent = available > 0 ? spent / available : null;
  // As contas fixas vencem em dias certos: entram inteiras no esperado, e só o resto segue o dia.
  const expected =
    available > 0
      ? (fixed + (available - fixed) * (input.day / input.daysInMonth)) / available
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
    remaining: fromCents(remaining),
    daysLeft,
    dailyTarget: remaining > 0 ? fromCents(Math.floor(remaining / daysLeft)) : 0,
    percentSpent,
    expected,
    status,
  };
}

/** O consumo de um mês contra o teto (0,92 = 92%); nulo sem teto. */
export function budgetUse(budget: number | null, consumption: number): number | null {
  return budget !== null && budget > 0 ? consumption / budget : null;
}

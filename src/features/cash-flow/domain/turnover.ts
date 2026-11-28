import { addMonths } from "@/shared/lib/time";
import type { CashMonth } from "./cash-month";

// A virada (spec §5.4): no mês atual, o mês anterior fechado pede uma decisão uma vez. Com sobra,
// acumular ou usar num novo aporte; com déficit, só o aviso do que a reserva cobriu.

export type PendingTurnover = {
  month: string;
  kind: "SURPLUS" | "DEFICIT";
  result: number;
  covered: number;
  /** O que passou para o mês atual: a sobra inteira (com o que já vinha acumulado) ou o negativo. */
  carryOut: number;
  /** O déficit que a reserva não cobriu. */
  uncovered: number;
};

export function pendingTurnover(input: {
  months: readonly CashMonth[];
  currentMonth: string;
  startMonth: string;
  reviewedThrough: string | null;
}): PendingTurnover | null {
  const previous = addMonths(input.currentMonth, -1);
  if (previous < input.startMonth) return null;
  if (input.reviewedThrough !== null && input.reviewedThrough >= previous) return null;
  const month = input.months.find((item) => item.month === previous);
  // Fechou em zero, sem cobertura: não há o que decidir (§12, decisão 3).
  if (!month || (month.carryOut === 0 && month.covered === 0)) return null;
  return {
    month: previous,
    kind: month.carryOut > 0 ? "SURPLUS" : "DEFICIT",
    result: month.result,
    covered: month.covered,
    carryOut: month.carryOut,
    uncovered: Math.max(0, -month.carryOut),
  };
}

/** O máximo do novo aporte: a sobra que passou para o mês atual; nada num déficit. */
export function maxTurnoverAporte(pending: PendingTurnover): number {
  return Math.max(0, pending.carryOut);
}

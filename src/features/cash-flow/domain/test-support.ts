import { addMonths } from "@/shared/lib/time";
import type { CashMonth } from "./cash-month";
import type { DividendCredit } from "./types";

// Apoio dos testes do domínio: um mês do replay com tudo zerado, para mudar só o que importa.

export const monthOf = (patch: Partial<CashMonth>): CashMonth => ({
  month: "2026-10",
  closed: true,
  carryIn: 0,
  b3Dividends: 0,
  b3Count: 0,
  inflows: 0,
  outflows: 0,
  reserveIn: 0,
  reserveOut: 0,
  covered: 0,
  result: 0,
  carryOut: 0,
  reserveBegin: 0,
  reserveEnd: 0,
  consumption: 0,
  essentialNet: 0,
  fixedConsumption: 0,
  passive: 0,
  invested: 0,
  cardBills: 0,
  cardBillsCount: 0,
  bank: 0,
  totals: [],
  ...patch,
});

/** Um provento de `amount` no dia 15 de cada mês, de `first` em diante, por `count` meses. */
export const monthlyDividends = (first: string, count: number, amount: number): DividendCredit[] =>
  Array.from({ length: count }, (_, i) => ({
    paidAt: new Date(`${addMonths(first, i)}-15T00:00:00.000Z`),
    amount,
  }));

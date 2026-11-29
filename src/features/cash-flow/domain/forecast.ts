import { addMonths, monthKeyOfTradeDate } from "@/shared/lib/time";
import { daysInMonth } from "./calendar";
import type { InstallmentItem, InstallmentOutlook } from "./installments";
import { fromCents, toCents } from "./money";
import type { CashEntry, CategoryDef, DividendCredit } from "./types";

// O mês de previsão (spec 2026-11-29-parcelas-a-vencer §3.1, escolhas do dono de 2026-11-29): um mês
// futuro na mesma tela dos outros, com o que dá para prever. Entradas: os proventos da B3 (a média
// dos 12 últimos meses fechados, ou o já anunciado pela B3 para o mês, o que for maior: somar os
// dois contaria duas vezes o mesmo pagamento) e os lançamentos de entrada marcados "repete todo
// mês" (o salário, se o dono marcar). Saídas: as parcelas das compras já feitas e os lançamentos
// de saída marcados "repete todo mês". O que não é previsível (reembolsos, Pix, compras novas) fica
// de fora, e a tela diz isso.

/** Quantos meses fechados entram na média dos proventos. */
export const DIVIDEND_AVERAGE_MONTHS = 12;

export type RecurringItem = {
  /** A série: o sentido, a categoria e a descrição. */
  key: string;
  direction: CashEntry["direction"];
  category: string;
  description: string | null;
  amount: number;
  /** O dia do mês do último lançamento (limitado ao último dia do mês da previsão). */
  day: number;
};

export type ForecastMonthView = {
  month: string;
  daysInMonth: number;
  dividends: {
    /** A média mensal dos proventos dos 12 últimos meses fechados. */
    average: number;
    /** O que a B3 já anunciou para pagar no mês. */
    announced: number;
    /** O que entra na previsão: o maior dos dois. */
    amount: number;
  };
  recurringIn: RecurringItem[];
  recurringOut: RecurringItem[];
  installments: InstallmentItem[];
  /** Entradas previstas: os proventos e as entradas fixas. */
  inflows: number;
  /** Saídas já comprometidas: as parcelas e as saídas fixas. */
  committed: number;
  installmentsTotal: number;
  recurringOutTotal: number;
  /** Entradas − comprometido: o que deve sobrar (negativo quando falta). */
  free: number;
  /** O livre por dia do mês, para baixo no centavo; zero quando não sobra. */
  dailyFree: number;
  /** Comprometido ÷ entradas; nulo sem entrada prevista. */
  share: number | null;
};

/** A média mensal dos proventos da B3 nos `months` meses fechados antes do mês atual. */
export function averageMonthlyDividends(
  dividends: readonly DividendCredit[],
  currentMonth: string,
  months = DIVIDEND_AVERAGE_MONTHS,
): number {
  const from = addMonths(currentMonth, -months);
  const cents = dividends
    .filter((credit) => {
      const month = monthKeyOfTradeDate(credit.paidAt);
      return month >= from && month < currentMonth;
    })
    .reduce((sum, credit) => sum + toCents(credit.amount), 0);
  return fromCents(Math.round(cents / months));
}

const seriesKey = (entry: CashEntry) =>
  `${entry.direction}|${entry.category}|${(entry.description ?? "").trim().toLowerCase()}`;

/**
 * As séries de lançamentos fixos: os marcados "repete todo mês" no mês atual ou no anterior, uma
 * vez cada (a mesma regra do "Lançar fixos"), com o valor e o dia do mais recente.
 */
export function recurringSeries(
  entries: readonly CashEntry[],
  currentMonth: string,
): (Omit<RecurringItem, "day"> & { date: Date })[] {
  const previous = addMonths(currentMonth, -1);
  const latest = new Map<string, CashEntry>();
  for (const entry of entries) {
    if (!entry.recurring) continue;
    const month = monthKeyOfTradeDate(entry.date);
    if (month !== currentMonth && month !== previous) continue;
    const key = seriesKey(entry);
    const known = latest.get(key);
    if (!known || entry.date > known.date) latest.set(key, entry);
  }
  return [...latest].map(([key, entry]) => ({
    key,
    direction: entry.direction,
    category: entry.category,
    description: entry.description,
    amount: entry.amount,
    date: entry.date,
  }));
}

/** Os meses de previsão: do mês seguinte ao atual até a última parcela, pelo menos o seguinte. */
export function forecastMonths(currentMonth: string, outlook: InstallmentOutlook | null): string[] {
  const next = addMonths(currentMonth, 1);
  const last = outlook?.months.at(-1)?.month ?? next;
  const months: string[] = [];
  for (let month = next; month <= (last > next ? last : next); month = addMonths(month, 1)) {
    months.push(month);
  }
  return months;
}

export function buildForecastMonth(input: {
  month: string;
  currentMonth: string;
  outlook: InstallmentOutlook | null;
  entries: readonly CashEntry[];
  dividends: readonly DividendCredit[];
  /** O "a receber" da B3: o valor e a data prevista de pagamento. */
  announced: readonly { payDate: Date | null; amount: number }[];
  categories: ReadonlyMap<string, CategoryDef>;
}): ForecastMonthView {
  const days = daysInMonth(input.month);
  const average = averageMonthlyDividends(input.dividends, input.currentMonth);
  const announcedCents = input.announced
    .filter((item) => item.payDate !== null && monthKeyOfTradeDate(item.payDate) === input.month)
    .reduce((sum, item) => sum + toCents(item.amount), 0);
  const dividendCents = Math.max(toCents(average), announcedCents);
  // Uma categoria escondida ou arquivada continua valendo: o lançamento fixo existe.
  const series = recurringSeries(input.entries, input.currentMonth).map(({ date, ...item }) => ({
    ...item,
    day: Math.min(date.getUTCDate(), days),
  }));
  const recurringIn = series.filter((item) => item.direction === "IN");
  const recurringOut = series.filter(
    (item) => item.direction === "OUT" && input.categories.get(item.category)?.group !== "reserva",
  );
  const installments =
    input.outlook?.months.find((item) => item.month === input.month)?.items ?? [];
  const sum = (items: readonly { amount: number }[]) =>
    items.reduce((total, item) => total + toCents(item.amount), 0);
  const inflows = dividendCents + sum(recurringIn);
  const installmentsTotal = sum(installments);
  const recurringOutTotal = sum(recurringOut);
  const committed = installmentsTotal + recurringOutTotal;
  const free = inflows - committed;
  return {
    month: input.month,
    daysInMonth: days,
    dividends: {
      average,
      announced: fromCents(announcedCents),
      amount: fromCents(dividendCents),
    },
    recurringIn: recurringIn.sort((a, b) => a.day - b.day),
    recurringOut: recurringOut.sort((a, b) => a.day - b.day),
    installments,
    inflows: fromCents(inflows),
    committed: fromCents(committed),
    installmentsTotal: fromCents(installmentsTotal),
    recurringOutTotal: fromCents(recurringOutTotal),
    free: fromCents(free),
    dailyFree: free > 0 ? fromCents(Math.floor(free / days)) : 0,
    share: inflows > 0 ? committed / inflows : null,
  };
}

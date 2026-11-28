import { addMonths, monthKeyOfTradeDate } from "@/shared/lib/time";
import { MONTH_KEY } from "./constants";

/** Dias do mês AAAA-MM. */
export function daysInMonth(month: string): number {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year!, monthNumber!, 0)).getUTCDate();
}

/** O dia `day` do mês, limitado ao último (31 vira 30 em novembro), à meia-noite UTC. */
export function dayInMonth(month: string, day: number): Date {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year!, monthNumber! - 1, Math.min(day, daysInMonth(month))));
}

/** O mês da tela: o pedido (`?mes=`), se for do controle; senão, o atual. */
export function viewMonth(
  requested: string | null,
  startMonth: string,
  currentMonth: string,
): string {
  if (requested === null || !MONTH_KEY.test(requested)) return currentMonth;
  return requested >= startMonth && requested <= currentMonth ? requested : currentMonth;
}

/**
 * A data de um lançamento novo: hoje no mês atual; vendo um mês passado, o último dia dele, para o
 * lançamento cair no mês que está na tela.
 */
export function newEntryDate(viewedMonth: string, today: Date): Date {
  return viewedMonth < monthKeyOfTradeDate(today) ? dayInMonth(viewedMonth, 31) : today;
}

/** Os meses do seletor: do atual ao início, do mais novo ao mais velho. */
export function monthOptions(startMonth: string, currentMonth: string): string[] {
  const months: string[] = [];
  for (let month = currentMonth; month >= startMonth; month = addMonths(month, -1)) {
    months.push(month);
  }
  return months;
}

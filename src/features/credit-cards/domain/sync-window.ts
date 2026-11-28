import { addMonths, monthKeyOfTradeDate, parseTradeDate } from "@/shared/lib/time";

// Que pedaço do histórico cada leitura relê (spec §7.3). A janela relida substitui o que está
// guardado, inclusive o que sumiu da Pluggy (pendente cancelada, pendente que virou outra).

/** A primeira leitura pega o que a Pluggy tem: 12 meses. */
export const BACKFILL_MONTHS = 12;
/** Depois, o ciclo aberto e o último fechado: desde o 1º dia de dois meses atrás. */
export const LIVE_MONTHS = 2;

const DAY_MS = 86_400_000;

const firstDayMonthsAgo = (today: Date, months: number) =>
  parseTradeDate(`${addMonths(monthKeyOfTradeDate(today), -months)}-01`);

export function syncWindowStart(input: { today: Date; syncedFrom: Date | null }): {
  from: Date;
  backfill: boolean;
} {
  const live = firstDayMonthsAgo(input.today, LIVE_MONTHS);
  if (input.syncedFrom !== null && input.syncedFrom <= live) return { from: live, backfill: false };
  return { from: firstDayMonthsAgo(input.today, BACKFILL_MONTHS), backfill: true };
}

/**
 * As guardadas que não voltaram. O primeiro dia da janela fica de fora: o filtro da Pluggy é pelo
 * dia UTC, e uma compra das 22h de São Paulo pode cair do lado de lá.
 */
export function staleTransactionIds(input: {
  stored: readonly { pluggyId: string; date: Date }[];
  returned: ReadonlySet<string>;
  from: Date;
}): string[] {
  const safeFrom = input.from.getTime() + DAY_MS;
  return input.stored
    .filter((tx) => tx.date.getTime() >= safeFrom && !input.returned.has(tx.pluggyId))
    .map((tx) => tx.pluggyId);
}

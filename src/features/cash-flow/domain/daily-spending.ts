import { spendingOf } from "./cash-month";
import type { CardItemView } from "./card-month";
import { daysInMonth } from "./calendar";
import { CONSUMPTION_GROUPS } from "./insights";
import { fromCents, toCents } from "./money";
import type { CashEntry, CategoryDef } from "./types";

// O calendário do mês (comitê de 2026-11-29): o consumo de cada dia, pela data da compra
// (os lançamentos do mês com as compras do cartão e os Pix e boletos da conta). Não é o ritmo: ele usa
// `ceilingSpending`.

export type DaySpendItem = {
  id: string;
  /** A descrição do banco ou do lançamento; nula num lançamento sem descrição. */
  description: string | null;
  category: string;
  /** Positivo no gasto; negativo num estorno ou num reembolso que abate o gasto. */
  amount: number;
  origin: "CARTAO" | "CONTA" | "LANCAMENTO";
};

export type DaySpend = {
  /** 1 a 31. */
  day: number;
  /** O consumo que o dia somou ao mês; a soma dos dias é o consumo do mês. */
  amount: number;
  items: DaySpendItem[];
};

export type DailySpending = {
  days: DaySpend[];
  /** O dia que mais pesou (o primeiro, no empate); nulo sem gasto no mês. */
  peak: number | null;
};

const dayOf = (date: Date) => date.getUTCDate();

/**
 * O consumo de cada dia do mês, de 1 até `untilDay` (o dia de hoje no mês aberto, o último num mês
 * fechado). Cada dia vale o consumo acumulado até ele menos o do dia anterior, então um reembolso
 * que abate o gasto desconta no dia em que entrou e a soma dos dias fecha com o consumo do mês.
 */
export function dailySpending(input: {
  month: string;
  untilDay?: number;
  entries: readonly CashEntry[];
  card: readonly CardItemView[];
  bank: readonly CardItemView[];
  categories: ReadonlyMap<string, CategoryDef>;
}): DailySpending {
  const last = Math.min(input.untilDay ?? daysInMonth(input.month), daysInMonth(input.month));
  const isConsumption = (key: string, direction: "IN" | "OUT") => {
    const category = input.categories.get(key);
    if (direction === "IN") {
      const target = category?.offsets ? input.categories.get(category.offsets) : undefined;
      return target !== undefined && CONSUMPTION_GROUPS.includes(target.group);
    }
    return CONSUMPTION_GROUPS.includes(category?.direction === "OUT" ? category.group : "estilo");
  };
  const items: (DaySpendItem & { day: number })[] = [
    ...input.entries
      .filter((entry) => isConsumption(entry.category, entry.direction))
      .map((entry) => ({
        id: entry.id,
        day: dayOf(entry.date),
        description: entry.description,
        category: entry.category,
        amount: entry.direction === "IN" ? -entry.amount : entry.amount,
        origin: "LANCAMENTO" as const,
      })),
    ...[
      ...input.card.map((item) => ({ item, origin: "CARTAO" as const })),
      ...input.bank.map((item) => ({ item, origin: "CONTA" as const })),
    ]
      .filter(({ item }) => isConsumption(item.category, "OUT"))
      .map(({ item, origin }) => ({
        id: item.id,
        day: dayOf(item.day),
        description: item.description,
        category: item.category,
        amount: item.amount,
        origin,
      })),
  ];
  const consumptionUntil = (day: number) =>
    toCents(
      spendingOf({
        entries: input.entries.filter((entry) => dayOf(entry.date) <= day),
        lines: [...input.card, ...input.bank]
          .filter((item) => dayOf(item.day) <= day)
          .map((item) => ({ category: item.category, amount: item.amount })),
        categories: input.categories,
      }).consumption,
    );
  const days: DaySpend[] = [];
  let before = 0;
  for (let day = 1; day <= last; day += 1) {
    const until = consumptionUntil(day);
    days.push({
      day,
      amount: fromCents(until - before),
      items: items
        .filter((item) => item.day === day)
        .map(({ id, description, category, amount, origin }) => ({
          id,
          description,
          category,
          amount,
          origin,
        }))
        .toSorted((a, b) => b.amount - a.amount),
    });
    before = until;
  }
  const peak = days.reduce<DaySpend | null>(
    (best, day) => (day.amount > 0 && (best === null || day.amount > best.amount) ? day : best),
    null,
  );
  return { days, peak: peak?.day ?? null };
}

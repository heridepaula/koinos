import { addMonths, monthKeyOfTradeDate } from "@/shared/lib/time";
import { dayInMonth } from "./calendar";
import { normalizeName } from "./categories";
import type { CashEntry, CategoryDef, Direction } from "./types";

// Os fixos do mês passado (spec §5.8): o que repete todo mês vira sugestão quando o dia dele chega.
// Nada é lançado sozinho; o dono confirma com "Lançar fixos".

export type RecurringSuggestion = {
  category: string;
  direction: Direction;
  amount: number;
  description: string | null;
  date: Date;
};

/** Mesma categoria e mesma descrição (sem caixa, sem acento; vazia = vazia), qualquer valor. */
const identity = (entry: { category: string; description: string | null }) =>
  `${entry.category}\u0000${normalizeName(entry.description ?? "")}`;

export function recurringSuggestions(input: {
  /** Lançamentos do mês anterior (os de outros meses são ignorados). */
  previous: readonly CashEntry[];
  /** Lançamentos do mês atual. */
  current: readonly CashEntry[];
  month: string;
  /** Hoje em São Paulo, como data de negócio. */
  today: Date;
  /** Com as categorias, as escondidas, arquivadas ou ausentes ficam de fora. */
  categories?: ReadonlyMap<string, CategoryDef>;
}): RecurringSuggestion[] {
  const previousMonth = addMonths(input.month, -1);
  const taken = new Set(input.current.map(identity));
  const suggestions: RecurringSuggestion[] = [];
  for (const entry of input.previous) {
    if (!entry.recurring || monthKeyOfTradeDate(entry.date) !== previousMonth) continue;
    if (input.categories) {
      const category = input.categories.get(entry.category);
      if (!category || category.hidden || category.archived) continue;
    }
    const key = identity(entry);
    const date = dayInMonth(input.month, entry.date.getUTCDate());
    if (taken.has(key) || date.getTime() > input.today.getTime()) continue;
    taken.add(key);
    suggestions.push({
      category: entry.category,
      direction: entry.direction,
      amount: entry.amount,
      description: entry.description,
      date,
    });
  }
  return suggestions.sort((a, b) => a.date.getTime() - b.date.getTime());
}

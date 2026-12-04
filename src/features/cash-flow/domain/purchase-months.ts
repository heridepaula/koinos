import type { CardTransaction } from "@/features/credit-cards";
import { addMonths, monthKeyOfTradeDate } from "@/shared/lib/time";
import type { CardRule } from "./card-categories";
import { spendingOf, type CategoryTotal } from "./cash-month";
import { monthPurchases, type CardItemView } from "./card-month";
import { normalizeName } from "./categories";
import { B3_DIVIDENDS } from "./constants";
import { CONSUMPTION_GROUPS, type HistoryPoint } from "./insights";
import { EMPTY_BOOK, merchantGroup, type GroupBook } from "./merchant-groups";
import { fromCents, toCents } from "./money";
import type { SpendItem } from "./spend-items";
import type { CashEntry, CategoryDef } from "./types";

// Os gastos pela data da compra (escolha do dono no comitê de 2026-11-29: a página Gastos e o card
// "Para onde foi" pelas compras do mês, e não pelas faturas que fecharam; desde 2026-12-01 o ritmo lê as faturas por
// `ceilingSpending` e não é mais o mesmo número).
// O saldo do mês e a sobra continuam no replay pelas faturas (spec do fluxo de caixa §5).

type Sources = {
  entries: readonly CashEntry[];
  transactions: readonly CardTransaction[];
  /** As saídas da conta corrente (Pix e boletos), de todos os meses. */
  bank: readonly CardItemView[];
  rules: readonly CardRule[];
  categories: ReadonlyMap<string, CategoryDef>;
};

const isConsumption = (key: string, categories: ReadonlyMap<string, CategoryDef>) => {
  const category = categories.get(key);
  // Uma entrada nunca é consumo; uma saída sem categoria conhecida vale como estilo de vida.
  if (category?.direction === "IN") return false;
  return CONSUMPTION_GROUPS.includes(category?.group ?? "estilo");
};

/** O consumo de um mês pela data da compra, por categoria (do maior para o menor) e no total. */
export function purchaseMonth(input: Sources & { month: string }): {
  totals: CategoryTotal[];
  consumption: number;
  items: CardItemView[];
} {
  const entries = input.entries.filter((entry) => monthKeyOfTradeDate(entry.date) === input.month);
  const card = monthPurchases({
    month: input.month,
    transactions: input.transactions,
    rules: input.rules,
    categories: input.categories,
  });
  const bank = input.bank.filter((item) => monthKeyOfTradeDate(item.day) === input.month);
  const sums = new Map<string, number>();
  const add = (key: string, amount: number) =>
    sums.set(key, (sums.get(key) ?? 0) + toCents(amount));
  for (const entry of entries)
    if (entry.direction === "OUT" && isConsumption(entry.category, input.categories))
      add(entry.category, entry.amount);
  for (const line of [...card.lines, ...bank])
    if (isConsumption(line.category, input.categories)) add(line.category, line.amount);
  return {
    totals: [...sums]
      .filter(([, cents]) => cents !== 0)
      .map(([key, cents]) => ({ key, amount: fromCents(cents) }))
      .toSorted((a, b) => b.amount - a.amount || a.key.localeCompare(b.key)),
    consumption: spendingOf({
      entries,
      lines: [...card.lines, ...bank],
      categories: input.categories,
    }).consumption,
    items: card.items,
  };
}

/**
 * A série dos últimos `size` meses até o mês visto com os gastos pela data da compra. Um mês do
 * controle fica com as entradas, o patrimônio e os proventos do replay, mas as categorias de
 * consumo e o consumo vêm das compras. Um mês antes do início do controle entra só com as compras
 * (o cartão e a conta já têm o histórico), para a tendência e a comparação não começarem vazias.
 */
export function purchaseHistory(
  input: Sources & { history: readonly HistoryPoint[]; month: string; size?: number },
): HistoryPoint[] {
  const size = input.size ?? 12;
  const months = Array.from({ length: size }, (_, index) =>
    addMonths(input.month, index - size + 1),
  );
  const first = input.history[0]?.month ?? input.month;
  return months
    .filter((month) => month >= first || hasPurchases(input, month))
    .map((month) => {
      const point = input.history.find((item) => item.month === month) ?? emptyPoint(month);
      const bought = purchaseMonth({ ...input, month });
      const kept = point.totals.filter(
        (total) => total.key === B3_DIVIDENDS || !isConsumption(total.key, input.categories),
      );
      return { ...point, consumption: bought.consumption, totals: [...bought.totals, ...kept] };
    });
}

const hasPurchases = (input: Sources, month: string) =>
  input.transactions.some((tx) => monthKeyOfTradeDate(tx.date) === month) ||
  input.bank.some((item) => monthKeyOfTradeDate(item.day) === month);

const emptyPoint = (month: string): HistoryPoint => ({
  month,
  closed: true,
  inflows: 0,
  consumption: 0,
  fixed: 0,
  invested: 0,
  passive: 0,
  capacity: 0,
  savingsRate: null,
  totals: [],
});

/**
 * Os gastos do mês um a um pela data da compra: as compras do cartão do mês (sem repasse), os Pix
 * e boletos e os lançamentos à mão de saída. A lista de cada categoria fecha com o total dela.
 */
export function purchaseItems(input: {
  entries: readonly CashEntry[];
  purchases: readonly CardItemView[];
  bank: readonly CardItemView[];
  book?: GroupBook;
}): SpendItem[] {
  const book = input.book ?? EMPTY_BOOK;
  const items: SpendItem[] = [];
  for (const entry of input.entries) {
    if (entry.direction !== "OUT") continue;
    items.push({
      id: `LANCAMENTO:${entry.id}`,
      source: "LANCAMENTO",
      day: entry.date,
      description: entry.description,
      origin: null,
      category: entry.category,
      amount: entry.amount,
      installment: null,
      merchant: entry.description ? `m:${normalizeName(entry.description)}` : `c:${entry.category}`,
      merchantLabel: entry.description ?? "",
    });
  }
  const push = (
    item: CardItemView,
    source: "CARTAO" | "CONTA",
    origin: string,
    grouped: boolean,
  ) => {
    const group = grouped ? merchantGroup(item.description, book) : null;
    items.push({
      id: `${source}:${item.id}`,
      source,
      day: item.day,
      description: item.description,
      origin,
      category: item.category,
      amount: item.amount,
      installment: item.installment,
      merchant: group
        ? `g:${group.key}`
        : `m:${item.merchantKey || normalizeName(item.description)}`,
      merchantLabel: group?.label ?? item.description,
    });
  };
  for (const item of input.purchases) if (!item.passThrough) push(item, "CARTAO", "Cartão", true);
  for (const item of input.bank) push(item, "CONTA", "Pix e boletos", false);
  return items;
}

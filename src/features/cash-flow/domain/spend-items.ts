import { isCarriedInstallment, type CardBillView, type CardItemView } from "./card-month";
import { normalizeName } from "./categories";
import { CONSUMPTION_GROUPS } from "./insights";
import { EMPTY_BOOK, merchantGroup, type GroupBook } from "./merchant-groups";
import { B3_DIVIDENDS } from "./constants";
import { fromCents, toCents } from "./money";
import type { CashEntry, CategoryDef, CategoryGroup } from "./types";

// Os gastos do mês um a um (spec redesign §5): os lançamentos à mão, as compras das faturas que
// fecharam no mês, o que a fatura cobrou sem detalhar e os Pix e boletos da conta. São as mesmas
// fontes que somam os totais por categoria do mês, então a lista de uma categoria fecha com o total
// dela. As compras do cartão ainda em fatura aberta ficam de fora, como no saldo.

export type SpendSource = "LANCAMENTO" | "CARTAO" | "FATURA" | "CONTA" | "B3";

export type SpendItem = {
  id: string;
  source: SpendSource;
  day: Date;
  /** O que foi: a descrição do banco ou do lançamento; nula num lançamento sem descrição. */
  description: string | null;
  /** De onde veio: o cartão, "Pix e boletos" ou nulo num lançamento. */
  origin: string | null;
  category: string;
  /** Positivo no gasto; negativo num estorno. */
  amount: number;
  installment: string | null;
  /** A chave do estabelecimento, para juntar as compras do mesmo lugar (o grupo, no cartão). */
  merchant: string;
  /** O nome do estabelecimento ou do grupo; vazio num lançamento sem descrição. */
  merchantLabel: string;
};

const cardItem = (
  item: CardItemView,
  source: SpendSource,
  origin: string,
  book: GroupBook | null,
): SpendItem => {
  // O cartão agrupa pela loja (spec cartões §14); a conta corrente, pelo recebedor.
  const group = book ? merchantGroup(item.description, book) : null;
  return {
    id: `${source}:${item.id}`,
    source,
    day: item.day,
    description: item.description,
    origin,
    category: item.category,
    amount: item.amount,
    installment: item.installment,
    merchant: group ? `g:${group.key}` : `m:${item.merchantKey || normalizeName(item.description)}`,
    merchantLabel: group?.label ?? item.description,
  };
};

/** Os gastos do mês: só saídas, fora a reserva (que não é gasto nem patrimônio que sai da conta). */
export function monthSpendItems(input: {
  entries: readonly CashEntry[];
  /** As faturas que fecharam no mês visto. */
  bills: readonly CardBillView[];
  /** As saídas da conta corrente do mês visto. */
  bank: readonly CardItemView[];
  /** As decisões de grupo do dono, para juntar as compras do cartão. */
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
  for (const bill of input.bills) {
    for (const item of bill.items) {
      // O repasse saiu e voltou (§13): não é gasto.
      if (!item.passThrough) items.push(cardItem(item, "CARTAO", bill.card, book));
    }
    if (bill.other !== 0) {
      items.push({
        id: `FATURA:${bill.id}`,
        source: "FATURA",
        day: bill.closedOn,
        description: "Cobrado na fatura sem detalhe",
        origin: bill.card,
        category: "outros-gastos",
        amount: bill.other,
        installment: null,
        merchant: `f:${bill.card}`,
        merchantLabel: "Cobrado na fatura sem detalhe",
      });
    }
  }
  for (const item of input.bank) items.push(cardItem(item, "CONTA", "Pix e boletos", null));
  return items;
}

/** Os gastos de uma categoria, do maior para o menor (os estornos no fim). */
export function itemsOfCategory(items: readonly SpendItem[], key: string): SpendItem[] {
  return items
    .filter((item) => item.category === key)
    .toSorted((a, b) => b.amount - a.amount || b.day.getTime() - a.day.getTime());
}

export type Villain = {
  merchant: string;
  /** O nome que aparece: a descrição mais recente ou, sem ela, o nome da categoria. */
  label: string;
  /** A categoria do maior gasto do grupo. */
  category: string;
  total: number;
  count: number;
  /** A parte do grupo no consumo do mês; nula sem consumo. */
  share: number | null;
  items: SpendItem[];
};

/** Quantos vilões a tela mostra. */
export const VILLAINS = 5;

/**
 * Os maiores vilões do mês: os gastos de consumo (essencial e estilo de vida) juntados pelo
 * estabelecimento, porque vinte pedidos pequenos no mesmo app pesam como uma compra grande. Os
 * estornos descontam do lugar; um lugar que não fica positivo não entra.
 */
export function topVillains(input: {
  items: readonly SpendItem[];
  categories: ReadonlyMap<string, CategoryDef>;
  /** O consumo do mês, para a parte de cada vilão. */
  consumption: number;
  groups?: readonly CategoryGroup[];
  limit?: number;
}): Villain[] {
  const groups = input.groups ?? CONSUMPTION_GROUPS;
  const byMerchant = new Map<string, SpendItem[]>();
  for (const item of input.items) {
    const category = input.categories.get(item.category);
    // Sem a categoria (apagada ou de outra direção), vale como Outros gastos, como no replay.
    const group = category?.direction === "OUT" ? category.group : "estilo";
    if (!groups.includes(group)) continue;
    byMerchant.set(item.merchant, [...(byMerchant.get(item.merchant) ?? []), item]);
  }
  const consumption = toCents(input.consumption);
  return [...byMerchant]
    .map(([merchant, items]) => {
      const cents = items.reduce((sum, item) => sum + toCents(item.amount), 0);
      const charges = items.filter((item) => item.amount > 0);
      const biggest = charges.toSorted((a, b) => b.amount - a.amount)[0] ?? items[0]!;
      const newest = items.toSorted((a, b) => b.day.getTime() - a.day.getTime())[0]!;
      return {
        merchant,
        label:
          newest.merchantLabel || input.categories.get(biggest.category)?.name || "Outros gastos",
        category: biggest.category,
        total: fromCents(cents),
        count: charges.length,
        share: consumption > 0 ? cents / consumption : null,
        items: items.toSorted((a, b) => b.amount - a.amount),
      };
    })
    .filter((villain) => villain.total > 0)
    .toSorted((a, b) => b.total - a.total || a.label.localeCompare(b.label, "pt-BR"))
    .slice(0, input.limit ?? VILLAINS);
}

/**
 * As entradas do mês uma a uma (spec 2026-11-29-para-onde-foi-pagina §4): os lançamentos à mão,
 * as entradas da conta que contam (com categoria) e uma linha só para os proventos da B3. São as
 * mesmas fontes que somam as entradas do mês, então a lista de uma categoria fecha com o total dela.
 */
export function monthIncomeItems(input: {
  entries: readonly CashEntry[];
  /** As entradas da conta do mês que contam (a categoria não é "ignorar"). */
  bankIn: readonly CardItemView[];
  b3: { amount: number; count: number; day: Date };
}): SpendItem[] {
  const items: SpendItem[] = [];
  if (input.b3.amount !== 0) {
    items.push({
      id: "B3:proventos",
      source: "B3",
      day: input.b3.day,
      description: `${input.b3.count} ${input.b3.count === 1 ? "pagamento" : "pagamentos"} da B3`,
      origin: "Extrato da B3",
      category: B3_DIVIDENDS,
      amount: input.b3.amount,
      installment: null,
      merchant: "b3",
      merchantLabel: "Proventos B3",
    });
  }
  for (const entry of input.entries) {
    if (entry.direction !== "IN") continue;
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
  for (const item of input.bankIn) items.push(cardItem(item, "CONTA", "Conta corrente", null));
  return items;
}

/**
 * As parcelas de compras de meses anteriores nos gastos do mês: as compras do cartão das faturas
 * que fecharam no mês com a parcela 2 em diante (a parcela 1 é compra do próprio ciclo), nos grupos
 * de consumo. É o que o mês "assumiu" de parcelamentos (pedido do dono de 2026-11-29).
 */
export function carriedInstallments(
  items: readonly SpendItem[],
  categories: ReadonlyMap<string, CategoryDef>,
): number {
  const cents = items
    .filter((item) => item.source === "CARTAO" && item.amount > 0)
    .filter((item) => isCarriedInstallment(item.installment))
    .filter((item) => {
      const category = categories.get(item.category);
      return CONSUMPTION_GROUPS.includes(category?.direction === "OUT" ? category.group : "estilo");
    })
    .reduce((sum, item) => sum + toCents(item.amount), 0);
  return fromCents(cents);
}

import {
  billLines,
  isCarriedInstallment,
  type CardBillView,
  type CardItemView,
  type CardLine,
  type OpenBillView,
} from "./card-month";
import { spendingOf } from "./cash-month";
import { CONSUMPTION_GROUPS } from "./insights";
import { fromCents, toCents } from "./money";
import type { CashEntry, CategoryDef } from "./types";

// O consumo que se mede contra o teto dos proventos (plano 2026-12-01-parcelas-no-teto): os
// lançamentos e os Pix e boletos do mês, as faturas que fecharam nele e, no mês corrente, a fatura
// aberta estimada (o lançado no ciclo mais as parcelas que ainda vão cair). Cada cobrança pertence a
// uma fatura só e cada fatura a um mês só, então nada conta duas vezes de um mês para o outro.

export type CeilingSpending = {
  /** O consumo contra o teto: igual ao do replay num mês fechado. */
  consumption: number;
  fixed: number;
  /** consumption − installments, piso 0. */
  newSpend: number;
  /** Parcelas 2+ de consumo nas faturas do mês (lançadas e por vir). */
  installments: number;
  /** Das parcelas, as que ainda vão cair (só fatura aberta). */
  pending: number;
  /** O consumo não fixo já decidido antes do dia 1º do mês (parcelas e compras antigas). */
  committed: number;
  /**
   * Do gasto novo, o que foi comprado antes do dia 1º do mês e já está nas faturas dele (compras de
   * 23 a 30/11 na fatura de dezembro): já decidido, como as parcelas. Sempre ≤ `newSpend`.
   */
  earlier: number;
  /** Essas compras uma a uma, da maior para a menor. */
  earlierItems: CardItemView[];
  /**
   * As compras e estornos já lançados nos cartões que fecharam no mês (sem repasse): contam na fatura
   * do mês seguinte, não neste. Nulo sem nada.
   */
  deferred: { month: string; amount: number } | null;
};

export function ceilingSpending(input: {
  month: string;
  /** Os lançamentos do mês. */
  entries: readonly CashEntry[];
  /** As saídas da conta corrente do mês. */
  bank: readonly CardLine[];
  /** As faturas fechadas no mês. */
  bills: readonly CardBillView[];
  openBills: readonly OpenBillView[];
  categories: ReadonlyMap<string, CategoryDef>;
}): CeilingSpending {
  const openOfMonth = input.openBills.filter((bill) => bill.month === input.month);
  const { consumption, fixed } = spendingOf({
    entries: input.entries,
    lines: [
      ...input.bills.flatMap(billLines),
      ...openOfMonth.flatMap((bill) => bill.lines),
      ...input.bank,
    ],
    categories: input.categories,
  });

  // Categoria desconhecida conta como estilo de vida, como em `carriedInstallments`.
  const consumes = (key: string) => {
    const category = input.categories.get(key);
    return CONSUMPTION_GROUPS.includes(category?.direction === "OUT" ? category.group : "estilo");
  };
  const isFixed = (key: string) => input.categories.get(key)?.fixed === true;
  const monthStart = new Date(`${input.month}-01T00:00:00.000Z`);

  const items: CardItemView[] = [
    ...input.bills.flatMap((bill) => bill.items),
    ...openOfMonth.flatMap((bill) => bill.items),
  ].filter((item) => !item.passThrough);

  let installments = 0;
  let pending = 0;
  let committed = 0;
  let earlier = 0;
  const earlierItems: CardItemView[] = [];
  for (const item of items) {
    const cents = toCents(item.amount);
    const carried = item.kind === "CHARGE" && cents > 0 && isCarriedInstallment(item.installment);
    if (carried && consumes(item.category)) installments += cents;
    if (!carried && item.day < monthStart && consumes(item.category)) {
      earlier += cents;
      if (item.kind === "CHARGE" && cents > 0) earlierItems.push(item);
    }
    if (!consumes(item.category) || isFixed(item.category)) continue;
    if (carried || item.day < monthStart) committed += cents;
  }
  for (const item of openOfMonth.flatMap((bill) => bill.pending)) {
    if (!consumes(item.category)) continue;
    const cents = toCents(item.amount);
    installments += cents;
    pending += cents;
    if (!isFixed(item.category)) committed += cents;
  }

  // Um cartão que fecha dentro do mês tem a fatura aberta no mês seguinte.
  const newSpendCents = Math.max(0, toCents(consumption) - installments);
  const later = input.openBills.filter((bill) => bill.month > input.month);
  const deferredCents = later
    .flatMap((bill) => bill.items)
    .filter((item) => !item.passThrough)
    .reduce((sum, item) => sum + toCents(item.amount), 0);
  const deferredMonth = later.map((bill) => bill.month).sort()[0];

  return {
    consumption,
    fixed,
    newSpend: fromCents(newSpendCents),
    installments: fromCents(installments),
    pending: fromCents(pending),
    committed: fromCents(Math.max(0, committed)),
    earlier: fromCents(Math.min(newSpendCents, Math.max(0, earlier))),
    earlierItems: earlierItems.toSorted((a, b) => b.amount - a.amount),
    deferred:
      deferredMonth && deferredCents > 0
        ? { month: deferredMonth, amount: fromCents(deferredCents) }
        : null,
  };
}

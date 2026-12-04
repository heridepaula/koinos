import type { CardAccount, CardBill, CardTransaction } from "@/features/credit-cards";
import { addMonths } from "@/shared/lib/time";
import { cardCycles } from "./card-cycle";
import { cardCategoryOf, type CardRule } from "./card-categories";
import { fromCents, toCents } from "./money";
import type { CategoryDef } from "./types";

// As parcelas a vencer (spec 2026-11-29-parcelas-a-vencer): o que as compras parceladas já
// compradas vão cobrar nas próximas faturas. Cada parcela vem com "n de N" e o mesmo valor, então o
// que falta é conhecido sem ler nada novo: da última fatura fechada de cada cartão saem N − n
// parcelas, uma por fatura seguinte; das compras da fatura aberta saem N − n + 1 (a própria parcela
// entra na próxima fatura). Só o que já foi comprado: compras novas entram quando acontecerem.

export type InstallmentItem = {
  id: string;
  card: string;
  description: string;
  category: string;
  /** O valor de cada parcela. */
  amount: number;
  /** A parcela que cai nesta fatura e o total delas. */
  number: number;
  total: number;
  /** O mês da fatura da última parcela. */
  lastMonth: string;
};

export type InstallmentMonth = {
  /** O mês da fatura (o do fechamento). */
  month: string;
  amount: number;
  items: InstallmentItem[];
};

export type InstallmentOutlook = {
  months: InstallmentMonth[];
  /** Tudo o que falta pagar em parcelas. */
  total: number;
  /** Quantas compras parceladas ainda têm parcela a vencer. */
  purchases: number;
};

export function installmentOutlook(input: {
  today: Date;
  accounts: readonly CardAccount[];
  bills: readonly CardBill[];
  transactions: readonly CardTransaction[];
  rules: readonly CardRule[];
  categories: ReadonlyMap<string, CategoryDef>;
}): InstallmentOutlook {
  const pending = cardCycles(input).flatMap((cycle) => cycle.pending);

  const months = new Map<string, { cents: number; items: InstallmentItem[] }>();
  let total = 0;
  for (const { tx, card, firstMonth, firstNumber } of pending) {
    const { total: count } = tx.installment!;
    const cents = toCents(tx.amount);
    const lastMonth = addMonths(firstMonth, count - firstNumber);
    const category = cardCategoryOf(tx, input.rules, input.categories);
    for (let number = firstNumber; number <= count; number += 1) {
      const month = addMonths(firstMonth, number - firstNumber);
      const slot = months.get(month) ?? { cents: 0, items: [] };
      slot.cents += cents;
      slot.items.push({
        id: tx.id,
        card,
        description: tx.description,
        category,
        amount: fromCents(cents),
        number,
        total: count,
        lastMonth,
      });
      months.set(month, slot);
      total += cents;
    }
  }
  return {
    months: [...months]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, slot]) => ({
        month,
        amount: fromCents(slot.cents),
        items: slot.items.sort(
          (a, b) => b.amount - a.amount || a.description.localeCompare(b.description),
        ),
      })),
    total: fromCents(total),
    purchases: pending.length,
  };
}

/**
 * O alívio: o primeiro mês em que as parcelas caem pela metade do primeiro mês ou mais, com quanto
 * libera por mês; nulo quando não cai tanto dentro da previsão.
 */
export function installmentRelief(
  months: readonly InstallmentMonth[],
): { month: string; amount: number; freed: number } | null {
  const first = months[0];
  if (!first) return null;
  for (const month of months.slice(1)) {
    if (month.amount <= first.amount / 2) {
      return {
        month: month.month,
        amount: month.amount,
        freed: fromCents(toCents(first.amount) - toCents(month.amount)),
      };
    }
  }
  return null;
}

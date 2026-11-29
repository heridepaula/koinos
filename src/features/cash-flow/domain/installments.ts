import {
  billClosingDay,
  type CardAccount,
  type CardBill,
  type CardTransaction,
} from "@/features/credit-cards";
import { addMonths, monthKeyOfTradeDate } from "@/shared/lib/time";
import { cardCategoryOf, type CardRule } from "./card-categories";
import { fromCents, toCents } from "./money";
import { passThroughIds } from "./pass-through";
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

type Pending = {
  tx: CardTransaction;
  card: string;
  /** O mês da fatura em que cai a primeira parcela ainda a pagar, e qual parcela é. */
  firstMonth: string;
  firstNumber: number;
};

const plain = (text: string) => text.replace(/\s+/g, " ").trim().toUpperCase();

/** A mesma compra parcelada, de fatura em fatura: a descrição, o valor da parcela e o total. */
const purchaseKey = (tx: CardTransaction) =>
  `${tx.accountId}|${plain(tx.description)}|${toCents(Math.abs(tx.amount))}|${tx.installment?.total}`;

export function installmentOutlook(input: {
  today: Date;
  accounts: readonly CardAccount[];
  bills: readonly CardBill[];
  transactions: readonly CardTransaction[];
  rules: readonly CardRule[];
  categories: ReadonlyMap<string, CategoryDef>;
}): InstallmentOutlook {
  const passThrough = passThroughIds(input.transactions, input.rules);
  const parceled = (tx: CardTransaction) =>
    tx.accountType !== "BANK" &&
    tx.kind === "CHARGE" &&
    tx.installment !== null &&
    tx.installment.total > 1 &&
    !passThrough.has(tx.id);
  const pending: Pending[] = [];
  const currentMonth = monthKeyOfTradeDate(input.today);

  for (const account of input.accounts.filter((item) => item.type === "CREDIT")) {
    const ofAccount = input.transactions.filter((tx) => tx.accountId === account.accountId);
    const closed = input.bills
      .filter((bill) => bill.accountId === account.accountId)
      .map((bill) => ({ bill, closedOn: billClosingDay(bill, ofAccount) }))
      .filter((item) => item.closedOn <= input.today)
      .sort((a, b) => b.closedOn.getTime() - a.closedOn.getTime());
    const last = closed[0];
    // Sem fatura fechada, a próxima fatura é a do mês corrente.
    const baseMonth = last ? monthKeyOfTradeDate(last.closedOn) : addMonths(currentMonth, -1);
    const closedIds = new Set(closed.map((item) => item.bill.billId));
    const projected = new Set<string>();

    for (const tx of ofAccount.filter(
      (item) => last && item.billId === last.bill.billId && parceled(item),
    )) {
      const { number, total } = tx.installment!;
      if (number >= total) continue;
      pending.push({
        tx,
        card: account.name,
        firstMonth: addMonths(baseMonth, 1),
        firstNumber: number + 1,
      });
      // As parcelas seguintes desta compra, se o banco já as lançar na fatura aberta, não somam de novo.
      for (let next = number + 1; next <= total; next += 1)
        projected.add(`${purchaseKey(tx)}#${next}`);
    }

    // A fatura aberta: o que não está em nenhuma fatura fechada, depois do último fechamento.
    for (const tx of ofAccount.filter(
      (item) =>
        parceled(item) && !closedIds.has(item.billId ?? "") && (!last || item.date > last.closedOn),
    )) {
      const { number } = tx.installment!;
      if (projected.has(`${purchaseKey(tx)}#${number}`)) continue;
      pending.push({
        tx,
        card: account.name,
        firstMonth: addMonths(baseMonth, 1),
        firstNumber: number,
      });
    }
  }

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

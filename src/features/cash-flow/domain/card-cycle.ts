import {
  billClosingDay,
  type CardAccount,
  type CardBill,
  type CardTransaction,
} from "@/features/credit-cards";
import { addMonths, monthKeyOfTradeDate } from "@/shared/lib/time";
import type { CardRule } from "./card-categories";
import { toCents } from "./money";
import { passThroughIds } from "./pass-through";

// O ciclo aberto de cada cartão (plano 2026-12-01-parcelas-no-teto): o que já foi lançado depois do
// último fechamento e as parcelas de compras antigas que ainda vão cair na próxima fatura. A
// projeção das parcelas (`installmentOutlook`) e a fatura aberta estimada (`openBills`) leem daqui,
// para os dois falarem do mesmo ciclo.

/** Compra ou estorno do cartão (a conta corrente tem a regra dela, `bankOutflows`). */
export const isSpending = (tx: CardTransaction) =>
  tx.accountType !== "BANK" && (tx.kind === "CHARGE" || tx.kind === "REFUND");

const plain = (text: string) => text.replace(/\s+/g, " ").trim().toUpperCase();

/** A mesma compra parcelada, de fatura em fatura: a descrição, o valor da parcela e o total. */
export const purchaseKey = (tx: CardTransaction) =>
  `${tx.accountId}|${plain(tx.description)}|${toCents(Math.abs(tx.amount))}|${tx.installment?.total}`;

export type PendingInstallment = {
  tx: CardTransaction;
  card: string;
  /** O mês da fatura em que cai a primeira parcela ainda a pagar, e qual parcela é. */
  firstMonth: string;
  firstNumber: number;
};

export type CardCycle = {
  account: CardAccount;
  /** O fechamento da última fatura fechada até hoje; nulo sem fatura fechada. */
  lastClosedOn: Date | null;
  /** O mês da fatura aberta, nunca antes do mês corrente. */
  openMonth: string;
  /** Compras e estornos do ciclo aberto, sem repasse. */
  open: CardTransaction[];
  /** O que `installmentOutlook` projeta deste cartão. */
  pending: PendingInstallment[];
  /** `purchaseKey(tx)#number` das compras parceladas do ciclo aberto. */
  posted: ReadonlySet<string>;
};

export function cardCycles(input: {
  today: Date;
  accounts: readonly CardAccount[];
  bills: readonly CardBill[];
  transactions: readonly CardTransaction[];
  rules: readonly CardRule[];
}): CardCycle[] {
  const passThrough = passThroughIds(input.transactions, input.rules);
  const parceled = (tx: CardTransaction) =>
    tx.kind === "CHARGE" && tx.installment !== null && tx.installment.total > 1;
  const currentMonth = monthKeyOfTradeDate(input.today);
  const cycles: CardCycle[] = [];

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
    const openMonth = last ? addMonths(baseMonth, 1) : currentMonth;

    // O ciclo aberto: o que não está em fatura fechada e veio depois do último fechamento. No dia do
    // fechamento, a compra PENDING sem fatura é do ciclo seguinte (a Pluggy a lança depois do corte).
    const inOpenCycle = (tx: CardTransaction) => {
      if (!isSpending(tx) || passThrough.has(tx.id) || closedIds.has(tx.billId ?? "")) return false;
      if (!last) return monthKeyOfTradeDate(tx.date) === currentMonth;
      return (
        tx.date > last.closedOn ||
        (tx.date.getTime() === last.closedOn.getTime() &&
          tx.status === "PENDING" &&
          tx.billId === null)
      );
    };
    const open = ofAccount.filter(inOpenCycle);
    const posted = new Set<string>();
    const pending: PendingInstallment[] = [];
    const projected = new Set<string>();

    for (const tx of ofAccount.filter(
      (item) =>
        last &&
        item.billId === last.bill.billId &&
        isSpending(item) &&
        parceled(item) &&
        !passThrough.has(item.id),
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

    // A projeção das parcelas lê todo o ciclo sem fatura fechada, mesmo sem fatura fechada alguma.
    const parceledOpen = last
      ? open.filter(parceled)
      : ofAccount.filter(
          (tx) =>
            isSpending(tx) &&
            parceled(tx) &&
            !passThrough.has(tx.id) &&
            !closedIds.has(tx.billId ?? ""),
        );
    for (const tx of parceledOpen) {
      const { number } = tx.installment!;
      const key = `${purchaseKey(tx)}#${number}`;
      posted.add(key);
      if (projected.has(key)) continue;
      pending.push({
        tx,
        card: account.name,
        firstMonth: addMonths(baseMonth, 1),
        firstNumber: number,
      });
    }

    cycles.push({
      account,
      lastClosedOn: last?.closedOn ?? null,
      openMonth: openMonth < currentMonth ? currentMonth : openMonth,
      open,
      pending,
      posted,
    });
  }
  return cycles;
}

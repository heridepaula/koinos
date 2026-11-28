import { fromCents, toCents } from "./money";
import type { CardBill, CardTransaction } from "./types";

// O gasto de uma fatura fechada (spec §5.3). O total a pagar não é o gasto: o banco abate o que foi
// pago durante o ciclo e traz o saldo anterior não pago. Pela conta da fatura,
//   total(B) = total(B−1) − pagamentos(B) + compras(B) − estornos(B) + encargos não detalhados,
// então o gasto (compras − estornos + o resto) = total(B) − total(B−1) + pagamentos(B).

const DAY_MS = 86_400_000;
/** A fatura anterior vence de 20 a 40 dias antes. */
const PREVIOUS_MIN_DAYS = 20;
const PREVIOUS_MAX_DAYS = 40;
/** Sem fechamento nem transação, o fechamento é o vencimento menos 7 dias. */
const CLOSING_BEFORE_DUE_DAYS = 7;

export type BillSpending = {
  /** O que entra no mês do fechamento. */
  spending: number;
  charges: number;
  /** Estornos, positivo. */
  refunds: number;
  /** Pagamentos ligados à fatura, positivo. */
  payments: number;
  previousTotal: number | null;
  /** Falso quando a conta da fatura não pôde ser feita e o gasto é só compras − estornos. */
  reconciled: boolean;
};

const ofBill = (bill: CardBill, transactions: readonly CardTransaction[]) =>
  transactions.filter((tx) => tx.billId === bill.billId && tx.accountId === bill.accountId);

export function previousBill(bill: CardBill, bills: readonly CardBill[]): CardBill | null {
  let best: CardBill | null = null;
  for (const other of bills) {
    if (other.accountId !== bill.accountId || other.billId === bill.billId) continue;
    const days = (bill.dueDate.getTime() - other.dueDate.getTime()) / DAY_MS;
    if (days < PREVIOUS_MIN_DAYS || days > PREVIOUS_MAX_DAYS) continue;
    if (!best || other.dueDate > best.dueDate) best = other;
  }
  return best;
}

export function billClosingDay(bill: CardBill, transactions: readonly CardTransaction[]): Date {
  if (bill.closingDate) return bill.closingDate;
  const posted = ofBill(bill, transactions).filter((tx) => tx.status === "POSTED");
  if (posted.length > 0) {
    return new Date(Math.max(...posted.map((tx) => tx.date.getTime())));
  }
  return new Date(bill.dueDate.getTime() - CLOSING_BEFORE_DUE_DAYS * DAY_MS);
}

export function billSpending(
  bill: CardBill,
  bills: readonly CardBill[],
  transactions: readonly CardTransaction[],
): BillSpending {
  let charges = 0;
  let refunds = 0;
  let payments = 0;
  for (const tx of ofBill(bill, transactions)) {
    const cents = toCents(Math.abs(tx.amount));
    if (tx.kind === "CHARGE") charges += cents;
    else if (tx.kind === "REFUND") refunds += cents;
    else payments += cents;
  }
  const previous = previousBill(bill, bills);
  const previousTotal = previous ? toCents(previous.totalAmount) : null;
  const reconciled = previousTotal !== null && (payments > 0 || previousTotal === 0);
  const spending = reconciled
    ? toCents(bill.totalAmount) - previousTotal + payments
    : charges - refunds;
  return {
    spending: fromCents(spending),
    charges: fromCents(charges),
    refunds: fromCents(refunds),
    payments: fromCents(payments),
    previousTotal: previousTotal === null ? null : fromCents(previousTotal),
    reconciled,
  };
}

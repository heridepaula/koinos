import {
  billClosingDay,
  billSpending,
  type CardAccount,
  type CardBill,
  type CardTransaction,
} from "@/features/credit-cards";
import { monthKeyOfTradeDate } from "@/shared/lib/time";
import { cardCategoryOf, type CardRule } from "./card-categories";
import { fromCents, toCents } from "./money";
import { passThroughIds } from "./pass-through";
import type { CategoryDef } from "./types";

// Os cartões no fluxo de caixa (spec cartões §6): a fatura fechada entra no mês do fechamento, por
// categoria, e as compras do mês (pelo dia da compra) alimentam o ritmo diário.

/** Uma saída do cartão numa categoria; negativa quando os estornos passam das compras. */
export type CardLine = { category: string; amount: number };

export type CardItemView = {
  id: string;
  day: Date;
  description: string;
  amount: number;
  category: string;
  /** "2/10" numa parcela. */
  installment: string | null;
  kind: "CHARGE" | "REFUND";
  merchantKey: string;
  /** Repasse: compra para outra pessoa, devolvida e adiantada na fatura; não é gasto (§13). */
  passThrough: boolean;
};

export type CardBillView = {
  id: string;
  card: string;
  /** O banco do item, quando é outro nome que o do cartão. */
  institution: string | null;
  closedOn: Date;
  dueDate: Date;
  /** O que entra no mês: o gasto da fatura (spec cartões §5.3). */
  spending: number;
  /** O total a pagar que o banco mostra. */
  totalAmount: number;
  /** O gasto acima do total a pagar: o que já foi pago antes do fechamento. */
  paidBefore: number;
  /** O que o banco cobrou e não detalhou como compra. */
  other: number;
  /** Os repasses da fatura: já fora de `spending` e das linhas. */
  passThrough: number;
  reconciled: boolean;
  /** Por categoria, do maior para o menor. */
  lines: CardLine[];
  /** As compras e os estornos, do mais novo ao mais velho (os repasses também, marcados). */
  items: CardItemView[];
};

export type CardConnectionInfo = { label: string; accounts: readonly CardAccount[] };

type Categorize = {
  rules: readonly CardRule[];
  categories: ReadonlyMap<string, CategoryDef>;
};

/** Compra ou estorno do cartão (a conta corrente tem a regra dela, `bankOutflows`). */
const isSpending = (tx: CardTransaction) =>
  tx.accountType !== "BANK" && (tx.kind === "CHARGE" || tx.kind === "REFUND");

/** Soma por categoria, em centavos, do maior para o menor (empate pela chave). */
function linesOf(items: readonly { category: string; amount: number }[]): CardLine[] {
  const sums = new Map<string, number>();
  for (const item of items) {
    sums.set(item.category, (sums.get(item.category) ?? 0) + toCents(item.amount));
  }
  return [...sums]
    .map(([category, cents]) => ({ category, amount: fromCents(cents) }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
}

function itemOf(
  tx: CardTransaction,
  input: Categorize,
  passThrough: ReadonlySet<string> = new Set(),
): CardItemView {
  return {
    id: tx.id,
    day: tx.date,
    description: tx.description,
    amount: tx.amount,
    category: cardCategoryOf(tx, input.rules, input.categories),
    installment: tx.installment ? `${tx.installment.number}/${tx.installment.total}` : null,
    kind: tx.kind === "REFUND" ? "REFUND" : "CHARGE",
    merchantKey: tx.merchantKey,
    passThrough: passThrough.has(tx.id),
  };
}

/** As faturas fechadas de `startMonth` até hoje, da mais nova para a mais velha. */
export function closedBills(
  input: Categorize & {
    startMonth: string;
    today: Date;
    connections: readonly CardConnectionInfo[];
    bills: readonly CardBill[];
    transactions: readonly CardTransaction[];
  },
): CardBillView[] {
  const views: CardBillView[] = [];
  const passThrough = passThroughIds(input.transactions, input.rules);
  for (const bill of input.bills) {
    const closedOn = billClosingDay(bill, input.transactions);
    if (closedOn > input.today || monthKeyOfTradeDate(closedOn) < input.startMonth) continue;
    const connection = input.connections.find((conn) =>
      conn.accounts.some((account) => account.accountId === bill.accountId),
    );
    const card =
      connection?.accounts.find((account) => account.accountId === bill.accountId)?.name ??
      "Cartão";
    const spending = billSpending(bill, input.bills, input.transactions);
    const items = input.transactions
      .filter((tx) => tx.billId === bill.billId && tx.accountId === bill.accountId)
      .filter(isSpending)
      .map((tx) => itemOf(tx, input, passThrough))
      .sort((a, b) => b.day.getTime() - a.day.getTime());
    const lines = linesOf(items.filter((item) => !item.passThrough));
    const itemized = lines.reduce((sum, line) => sum + toCents(line.amount), 0);
    // O repasse saiu e voltou: sai do gasto da fatura, e o adiantamento dele continua no "pago antes".
    const passed = items
      .filter((item) => item.passThrough)
      .reduce((sum, item) => sum + toCents(item.amount), 0);
    const spent = toCents(spending.spending) - passed;
    const paidBefore = toCents(spending.spending) - toCents(bill.totalAmount);
    views.push({
      id: bill.id,
      card,
      institution: connection && connection.label !== card ? connection.label : null,
      closedOn,
      dueDate: bill.dueDate,
      spending: fromCents(spent),
      totalAmount: bill.totalAmount,
      paidBefore: paidBefore > 0 ? fromCents(paidBefore) : 0,
      other: fromCents(spent - itemized),
      passThrough: fromCents(passed),
      reconciled: spending.reconciled,
      lines,
      items,
    });
  }
  return views.sort(
    (a, b) => b.closedOn.getTime() - a.closedOn.getTime() || a.card.localeCompare(b.card),
  );
}

/** O que a fatura leva ao replay: as linhas e os outros da fatura em Outros gastos. */
export function billLines(bill: CardBillView): CardLine[] {
  return bill.other === 0
    ? bill.lines
    : [...bill.lines, { category: "outros-gastos", amount: bill.other }];
}

/** As compras do mês (pelo dia da compra), por categoria: o ritmo diário (spec cartões §6.3). */
export function monthPurchases(
  input: Categorize & { month: string; transactions: readonly CardTransaction[] },
): { lines: CardLine[]; items: CardItemView[]; amount: number; count: number } {
  const passThrough = passThroughIds(input.transactions, input.rules);
  const items = input.transactions
    .filter((tx) => isSpending(tx) && monthKeyOfTradeDate(tx.date) === input.month)
    .filter((tx) => !passThrough.has(tx.id))
    .map((tx) => itemOf(tx, input));
  const lines = linesOf(items);
  return {
    lines,
    items,
    amount: fromCents(lines.reduce((sum, line) => sum + toCents(line.amount), 0)),
    count: items.filter((item) => item.kind === "CHARGE").length,
  };
}

const DAY_MS = 86_400_000;
/** Um pagamento do cartão casa com a saída da conta de mesmo valor até 2 dias antes ou depois. */
const PAYMENT_MATCH_DAYS = 2;
/** Transferência entre contas do titular, investimentos e pagamento de cartão (Pluggy). */
const EXCLUDED_CATEGORY = /^(04|03)|^05100000$/;

/**
 * O pagamento da fatura pela descrição ("Pagamento efetuado - Pagamento Fatura - …", no Inter): vale
 * mesmo antes de o cartão registrar o pagamento. Em 29/11/2026 o boleto de R$ 8.663,00 saiu da conta
 * sem o pagamento no cartão e contou duas vezes, na fatura e em "Pix e boletos". O boleto do cartão
 * da Amazon vem como "Pagamento de Título - BANCO BRADESCARD S A": o Bradescard só emite cartão, então
 * qualquer valor pago a ele é fatura (o dono pode pagar outro valor que não o total).
 */
const BILL_PAYMENT_TEXT = /PAGAMENTO\s+(DE\s+)?FATURA|FATURA\s+(DO\s+)?CARTAO|BRADESCARD/;
/** Um boleto do valor exato de uma fatura, até 10 dias antes do fechamento ou depois do vencimento. */
const BILL_WINDOW_DAYS = 10;

const plainText = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

/**
 * As saídas da conta corrente que entram no fluxo de caixa (spec cartões §12): Pix e boletos, sem o
 * pagamento da fatura do cartão (já conta pela fatura), sem as transferências entre contas do
 * titular e sem investimentos. Do mais novo ao mais velho, com o valor positivo.
 *
 * O pagamento da fatura sai por três caminhos: o mesmo valor pago no cartão em até 2 dias, a
 * descrição de pagamento de fatura, ou o valor exato de uma fatura perto do fechamento ou do
 * vencimento (o boleto de outro banco, como o da Bradescard).
 */
export function bankOutflows(
  input: Categorize & { transactions: readonly CardTransaction[]; bills?: readonly CardBill[] },
): CardItemView[] {
  const payments = input.transactions
    .filter((tx) => tx.accountType !== "BANK" && tx.kind === "PAYMENT")
    .map((tx) => ({ cents: toCents(Math.abs(tx.amount)), time: tx.date.getTime(), used: false }));
  const items: CardItemView[] = [];
  const outflows = input.transactions
    .filter((tx) => tx.accountType === "BANK" && tx.amount < 0)
    .filter((tx) => !tx.selfTransfer && !EXCLUDED_CATEGORY.test(tx.categoryId ?? ""))
    .sort((a, b) => a.date.getTime() - b.date.getTime() || a.id.localeCompare(b.id));
  const billWindows = (input.bills ?? []).map((bill) => ({
    cents: toCents(bill.totalAmount),
    from: (bill.closingDate ?? bill.dueDate).getTime() - BILL_WINDOW_DAYS * DAY_MS,
    to: bill.dueDate.getTime() + BILL_WINDOW_DAYS * DAY_MS,
  }));
  for (const tx of outflows) {
    const cents = toCents(Math.abs(tx.amount));
    if (BILL_PAYMENT_TEXT.test(plainText(tx.description))) continue;
    const time = tx.date.getTime();
    if (billWindows.some((bill) => bill.cents === cents && time >= bill.from && time <= bill.to)) {
      continue;
    }
    const payment = payments.find(
      (p) =>
        !p.used &&
        p.cents === cents &&
        Math.abs(p.time - tx.date.getTime()) <= PAYMENT_MATCH_DAYS * DAY_MS,
    );
    if (payment) {
      payment.used = true;
      continue;
    }
    items.push({ ...itemOf(tx, input), amount: fromCents(cents), kind: "CHARGE" });
  }
  return items.sort((a, b) => b.day.getTime() - a.day.getTime() || a.id.localeCompare(b.id));
}

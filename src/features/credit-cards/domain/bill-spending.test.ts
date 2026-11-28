import { describe, expect, it } from "vitest";
import { billClosingDay, billSpending, previousBill } from "./bill-spending";
import type { CardBill, CardTransaction } from "./types";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const bill = (
  billId: string,
  due: string,
  total: number,
  patch: Partial<CardBill> = {},
): CardBill => ({
  id: `doc-${billId}`,
  billId,
  accountId: "card",
  dueDate: day(due),
  closingDate: null,
  totalAmount: total,
  minimumPayment: null,
  ...patch,
});

let seq = 0;
const tx = (
  billId: string | null,
  amount: number,
  patch: Partial<CardTransaction> = {},
): CardTransaction => {
  seq += 1;
  return {
    id: `t${seq}`,
    accountId: "card",
    accountType: "CREDIT",
    operationType: null,
    selfTransfer: false,
    billId,
    date: day("2026-11-10"),
    amount,
    description: "LOJA",
    merchantKey: "LOJA",
    categoryId: null,
    status: "POSTED",
    kind: amount > 0 ? "CHARGE" : "REFUND",
    installment: null,
    ...patch,
  };
};
const payment = (billId: string, amount: number) =>
  tx(billId, -amount, { kind: "PAYMENT", description: "PAGAMENTO ON LINE" });

// As três faturas reais do Inter (lidas em 2026-11-28), com os mesmos R$ 36,50 não detalhados.
const B0 = bill("b0", "2026-09-01", 9013.96);
const B1 = bill("b1", "2026-10-01", 8177.02);
const B2 = bill("b2", "2026-11-01", 10064.62);
const B3 = bill("b3", "2026-12-01", 8694.51, { closingDate: day("2026-11-23") });
const BILLS = [B0, B1, B2, B3];
const TXS = [
  tx("b3", 9000),
  tx("b3", 208.05),
  tx("b3", -52.04),
  payment("b3", 10064.62),
  payment("b3", 498),
  tx("b2", 10049.19),
  payment("b2", 8177.02),
  payment("b2", 21.07),
  tx("b1", 8919.53),
  tx("b1", -443.23),
  payment("b1", 9013.96),
  payment("b1", 335.78),
];

describe("billSpending: total(B) − total(B−1) + pagamentos(B)", () => {
  it("a fatura de 01/12/2026: 9.192,51", () => {
    expect(billSpending(B3, BILLS, TXS)).toEqual({
      spending: 9192.51,
      charges: 9208.05,
      refunds: 52.04,
      payments: 10562.62,
      previousTotal: 10064.62,
      reconciled: true,
    });
  });

  it("as de 01/11 e 01/10: 10.085,69 e 8.512,80", () => {
    expect(billSpending(B2, BILLS, TXS).spending).toBe(10085.69);
    expect(billSpending(B1, BILLS, TXS).spending).toBe(8512.8);
  });

  it("sem a fatura anterior: compras − estornos, sem conciliar", () => {
    expect(billSpending(B3, [B3], TXS)).toMatchObject({ spending: 9156.01, reconciled: false });
  });

  it("anterior com total e nenhum pagamento ligado: compras − estornos, sem conciliar", () => {
    const txs = TXS.filter((t) => !(t.billId === "b3" && t.kind === "PAYMENT"));
    expect(billSpending(B3, BILLS, txs)).toMatchObject({ spending: 9156.01, reconciled: false });
  });

  it("anterior zerada e sem pagamento: o total da fatura", () => {
    const zero = bill("bz", "2026-11-01", 0);
    expect(billSpending(B3, [zero, B3], [tx("b3", 8000)])).toMatchObject({
      spending: 8694.51,
      reconciled: true,
    });
  });

  it("anterior a 15 ou 45 dias não é a anterior", () => {
    expect(previousBill(B3, [bill("x", "2026-11-16", 1), B3])).toBeNull();
    expect(previousBill(B3, [bill("y", "2026-10-17", 1), B3])).toBeNull();
    expect(previousBill(B3, BILLS)?.billId).toBe("b2");
  });

  it("rotativo: o saldo anterior não pago sai pela subtração, os juros ficam", () => {
    const prev = bill("p", "2026-11-01", 1000);
    const cur = bill("c", "2026-12-01", 1150);
    const result = billSpending(cur, [prev, cur], [tx("c", 400), payment("c", 300)]);
    expect(result.spending).toBe(450);
  });

  it("transação de outra conta com o mesmo billId fica fora", () => {
    const other = tx("b3", 5000, { accountId: "outro" });
    expect(billSpending(B3, BILLS, [...TXS, other]).charges).toBe(9208.05);
  });
});

describe("billClosingDay", () => {
  it("o fechamento informado", () => {
    expect(billClosingDay(B3, TXS)).toEqual(day("2026-11-23"));
  });

  it("sem ele, o dia da última confirmada da fatura", () => {
    const txs = [
      tx("b2", 1, { date: day("2026-10-20") }),
      tx("b2", 1, { date: day("2026-10-23") }),
    ];
    expect(
      billClosingDay(B2, [...txs, tx("b2", 1, { date: day("2026-10-25"), status: "PENDING" })]),
    ).toEqual(day("2026-10-23"));
  });

  it("sem transação, o vencimento − 7 dias", () => {
    expect(billClosingDay(B2, [])).toEqual(day("2026-10-25"));
  });
});

import { describe, expect, it } from "vitest";
import type { CardBill, CardTransaction } from "@/features/credit-cards";
import { buildCategories } from "./categories";
import { installmentOutlook, installmentRelief } from "./installments";

const CATS = buildCategories([], []);
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const ACCOUNTS = [
  { accountId: "card", type: "CREDIT", name: "BLACK", brand: null },
  { accountId: "bank", type: "BANK", name: "INTER", brand: null },
];

const bill = (billId: string, closing: string, due: string): CardBill => ({
  id: `doc-${billId}`,
  billId,
  accountId: "card",
  dueDate: day(due),
  closingDate: day(closing),
  totalAmount: 0,
  minimumPayment: null,
});

let seq = 0;
const tx = (
  billId: string | null,
  amount: number,
  installment: [number, number] | null,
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
    description: `LOJA ${seq}`,
    merchantKey: `LOJA ${seq}`,
    categoryId: "08000000",
    status: "POSTED",
    kind: "CHARGE",
    installment: installment ? { number: installment[0], total: installment[1] } : null,
    ...patch,
  };
};

const NOV = bill("nov", "2026-11-23", "2026-12-01");
const OCT = bill("oct", "2026-10-23", "2026-11-01");
const TODAY = day("2026-11-29");

const run = (transactions: CardTransaction[], rules = []) =>
  installmentOutlook({
    today: TODAY,
    accounts: ACCOUNTS,
    bills: [OCT, NOV],
    transactions,
    rules,
    categories: CATS,
  });

describe("installmentOutlook", () => {
  it("da última fatura fechada saem as parcelas que faltam, uma por fatura seguinte", () => {
    // A troca de óleo de 18/11 em 2 vezes, uma compra em 10 vezes na 2ª e uma à vista.
    const oil = tx("nov", 286.5, [1, 2], { description: "SUPER TROCA DE OLEO" });
    const school = tx("nov", 208.05, [2, 10]);
    const outlook = run([oil, school, tx("nov", 50, null), tx("oct", 999, [1, 3])]);
    expect(outlook.months.map((m) => [m.month, m.amount])).toEqual([
      ["2026-12", 494.55],
      ["2027-01", 208.05],
      ["2027-02", 208.05],
      ["2027-03", 208.05],
      ["2027-04", 208.05],
      ["2027-05", 208.05],
      ["2027-06", 208.05],
      ["2027-07", 208.05],
    ]);
    expect(outlook.total).toBe(1950.9);
    expect(outlook.purchases).toBe(2);
    expect(
      outlook.months[0]!.items.find((i) => i.description === "SUPER TROCA DE OLEO"),
    ).toMatchObject({
      number: 2,
      total: 2,
      lastMonth: "2026-12",
    });
  });

  it("a última parcela já paga não deixa nada", () => {
    expect(run([tx("nov", 100, [3, 3])]).months).toEqual([]);
  });

  it("a compra parcelada da fatura aberta entra com a própria parcela na próxima fatura", () => {
    const amazon = tx(null, 98.11, [1, 3], { status: "PENDING", date: day("2026-11-26") });
    expect(run([amazon]).months.map((m) => [m.month, m.amount])).toEqual([
      ["2026-12", 98.11],
      ["2027-01", 98.11],
      ["2027-02", 98.11],
    ]);
  });

  it("a parcela que o banco já lançou na fatura aberta não soma duas vezes", () => {
    const closed = tx("nov", 100, [2, 4], { description: "LOJA X" });
    const reposted = tx("dez", 100, [3, 4], { description: "LOJA X", date: day("2026-11-25") });
    expect(run([closed, reposted]).months.map((m) => m.amount)).toEqual([100, 100]);
  });

  it("o repasse fica de fora", () => {
    const passed = tx("nov", 300, [1, 2], { merchantKey: "BILHUNICO" });
    const rules = [{ scope: "TX" as const, key: passed.id, category: "repasse" }];
    expect(run([passed], rules as never).months).toEqual([]);
  });
});

describe("installmentRelief", () => {
  it("o primeiro mês em que as parcelas caem à metade ou mais", () => {
    const months = [
      { month: "2026-12", amount: 3123.74, items: [] },
      { month: "2027-01", amount: 1719.21, items: [] },
      { month: "2027-02", amount: 649.58, items: [] },
    ];
    expect(installmentRelief(months)).toEqual({ month: "2027-02", amount: 649.58, freed: 2474.16 });
    expect(installmentRelief(months.slice(0, 2))).toBeNull();
  });
});

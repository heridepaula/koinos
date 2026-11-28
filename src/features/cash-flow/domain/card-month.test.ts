import { describe, expect, it } from "vitest";
import type { CardBill, CardTransaction } from "@/features/credit-cards";
import { buildCategories } from "./categories";
import { billLines, closedBills, monthPurchases } from "./card-month";

const CATS = buildCategories([], []);
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const INTER = {
  label: "BANCO INTER",
  accounts: [
    { accountId: "bank", type: "BANK", name: "BANCO INTER", brand: null },
    { accountId: "card", type: "CREDIT", name: "BLACK", brand: "MASTERCARD" },
  ],
};
const AMAZON = {
  label: "AMAZON",
  accounts: [{ accountId: "amazon", type: "CREDIT", name: "AMAZON", brand: "VISA" }],
};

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
    billId,
    date: day("2026-11-10"),
    amount,
    description: "LOJA",
    merchantKey: "LOJA",
    categoryId: "10000000",
    status: "POSTED",
    kind: amount > 0 ? "CHARGE" : "REFUND",
    installment: null,
    ...patch,
  };
};

const B2 = bill("b2", "2026-11-01", 10064.62, { closingDate: day("2026-10-23") });
const B3 = bill("b3", "2026-12-01", 8694.51, { closingDate: day("2026-11-23") });
const TXS = [
  tx("b3", 9000),
  tx("b3", 208.05, { categoryId: "07020003", installment: { number: 2, total: 10 } }),
  tx("b3", -52.04, { categoryId: "08040000" }),
  tx("b3", -10064.62, { kind: "PAYMENT", categoryId: "08000000" }),
  tx("b3", -498, { kind: "PAYMENT", categoryId: "08000000" }),
  tx("b2", 10064.62, { date: day("2026-10-10") }),
];

const run = (patch: Partial<Parameters<typeof closedBills>[0]> = {}) =>
  closedBills({
    startMonth: "2026-11",
    today: day("2026-11-28"),
    connections: [INTER],
    bills: [B2, B3],
    transactions: TXS,
    rules: [],
    categories: CATS,
    ...patch,
  });

describe("closedBills", () => {
  it("a fatura de 23/11 fica em novembro, com o gasto, o pago antes e os outros da fatura", () => {
    const [view] = run();
    expect(run()).toHaveLength(1);
    expect(view).toMatchObject({
      id: "doc-b3",
      card: "BLACK",
      institution: "BANCO INTER",
      closedOn: day("2026-11-23"),
      dueDate: day("2026-12-01"),
      spending: 9192.51,
      totalAmount: 8694.51,
      paidBefore: 498,
      other: 36.5,
      reconciled: true,
    });
    expect(view?.lines).toEqual([
      { category: "mercado", amount: 9000 },
      { category: "educacao", amount: 208.05 },
      { category: "compras", amount: -52.04 },
    ]);
    expect(view?.items.map((item) => [item.kind, item.installment])).toEqual([
      ["CHARGE", null],
      ["CHARGE", "2/10"],
      ["REFUND", null],
    ]);
  });

  it("billLines leva os outros da fatura a Outros gastos", () => {
    const [view] = run();
    expect(billLines(view!).at(-1)).toEqual({ category: "outros-gastos", amount: 36.5 });
  });

  it("fatura que fecha depois de hoje fica fora", () => {
    expect(run({ today: day("2026-11-22") })).toHaveLength(0);
  });

  it("dois cartões com fatura em novembro: as duas, a mais nova primeiro", () => {
    const amazon = bill("a1", "2026-12-08", 300, {
      accountId: "amazon",
      closingDate: day("2026-11-27"),
    });
    const views = run({
      connections: [INTER, AMAZON],
      bills: [B2, B3, amazon],
      transactions: [...TXS, tx("a1", 300, { accountId: "amazon" })],
    });
    expect(views.map((v) => [v.card, v.institution])).toEqual([
      ["AMAZON", null],
      ["BLACK", "BANCO INTER"],
    ]);
  });
});

describe("monthPurchases", () => {
  const purchases = [
    tx(null, 100, { date: day("2026-11-30"), status: "PENDING" }),
    tx(null, 50, { date: day("2026-12-01") }),
    tx("b3", 20, { date: day("2026-11-02"), categoryId: "11010000" }),
    tx("b3", -5, { date: day("2026-11-03"), categoryId: "11010000" }),
    tx("b3", -400, { date: day("2026-11-04"), kind: "PAYMENT" }),
  ];

  it("só o mês, estorno abate, pagamento nunca; count só das compras", () => {
    expect(
      monthPurchases({ month: "2026-11", transactions: purchases, rules: [], categories: CATS }),
    ).toEqual({
      lines: [
        { category: "mercado", amount: 100 },
        { category: "restaurantes", amount: 15 },
      ],
      amount: 115,
      count: 2,
    });
  });
});

import { describe, expect, it } from "vitest";
import type { CardBill, CardTransaction } from "@/features/credit-cards";
import { buildCategories } from "./categories";
import { bankOutflows, billLines, closedBills, monthPurchases } from "./card-month";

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
    accountType: "CREDIT",
    operationType: null,
    selfTransfer: false,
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

describe("repasse (§13)", () => {
  // A recarga de 300 para outra pessoa, adiantada na fatura no mesmo dia (10/11/2026).
  const recharge = tx("b3", 300, { merchantKey: "BILHUNICO", categoryId: "19020000" });
  const prepaid = tx("b3", -300, { kind: "PAYMENT", categoryId: "08000000" });
  const rule = { scope: "MERCHANT" as const, key: "BILHUNICO", category: "repasse-adiantado" };
  const transactions = [...TXS, recharge, prepaid];

  it("sai das linhas e do gasto da fatura, e continua na lista marcada", () => {
    const [plain] = run({ transactions });
    const [view] = run({ transactions, rules: [rule] });
    expect(view!.spending).toBe(plain!.spending - 300);
    expect(view!.passThrough).toBe(300);
    expect(view!.other).toBe(plain!.other);
    expect(view!.lines.some((line) => line.category === "transporte")).toBe(false);
    expect(view!.items.find((item) => item.id === recharge.id)?.passThrough).toBe(true);
  });

  it("sai das compras do mês", () => {
    const base = monthPurchases({ month: "2026-11", transactions, rules: [], categories: CATS });
    const passed = monthPurchases({
      month: "2026-11",
      transactions,
      rules: [rule],
      categories: CATS,
    });
    expect(passed.amount).toBe(base.amount - 300);
    expect(passed.count).toBe(base.count - 1);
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
    ).toMatchObject({
      lines: [
        { category: "mercado", amount: 100 },
        { category: "restaurantes", amount: 15 },
      ],
      amount: 115,
      count: 2,
    });
  });
});

describe("bankOutflows (Pix e boletos da conta, spec §12)", () => {
  const bank = (amount: number, iso: string, patch: Partial<CardTransaction> = {}) =>
    tx(null, amount, {
      accountId: "bank",
      accountType: "BANK",
      operationType: "PIX",
      date: day(iso),
      description: "Pix enviado - Fulano",
      merchantKey: "PIX ENVIADO - FULANO",
      categoryId: "05070000",
      ...patch,
    });
  const cardPayment = (amount: number, iso: string) =>
    tx("b3", -amount, { kind: "PAYMENT", date: day(iso) });

  it("as saídas contam no dia, positivas, na categoria do mapa", () => {
    const items = bankOutflows({
      transactions: [
        bank(-100, "2026-11-05", { categoryId: "17020002", operationType: "BOLETO" }),
        bank(-40, "2026-11-06"),
      ],
      rules: [],
      categories: CATS,
    });
    expect(items.map((i) => [i.day.toISOString().slice(0, 10), i.amount, i.category])).toEqual([
      ["2026-11-06", 40, "outros-gastos"],
      ["2026-11-05", 100, "contas-casa"],
    ]);
  });

  it("fica de fora: pagamento da fatura, conta do titular, investimento, entrada e o cartão", () => {
    const items = bankOutflows({
      transactions: [
        bank(-498, "2026-11-10", { operationType: "BOLETO" }),
        cardPayment(498, "2026-11-11"),
        bank(-300, "2026-11-12", { selfTransfer: true }),
        bank(-200, "2026-11-12", { categoryId: "04020000" }),
        bank(-150, "2026-11-12", { categoryId: "03020000" }),
        bank(-90, "2026-11-12", { categoryId: "05100000" }),
        bank(70, "2026-11-12"),
        tx(null, 20, { date: day("2026-11-12") }),
      ],
      rules: [],
      categories: CATS,
    });
    expect(items).toEqual([]);
  });

  it("um pagamento do cartão casa com uma saída só; fora de 2 dias não casa", () => {
    const items = bankOutflows({
      transactions: [
        bank(-498, "2026-11-10", { operationType: "BOLETO" }),
        bank(-498, "2026-11-10", { operationType: "BOLETO" }),
        cardPayment(498, "2026-11-10"),
        bank(-75, "2026-11-01"),
        cardPayment(75, "2026-11-04"),
      ],
      rules: [],
      categories: CATS,
    });
    expect(items.map((i) => i.amount)).toEqual([498, 75]);
  });

  it("o boleto de pagamento da fatura sai pela descrição, antes de o cartão registrar (29/11/2026)", () => {
    const items = bankOutflows({
      transactions: [
        bank(-8663, "2026-11-29", {
          operationType: "BOLETO",
          categoryId: "05000000",
          description: "Pagamento efetuado - Pagamento Fatura - HERIVELTON GONZAGA DE PAULA",
        }),
      ],
      rules: [],
      categories: CATS,
    });
    expect(items).toEqual([]);
  });

  it("o boleto do valor exato de uma fatura, perto do vencimento, é o pagamento dela", () => {
    const amazon = bill("a1", "2026-12-01", 568.42, {
      accountId: "amazon",
      closingDate: day("2026-11-16"),
    });
    const titulo = (iso: string) =>
      bank(-568.42, iso, {
        operationType: "BOLETO",
        categoryId: "05000000",
        description: "Pagamento de Título - BANCO BRADESCARD S A",
      });
    const run = (iso: string) =>
      bankOutflows({ transactions: [titulo(iso)], bills: [amazon], rules: [], categories: CATS });
    expect(run("2026-11-30")).toEqual([]);
    expect(run("2026-10-01")).toEqual([]); // o Bradescard é sempre fatura
    // Outro recebedor, longe do fechamento e do vencimento: o mesmo valor é só um boleto qualquer.
    const other = (iso: string) =>
      bankOutflows({
        transactions: [{ ...titulo(iso), description: "Pagamento de Título - Loja" }],
        bills: [amazon],
        rules: [],
        categories: CATS,
      });
    expect(other("2026-10-01").map((i) => i.amount)).toEqual([568.42]);
  });

  it("qualquer valor pago ao Bradescard é fatura, mesmo fora do total", () => {
    const items = bankOutflows({
      transactions: [
        bank(-300, "2026-11-30", {
          operationType: "BOLETO",
          categoryId: "05000000",
          description: "Pagamento de Título - BANCO BRADESCARD S A",
        }),
      ],
      rules: [],
      categories: CATS,
    });
    expect(items).toEqual([]);
  });

  it("monthPurchases ignora a conta corrente", () => {
    expect(
      monthPurchases({
        month: "2026-11",
        transactions: [bank(-40, "2026-11-06")],
        rules: [],
        categories: CATS,
      }),
    ).toEqual({ lines: [], items: [], amount: 0, count: 0 });
  });
});

import { describe, expect, it } from "vitest";
import type { CardTransaction } from "@/features/credit-cards";
import type { CardItemView } from "./card-month";
import { buildCategories } from "./categories";
import type { HistoryPoint } from "./insights";
import { purchaseHistory, purchaseItems, purchaseMonth } from "./purchase-months";
import type { CashEntry } from "./types";

const CATS = buildCategories([], []);
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const entry = (category: string, amount: number, iso: string): CashEntry => ({
  id: `${category}-${iso}`,
  direction: CATS.get(category)?.direction ?? "OUT",
  category,
  amount,
  date: day(iso),
  description: null,
  recurring: false,
  source: "MANUAL",
  turnoverOf: null,
});

let seq = 0;
const tx = (amount: number, iso: string): CardTransaction => {
  seq += 1;
  return {
    id: `t${seq}`,
    accountId: "card",
    accountType: "CREDIT",
    operationType: null,
    selfTransfer: false,
    billId: null,
    date: day(iso),
    amount,
    description: "LOJA",
    merchantKey: "LOJA",
    // A categoria 10000000 da Pluggy cai em Mercado (card-categories.test.ts).
    categoryId: "10000000",
    status: "POSTED",
    kind: amount > 0 ? "CHARGE" : "REFUND",
    installment: null,
  };
};

const pix = (category: string, amount: number, iso: string): CardItemView => ({
  id: `pix-${iso}-${amount}`,
  day: day(iso),
  description: "Pix enviado",
  amount,
  category,
  installment: null,
  kind: "CHARGE",
  merchantKey: "PIX",
  passThrough: false,
});

const point = (month: string, totals: HistoryPoint["totals"]): HistoryPoint => ({
  month,
  closed: true,
  inflows: 0,
  consumption: 9999,
  fixed: 0,
  invested: 0,
  passive: 0,
  capacity: 0,
  savingsRate: null,
  totals,
});

const sources = {
  entries: [
    entry("mercado", 300, "2026-11-02"),
    entry("reinvestimento", 5000, "2026-11-05"),
    entry("mercado", 100, "2026-10-02"),
  ],
  transactions: [tx(200, "2026-11-10"), tx(-50, "2026-11-12"), tx(80, "2026-10-20")],
  bank: [pix("saude", 120, "2026-11-15"), pix("saude", 40, "2026-10-15")],
  rules: [],
  categories: CATS,
};

describe("purchaseMonth", () => {
  it("soma o consumo do mês pela data da compra, sem investimento, com o estorno abatendo", () => {
    const month = purchaseMonth({ ...sources, month: "2026-11" });
    const total = month.totals.reduce((sum, item) => sum + item.amount, 0);
    expect(total).toBe(570);
    expect(month.consumption).toBe(570);
    expect(month.totals.find((item) => item.key === "reinvestimento")).toBeUndefined();
    expect(month.totals.find((item) => item.key === "mercado")?.amount).toBe(450);
    expect(month.totals.find((item) => item.key === "saude")?.amount).toBe(120);
  });
});

describe("purchaseHistory", () => {
  it("troca só as categorias de consumo e o consumo; o resto do replay fica", () => {
    const history = purchaseHistory({
      ...sources,
      month: "2026-11",
      history: [
        point("2026-10", [
          { key: "mercado", amount: 999 },
          { key: "salario-pj", amount: 7000 },
        ]),
        point("2026-11", [{ key: "proventos-b3", amount: 50 }]),
      ],
    });
    expect(history[0]!.consumption).toBe(220);
    expect(history[0]!.totals.find((item) => item.key === "mercado")?.amount).toBe(180);
    expect(history[0]!.totals).toContainEqual({ key: "salario-pj", amount: 7000 });
    expect(history[1]!.totals).toContainEqual({ key: "proventos-b3", amount: 50 });
  });

  it("antes do controle, um mês com compras entra só com elas; sem compras, fica de fora", () => {
    const history = purchaseHistory({
      ...sources,
      month: "2026-11",
      history: [point("2026-11", [])],
    });
    expect(history.map((item) => item.month)).toEqual(["2026-10", "2026-11"]);
    expect(history[0]!.consumption).toBe(220);
    expect(history[0]!.inflows).toBe(0);
  });
});

describe("purchaseItems", () => {
  it("a lista de cada categoria fecha com o total dela, e o repasse fica de fora", () => {
    const month = purchaseMonth({ ...sources, month: "2026-11" });
    const items = purchaseItems({
      entries: sources.entries.filter((item) => item.date.getUTCMonth() === 10),
      purchases: [...month.items, { ...month.items[0]!, id: "repasse", passThrough: true }],
      bank: sources.bank.filter((item) => item.day.getUTCMonth() === 10),
    });
    for (const total of month.totals) {
      const sum = items
        .filter((item) => item.category === total.key)
        .reduce((acc, item) => acc + item.amount, 0);
      expect(sum).toBe(total.amount);
    }
    expect(items.some((item) => item.id === "CARTAO:repasse")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import type { CardBillView, CardItemView } from "./card-month";
import { buildCategories } from "./categories";
import { itemsOfCategory, monthSpendItems, topVillains } from "./spend-items";
import type { CashEntry } from "./types";

const categories = buildCategories([], []);
const day = (d: number) => new Date(Date.UTC(2026, 10, d));

const entry = (patch: Partial<CashEntry>): CashEntry => ({
  id: "e1",
  direction: "OUT",
  category: "mercado",
  amount: 100,
  date: day(3),
  description: null,
  recurring: false,
  source: "MANUAL",
  turnoverOf: null,
  ...patch,
});

const item = (patch: Partial<CardItemView>): CardItemView => ({
  id: "t1",
  day: day(5),
  description: "IFOOD *PEDIDO",
  amount: 50,
  category: "restaurantes",
  installment: null,
  kind: "CHARGE",
  merchantKey: "IFOOD",
  passThrough: false,
  ...patch,
});

const bill = (items: CardItemView[], other = 0): CardBillView => ({
  id: "b1",
  card: "Inter Black",
  institution: null,
  closedOn: day(23),
  dueDate: day(30),
  spending: items.reduce((sum, i) => sum + i.amount, 0) + other,
  totalAmount: 0,
  paidBefore: 0,
  other,
  passThrough: 0,
  reconciled: true,
  lines: [],
  items,
});

describe("monthSpendItems", () => {
  it("junta as saídas à mão, as compras e o resto da fatura, e os Pix da conta", () => {
    const items = monthSpendItems({
      entries: [
        entry({ id: "a", description: "Feira" }),
        entry({ id: "b", direction: "IN", category: "salario-pj" }),
      ],
      bills: [bill([item({ id: "c" })], 36.5)],
      bank: [
        item({ id: "d", description: "PIX ESCOLA", category: "educacao", merchantKey: "ESCOLA" }),
      ],
    });
    expect(items.map((i) => [i.source, i.category, i.amount, i.origin])).toEqual([
      ["LANCAMENTO", "mercado", 100, null],
      ["CARTAO", "restaurantes", 50, "Inter Black"],
      ["FATURA", "outros-gastos", 36.5, "Inter Black"],
      ["CONTA", "educacao", 50, "Pix e boletos"],
    ]);
  });

  it("a lista de uma categoria fecha com o total dela, estornos incluídos", () => {
    const items = monthSpendItems({
      entries: [entry({ category: "restaurantes", amount: 30 })],
      bills: [
        bill([item({ id: "x", amount: 80 }), item({ id: "y", amount: -20, kind: "REFUND" })]),
      ],
      bank: [],
    });
    const list = itemsOfCategory(items, "restaurantes");
    expect(list.map((i) => i.amount)).toEqual([80, 30, -20]);
    expect(list.reduce((sum, i) => sum + i.amount, 0)).toBe(90);
  });
});

it("o repasse não é gasto: fica fora da lista", () => {
  const items = monthSpendItems({
    entries: [],
    bills: [bill([item({ id: "p", amount: 300, passThrough: true }), item({ id: "q" })])],
    bank: [],
  });
  expect(items.map((i) => i.id)).toEqual(["CARTAO:q"]);
});

describe("topVillains", () => {
  it("junta pelo estabelecimento: muitos pedidos pequenos vencem uma compra maior", () => {
    const items = monthSpendItems({
      entries: [entry({ id: "m", category: "compras", amount: 120, description: "Tênis" })],
      bills: [
        bill([
          item({ id: "1", amount: 50 }),
          item({ id: "2", amount: 45 }),
          item({ id: "3", amount: 40 }),
        ]),
      ],
      bank: [],
    });
    const villains = topVillains({ items, categories, consumption: 255 });
    expect(villains.map((v) => [v.label, v.total, v.count])).toEqual([
      ["iFood", 135, 3],
      ["Tênis", 120, 1],
    ]);
    expect(villains[0]!.share).toBeCloseTo(135 / 255);
  });

  it("investimento e reserva não são vilões; sem descrição, o nome da categoria", () => {
    const items = monthSpendItems({
      entries: [
        entry({ id: "r", category: "reinvestimento", amount: 9_000 }),
        entry({ id: "g", category: "guardar-reserva", amount: 1_000 }),
        entry({ id: "s", category: "mercado", amount: 400 }),
      ],
      bills: [],
      bank: [],
    });
    expect(topVillains({ items, categories, consumption: 400 }).map((v) => v.label)).toEqual([
      "Mercado",
    ]);
  });

  it("um lugar só com estorno não entra, e o limite corta a lista", () => {
    const refundOnly = item({ id: "z", merchantKey: "LOJA", amount: -10, kind: "REFUND" });
    const others = Array.from({ length: 7 }, (_, index) =>
      item({
        id: `o${index}`,
        merchantKey: `LOJA ${"ABCDEFG"[index]}`,
        description: `LOJA ${"ABCDEFG"[index]}`,
        amount: 10 + index,
      }),
    );
    const items = monthSpendItems({
      entries: [],
      bills: [bill([refundOnly, ...others])],
      bank: [],
    });
    const villains = topVillains({ items, categories, consumption: 0 });
    expect(villains).toHaveLength(5);
    expect(villains[0]).toMatchObject({ label: "Loja G", share: null });
    expect(villains.some((v) => v.label === "iFood")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import type { CardBillView, CardItemView, OpenBillView } from "./card-month";
import { ceilingSpending } from "./ceiling-spending";
import { buildCategories } from "./categories";
import type { CashEntry } from "./types";

const CATS = buildCategories([], []);
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const entry = (category: string, amount: number): CashEntry => ({
  id: "e",
  direction: "OUT",
  category,
  amount,
  date: day("2026-12-10"),
  description: null,
  recurring: false,
  source: "MANUAL",
  turnoverOf: null,
});

let seq = 0;
const item = (
  category: string,
  amount: number,
  patch: Partial<CardItemView> = {},
): CardItemView => {
  seq += 1;
  return {
    id: `i${seq}`,
    day: day("2026-12-05"),
    description: "LOJA",
    amount,
    category,
    installment: null,
    kind: amount < 0 ? "REFUND" : "CHARGE",
    merchantKey: "LOJA",
    passThrough: false,
    ...patch,
  };
};

const sum = (items: readonly { category: string; amount: number }[]) => {
  const lines = new Map<string, number>();
  for (const i of items) lines.set(i.category, (lines.get(i.category) ?? 0) + i.amount);
  return [...lines].map(([category, amount]) => ({ category, amount }));
};

const closed = (items: CardItemView[], other = 0): CardBillView => {
  const kept = items.filter((i) => !i.passThrough);
  return {
    id: "b",
    card: "BLACK",
    institution: null,
    closedOn: day("2026-12-23"),
    dueDate: day("2027-01-01"),
    spending: kept.reduce((s, i) => s + i.amount, 0) + other,
    totalAmount: 0,
    paidBefore: 0,
    other,
    passThrough: 0,
    reconciled: true,
    split: { newSpend: 0, installments: 0 },
    lines: sum(kept),
    items,
  };
};

const open = (
  items: CardItemView[],
  pending: OpenBillView["pending"] = [],
  month = "2026-12",
): OpenBillView => ({
  card: "BLACK",
  institution: null,
  month,
  lastClosedOn: day("2026-11-23"),
  items,
  pending,
  lines: sum([...items, ...pending]),
  spending: 0,
  split: { newSpend: 0, installments: 0 },
});

const base = {
  month: "2026-12",
  entries: [] as CashEntry[],
  bank: [] as { category: string; amount: number }[],
  bills: [] as CardBillView[],
  openBills: [] as OpenBillView[],
  categories: CATS,
};

const pend = (category: string, amount: number, number = 3, total = 3) => ({
  description: "COLCHAO",
  category,
  amount,
  number,
  total,
});

describe("ceilingSpending", () => {
  it("soma lançamentos, conta, fatura fechada e fatura aberta, com as parcelas à parte", () => {
    expect(
      ceilingSpending({
        ...base,
        entries: [entry("moradia", 3_000)],
        bank: [{ category: "outros-gastos", amount: 60 }],
        bills: [
          closed([item("mercado", 300), item("educacao", 200, { installment: "2/10" })], 36.5),
        ],
        openBills: [open([item("mercado", 100)], [pend("compras", 50)])],
      }),
    ).toMatchObject({
      consumption: 3_746.5,
      fixed: 3_200,
      installments: 250,
      pending: 50,
      newSpend: 3_496.5,
    });
  });

  it("a fatura aberta de outro mês fica fora do consumo", () => {
    const result = ceilingSpending({
      ...base,
      openBills: [open([item("mercado", 100)], [], "2027-01")],
    });
    expect(result.consumption).toBe(0);
  });

  it("o comprometido: parcelas, compras de antes do dia 1º e as parcelas por vir, cada uma uma vez", () => {
    const result = ceilingSpending({
      ...base,
      openBills: [
        open(
          [
            item("mercado", 300, { day: day("2026-11-26") }),
            item("mercado", 40, { day: day("2026-12-02") }),
            item("compras", 50, { day: day("2026-11-28"), installment: "2/3" }),
            item("educacao", 200, { day: day("2026-09-15"), installment: "2/10" }),
          ],
          [pend("compras", 30)],
        ),
      ],
    });
    expect(result.committed).toBe(380);
  });

  it("o repasse não entra nas parcelas nem no comprometido", () => {
    const result = ceilingSpending({
      ...base,
      bills: [
        closed([
          item("compras", 90, { day: day("2026-11-20"), installment: "2/3", passThrough: true }),
          item("mercado", 10),
        ]),
      ],
    });
    expect(result).toMatchObject({ consumption: 10, installments: 0, committed: 0 });
  });

  it("o estorno de parcela não conta nas parcelas", () => {
    const result = ceilingSpending({
      ...base,
      bills: [
        closed([
          item("compras", 100, { installment: "2/3" }),
          item("compras", -50, { installment: "2/3" }),
        ]),
      ],
    });
    expect(result.installments).toBe(100);
    expect(result.consumption).toBe(50);
  });

  it("sem cartão, só os lançamentos", () => {
    expect(ceilingSpending({ ...base, entries: [entry("moradia", 3_000)] })).toEqual({
      consumption: 3_000,
      fixed: 3_000,
      newSpend: 3_000,
      installments: 0,
      pending: 0,
      committed: 0,
      earlier: 0,
      earlierItems: [],
      deferred: null,
    });
  });

  it("as compras de antes do mês na fatura dele vão para `earlier`, sem as parcelas", () => {
    const result = ceilingSpending({
      ...base,
      openBills: [
        open(
          [
            item("mercado", 300, { day: day("2026-11-26") }),
            item("restaurantes", 100, { day: day("2026-11-28") }),
            item("mercado", 40, { day: day("2026-12-02") }),
            item("compras", 50, { day: day("2026-11-28"), installment: "2/3" }),
          ],
          [pend("compras", 30)],
        ),
      ],
    });
    expect(result.earlier).toBe(400);
    expect(result.earlierItems.map((i) => i.amount)).toEqual([300, 100]);
    expect(result.installments).toBe(80);
    expect(result.newSpend).toBe(440);
  });

  it("`earlier` desconta o estorno e nunca passa do gasto novo", () => {
    const result = ceilingSpending({
      ...base,
      openBills: [
        open([
          item("mercado", 100, { day: day("2026-11-26") }),
          item("mercado", -30, { day: day("2026-11-27") }),
        ]),
      ],
    });
    expect(result.earlier).toBe(70);
    expect(result.earlier).toBeLessThanOrEqual(result.newSpend);
    // A lista traz o estorno também: ela soma o mesmo valor de `earlier`.
    expect(result.earlierItems.map((i) => i.amount)).toEqual([100, -30]);
    expect(result.earlierItems.reduce((sum, i) => sum + i.amount, 0)).toBe(result.earlier);
  });

  it("as compras de um cartão já fechado no mês ficam assumidas para o mês seguinte", () => {
    const result = ceilingSpending({
      ...base,
      openBills: [
        open(
          [item("mercado", 100), item("compras", -20), item("mercado", 55, { passThrough: true })],
          [pend("compras", 30)],
          "2027-01",
        ),
        open([item("mercado", 10)], [], "2027-01"),
        open([item("mercado", 5)]),
      ],
    });
    expect(result.deferred).toEqual({ month: "2027-01", amount: 90 });
    expect(result.consumption).toBe(5);
  });

  it("sem compras no cartão fechado, não há valor assumido", () => {
    expect(
      ceilingSpending({ ...base, openBills: [open([], [pend("compras", 30)], "2027-01")] })
        .deferred,
    ).toBeNull();
  });
});

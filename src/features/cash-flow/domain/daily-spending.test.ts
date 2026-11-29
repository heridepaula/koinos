import { describe, expect, it } from "vitest";
import type { CardItemView } from "./card-month";
import { buildCategories } from "./categories";
import { dailySpending } from "./daily-spending";
import type { CashEntry } from "./types";

const CATS = buildCategories([], []);
const at = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const entry = (category: string, amount: number, iso: string): CashEntry => ({
  id: `${category}-${iso}`,
  direction: CATS.get(category)?.direction ?? "OUT",
  category,
  amount,
  date: at(iso),
  description: null,
  recurring: false,
  source: "MANUAL",
  turnoverOf: null,
});

const card = (category: string, amount: number, iso: string): CardItemView => ({
  id: `c-${category}-${iso}-${amount}`,
  day: at(iso),
  description: category.toUpperCase(),
  amount,
  category,
  installment: null,
  kind: amount < 0 ? "REFUND" : "CHARGE",
  merchantKey: category,
  passThrough: false,
});

describe("dailySpending", () => {
  it("soma o consumo de cada dia até o dia pedido e marca o mais caro", () => {
    const result = dailySpending({
      month: "2026-11",
      untilDay: 5,
      entries: [entry("mercado", 300, "2026-11-02")],
      card: [card("restaurantes", 120, "2026-11-02"), card("compras", 500, "2026-11-04")],
      bank: [card("saude", 80, "2026-11-05")],
      categories: CATS,
    });
    expect(result.days.map((day) => day.amount)).toEqual([0, 420, 0, 500, 80]);
    expect(result.peak).toBe(4);
    expect(result.days[1]!.items.map((item) => [item.origin, item.amount])).toEqual([
      ["LANCAMENTO", 300],
      ["CARTAO", 120],
    ]);
  });

  it("a soma dos dias fecha com o consumo do mês, com estorno e sem investimento", () => {
    const result = dailySpending({
      month: "2026-11",
      entries: [entry("mercado", 200, "2026-11-10"), entry("reinvestimento", 5000, "2026-11-10")],
      card: [card("compras", 300, "2026-11-03"), card("compras", -100, "2026-11-20")],
      bank: [],
      categories: CATS,
    });
    expect(result.days).toHaveLength(30);
    expect(result.days.reduce((sum, day) => sum + day.amount, 0)).toBe(400);
    expect(result.days[19]!.amount).toBe(-100);
    expect(result.days[9]!.items.map((item) => item.category)).toEqual(["mercado"]);
  });

  it("sem gasto não há dia mais caro", () => {
    const result = dailySpending({
      month: "2026-02",
      entries: [],
      card: [],
      bank: [],
      categories: CATS,
    });
    expect(result.days).toHaveLength(28);
    expect(result.peak).toBeNull();
  });
});

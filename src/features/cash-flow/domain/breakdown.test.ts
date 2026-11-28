import { describe, expect, it } from "vitest";
import { parseTradeDate } from "@/shared/lib/time";
import { breakdownSide, ledgerCheckSpot } from "./breakdown";
import { cashFlowMonths } from "./cash-month";
import { buildCategories } from "./categories";
import type { CashEntry } from "./types";

const CATS = buildCategories([], []);

const entry = (category: string, amount: number): CashEntry => ({
  id: `${category}-${amount}`,
  direction: CATS.get(category)!.direction,
  category,
  amount,
  date: parseTradeDate("2026-11-10"),
  description: null,
  recurring: false,
  source: "MANUAL",
  turnoverOf: null,
});

describe("breakdownSide", () => {
  it("entradas por grupo, na ordem da tela, com subtotal e a parte de cada linha", () => {
    const { total, groups } = breakdownSide(
      [
        { key: "salario-pj", amount: 9_000 },
        { key: "moradia", amount: 3_000 },
        { key: "proventos-b3", amount: 1_000 },
      ],
      CATS,
      "IN",
    );
    expect(total).toBe(10_000);
    expect(groups.map((group) => [group.group, group.label, group.total])).toEqual([
      ["trabalho", "Trabalho", 9_000],
      ["passiva", "Renda passiva", 1_000],
    ]);
    expect(groups[0]?.rows.map((row) => [row.category.key, row.amount, row.share])).toEqual([
      ["salario-pj", 9_000, 0.9],
    ]);
    expect(groups[1]?.rows[0]?.category.name).toBe("Proventos B3");
  });

  it("saídas: grupo sem valor não aparece", () => {
    const { groups } = breakdownSide(
      [
        { key: "moradia", amount: 3_000 },
        { key: "lazer", amount: 1_000 },
        { key: "salario-pj", amount: 9_000 },
      ],
      CATS,
      "OUT",
    );
    expect(groups.map((group) => group.group)).toEqual(["essencial", "estilo"]);
    expect(groups[1]?.rows[0]?.share).toBe(0.25);
  });

  it("o resgate da reserva não dilui as partes das entradas", () => {
    const { groups } = breakdownSide(
      [
        { key: "salario-pj", amount: 9_000 },
        { key: "resgate-reserva", amount: 1_000 },
        { key: "proventos-b3", amount: 1_000 },
      ],
      CATS,
      "IN",
    );
    expect(groups[0]?.rows[0]?.share).toBe(0.9);
  });

  it("o total do lado é o do card do saldo: a reserva aparece fora dele e sem parte", () => {
    const [month] = cashFlowMonths({
      startMonth: "2026-11",
      untilMonth: "2026-11",
      currentMonth: "2026-11",
      entries: [
        entry("salario-pj", 9_000),
        entry("resgate-reserva", 1_000),
        entry("moradia", 3_000),
        entry("reinvestimento", 5_000),
        entry("guardar-reserva", 2_000),
      ],
      dividends: [{ paidAt: parseTradeDate("2026-11-14"), amount: 1_000 }],
      categories: CATS,
      reserveStart: 0,
      autoCoverDeficit: true,
    });
    const inflows = breakdownSide(month!.totals, CATS, "IN");
    const outflows = breakdownSide(month!.totals, CATS, "OUT");
    expect([inflows.total, outflows.total]).toEqual([month!.inflows, month!.outflows]);
    expect([inflows.total, outflows.total]).toEqual([10_000, 8_000]);
    const reserve = outflows.groups.find((group) => group.group === "reserva");
    expect(reserve).toMatchObject({ counted: false, total: 2_000 });
    expect(reserve?.rows.map((row) => row.share)).toEqual([null]);
    expect(outflows.groups.filter((group) => group.counted).map((group) => group.total)).toEqual([
      3_000, 5_000,
    ]);
  });
});

describe("ledgerCheckSpot", () => {
  it("sob o Reinvestimento lançado; sem ele, uma nota quando a carteira registrou algo", () => {
    expect(ledgerCheckSpot({ purchases: 5_000, sales: 0, reinvested: 5_000 })).toBe("row");
    expect(ledgerCheckSpot({ purchases: 0, sales: 0, reinvested: 100 })).toBe("row");
    expect(ledgerCheckSpot({ purchases: 5_000, sales: 0, reinvested: 0 })).toBe("note");
    expect(ledgerCheckSpot({ purchases: 0, sales: 800, reinvested: 0 })).toBe("note");
    expect(ledgerCheckSpot({ purchases: 0, sales: 0, reinvested: 0 })).toBeNull();
  });
});

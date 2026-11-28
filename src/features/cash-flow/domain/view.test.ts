import { describe, expect, it } from "vitest";
import type { LedgerEntry } from "@/features/transactions";
import type { CashEntry, CashFlowSettings, DividendCredit } from "./types";
import { buildCashFlowView } from "./view";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

let sequence = 0;
const entry = (
  category: string,
  amount: number,
  iso: string,
  direction: "IN" | "OUT" = "OUT",
): CashEntry => {
  sequence += 1;
  return {
    id: `e${sequence}`,
    direction,
    category,
    amount,
    date: day(iso),
    description: null,
    recurring: false,
    source: "MANUAL",
    turnoverOf: null,
  };
};

const SETTINGS: CashFlowSettings = {
  startMonth: "2026-09",
  monthlyBudget: 6_000,
  reserveStart: 5_000,
  autoCoverDeficit: true,
  hiddenCategories: [],
  reviewedThrough: null,
};

const ENTRIES: CashEntry[] = [
  entry("moradia", 3_000, "2026-11-01"),
  entry("lazer", 500, "2026-10-20"),
  entry("salario-pj", 10_000, "2026-10-05", "IN"),
  entry("moradia", 3_000, "2026-09-10"),
  entry("salario-pj", 10_000, "2026-09-05", "IN"),
];

/** 27/11/2026, 12h em São Paulo. */
const NOW = new Date("2026-11-27T15:00:00.000Z");

const view = (patch: Partial<Parameters<typeof buildCashFlowView>[0]> = {}) =>
  buildCashFlowView({
    now: NOW,
    requestedMonth: null,
    settings: SETTINGS,
    entries: ENTRIES,
    customCategories: [],
    dividends: [],
    ledger: [],
    forecastAsOf: null,
    monthlyYield: null,
    ...patch,
  });

describe("buildCashFlowView", () => {
  it("o mês pedido fica entre o início e o atual", () => {
    expect(view({ requestedMonth: "2026-08" }).month).toBe("2026-11");
    expect(view({ requestedMonth: "2026-10" })).toMatchObject({
      month: "2026-10",
      isCurrent: false,
    });
  });

  it("às 23h30 do último dia ainda é o mês de São Paulo", () => {
    const late = view({ now: new Date("2026-12-01T02:30:00.000Z") });
    expect(late.currentMonth).toBe("2026-11");
    expect(late.pacing?.daysLeft).toBe(1);
  });

  it("os meses do seletor", () => {
    expect(view().months).toEqual(["2026-11", "2026-10", "2026-09"]);
  });

  it("a sobra passa para o mês visto", () => {
    expect(view().cashMonth).toMatchObject({ month: "2026-11", carryIn: 16_500 });
  });

  it("virada, sugestões e ritmo só no mês atual", () => {
    const october = view({ requestedMonth: "2026-10" });
    expect(october.turnover).toBeNull();
    expect(october.suggestions).toEqual([]);
    expect(october.pacing).toBeNull();
    expect(october.budgetUse).toBeCloseTo(500 / 6_000, 10);
    expect(view().turnover).toMatchObject({ month: "2026-10", kind: "SURPLUS", carryOut: 16_500 });
  });

  it("custo de oportunidade só com sobra acumulada", () => {
    const dy = { rate: 0.01, source: "dy" } as const;
    const september = view({ requestedMonth: "2026-09", monthlyYield: dy });
    expect(september).toMatchObject({ opportunity: null, needsYield: false });
    const small = {
      settings: { ...SETTINGS, startMonth: "2026-10" },
      entries: [entry("salario-pj", 1_000, "2026-10-05", "IN")],
    };
    expect(view({ ...small, monthlyYield: dy }).opportunity).toBe(10);
    expect(view({ ...small, monthlyYield: dy }).turnover?.opportunity).toBe(10);
    expect(view({ ...small, monthlyYield: null })).toMatchObject({
      opportunity: null,
      needsYield: true,
    });
  });

  it("a origem do rendimento vai para a tela, para o texto não chamar a referência de DY", () => {
    const small = {
      settings: { ...SETTINGS, startMonth: "2026-10" },
      entries: [entry("salario-pj", 1_000, "2026-10-05", "IN")],
    };
    const reference = { rate: 0.095 / 12, source: "reference" } as const;
    expect(view({ ...small, monthlyYield: reference }).yieldSource).toBe("reference");
    expect(view({ ...small, monthlyYield: null }).yieldSource).toBeNull();
  });

  it("a linha dos proventos da B3", () => {
    const dividends: DividendCredit[] = [
      { paidAt: day("2026-11-10"), amount: 40 },
      { paidAt: day("2026-11-15"), amount: 60 },
    ];
    const asOf = day("2026-11-16");
    expect(view({ dividends, forecastAsOf: asOf }).b3).toEqual({ amount: 100, count: 2, asOf });
  });

  it("categoria escondida segue no lançamento antigo", () => {
    const pets = entry("pets", 150, "2026-11-12");
    const result = view({
      settings: { ...SETTINGS, hiddenCategories: ["pets"] },
      entries: [pets, ...ENTRIES],
    });
    expect(result.entries.map((item) => item.id)).toContain(pets.id);
    expect(result.categories.find((category) => category.key === "pets")?.hidden).toBe(true);
  });

  it("só os lançamentos do mês visto", () => {
    expect(view().entries.map((item) => item.category)).toEqual(["moradia"]);
  });

  it("a conferência do reinvestimento com a carteira", () => {
    const trade = (patch: Partial<LedgerEntry>): LedgerEntry => ({
      id: "t1",
      ticker: "HGLG11",
      type: "BUY",
      quantity: 10,
      unitPrice: 100,
      fees: 1,
      date: day("2026-11-05"),
      createdAt: day("2026-11-05"),
      ...patch,
    });
    const result = view({
      ledger: [trade({}), trade({ id: "t2", type: "SELL", quantity: 5, unitPrice: 50, fees: 0 })],
      entries: [entry("reinvestimento", 1_000, "2026-11-05"), ...ENTRIES],
    });
    expect(result.ledgerCheck).toEqual({ purchases: 1_001, sales: 250, reinvested: 1_000 });
  });

  it("o mês do lançamento mais antigo", () => {
    expect(view().earliestEntryMonth).toBe("2026-09");
    expect(view({ entries: [] }).earliestEntryMonth).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { buildCategories } from "./categories";
import {
  averageMonthlyDividends,
  buildForecastMonth,
  forecastMonths,
  recurringSeries,
} from "./forecast";
import type { InstallmentOutlook } from "./installments";
import type { CashEntry } from "./types";

const CATS = buildCategories([], []);
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

let seq = 0;
const entry = (patch: Partial<CashEntry>): CashEntry => {
  seq += 1;
  return {
    id: `e${seq}`,
    direction: "OUT",
    category: "moradia",
    amount: 100,
    date: day("2026-11-10"),
    description: null,
    recurring: true,
    source: "MANUAL",
    turnoverOf: null,
    ...patch,
  };
};

const outlook: InstallmentOutlook = {
  months: [
    {
      month: "2026-12",
      amount: 3_221.85,
      items: [
        {
          id: "t1",
          card: "BLACK",
          description: "SHEIN",
          category: "compras",
          amount: 3_221.85,
          number: 2,
          total: 3,
          lastMonth: "2027-01",
        },
      ],
    },
    { month: "2027-02", amount: 100, items: [] },
  ],
  total: 3_321.85,
  purchases: 1,
};

describe("averageMonthlyDividends", () => {
  it("a média dos 12 meses fechados antes do atual, fora o mês atual e o que é mais velho", () => {
    const credits = [
      { paidAt: day("2025-10-15"), amount: 9_999 },
      { paidAt: day("2025-12-15"), amount: 6_000 },
      { paidAt: day("2026-10-15"), amount: 6_000 },
      { paidAt: day("2026-11-15"), amount: 9_999 },
    ];
    expect(averageMonthlyDividends(credits, "2026-11")).toBe(1_000);
  });
});

describe("recurringSeries", () => {
  it("os fixos do mês atual e do anterior, uma vez cada, com o valor mais recente", () => {
    const series = recurringSeries(
      [
        entry({ amount: 3_000, date: day("2026-10-01") }),
        entry({ amount: 3_200, date: day("2026-11-01") }),
        entry({ direction: "IN", category: "salario-pj", amount: 12_000, date: day("2026-11-05") }),
        entry({ category: "mercado", recurring: false }),
        entry({ category: "educacao", date: day("2026-09-10") }),
      ],
      "2026-11",
    );
    expect(series.map((item) => [item.category, item.amount])).toEqual([
      ["moradia", 3_200],
      ["salario-pj", 12_000],
    ]);
  });
});

describe("forecastMonths", () => {
  it("do mês seguinte até a última parcela, sem buraco", () => {
    expect(forecastMonths("2026-11", outlook)).toEqual(["2026-12", "2027-01", "2027-02"]);
  });

  it("sem parcelas, pelo menos o mês seguinte", () => {
    expect(forecastMonths("2026-11", null)).toEqual(["2026-12"]);
  });
});

describe("buildForecastMonth", () => {
  const base = {
    month: "2026-12",
    currentMonth: "2026-11",
    outlook,
    dividends: [{ paidAt: day("2026-10-15"), amount: 79_200 }],
    categories: CATS,
  };

  it("entradas previstas − parcelas − saídas fixas, e o livre por dia", () => {
    const forecast = buildForecastMonth({
      ...base,
      entries: [
        entry({ direction: "IN", category: "salario-pj", amount: 10_000, date: day("2026-11-05") }),
        entry({ amount: 3_000, date: day("2026-11-31".replace("31", "30")) }),
        entry({ category: "guardar-reserva", amount: 500 }),
      ],
      announced: [],
    });
    expect(forecast).toMatchObject({
      daysInMonth: 31,
      dividends: { average: 6_600, announced: 0, amount: 6_600 },
      inflows: 16_600,
      installmentsTotal: 3_221.85,
      recurringOutTotal: 3_000,
      committed: 6_221.85,
      free: 10_378.15,
      dailyFree: 334.77,
    });
    expect(forecast.share).toBeCloseTo(6_221.85 / 16_600);
    expect(forecast.recurringOut.map((item) => [item.category, item.day])).toEqual([
      ["moradia", 30],
    ]);
  });

  it("o anunciado pela B3 vale quando passa da média, sem somar os dois", () => {
    const forecast = buildForecastMonth({
      ...base,
      entries: [],
      announced: [
        { payDate: day("2026-12-15"), amount: 7_000 },
        { payDate: day("2027-01-15"), amount: 9_000 },
        { payDate: null, amount: 9_000 },
      ],
    });
    expect(forecast.dividends).toEqual({ average: 6_600, announced: 7_000, amount: 7_000 });
  });

  it("sem entrada prevista, sem parte comprometida e sem livre por dia", () => {
    const forecast = buildForecastMonth({
      ...base,
      dividends: [],
      entries: [],
      announced: [],
    });
    expect(forecast).toMatchObject({ inflows: 0, share: null, dailyFree: 0, free: -3_221.85 });
  });
});

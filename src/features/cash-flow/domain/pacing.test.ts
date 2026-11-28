import { describe, expect, it } from "vitest";
import { budgetUse, dailyPacing } from "./pacing";

const pace = (patch: Partial<Parameters<typeof dailyPacing>[0]>) =>
  dailyPacing({
    budget: 3_000,
    carryIn: 0,
    consumption: 0,
    fixedConsumption: 0,
    day: 1,
    daysInMonth: 30,
    ...patch,
  });

describe("dailyPacing", () => {
  it("no início do mês, o teto dividido pelos dias", () => {
    expect(pace({})).toMatchObject({ dailyTarget: 100, remaining: 3_000, status: "HEALTHY" });
  });

  it("a sobra acumulada soma ao teto", () => {
    expect(pace({ carryIn: 500, consumption: 500, day: 16 })).toMatchObject({
      available: 3_500,
      remaining: 3_000,
      daysLeft: 15,
      dailyTarget: 200,
      status: "HEALTHY",
    });
  });

  it("gasto acima do disponível é estourado, sem meta diária", () => {
    expect(pace({ budget: 2_000, consumption: 2_500, day: 10 })).toMatchObject({
      remaining: -500,
      dailyTarget: 0,
      status: "EXCEEDED",
    });
  });

  it("sem teto, sem ritmo", () => {
    expect(pace({ budget: null })).toBeNull();
    expect(pace({ budget: 0 })).toBeNull();
  });

  it("restante zero já é estourado", () => {
    expect(pace({ budget: 1_000, consumption: 1_000 })).toMatchObject({
      dailyTarget: 0,
      status: "EXCEEDED",
    });
  });

  it("um déficit que passou de mês pode zerar o disponível", () => {
    expect(pace({ budget: 1_000, carryIn: -1_500 })).toMatchObject({
      available: -500,
      percentSpent: null,
      status: "EXCEEDED",
    });
  });

  it("o aluguel no começo do mês não acusa Atenção", () => {
    const rent = { budget: 6_000, consumption: 3_000, day: 2 };
    const withFixed = pace({ ...rent, fixedConsumption: 3_000 });
    expect(withFixed?.status).toBe("HEALTHY");
    expect(withFixed?.expected).toBeCloseTo(3_200 / 6_000, 10);
    expect(pace({ ...rent, fixedConsumption: 0 })?.status).toBe("WARNING");
  });

  it("acima do ritmo linear mais 10 pontos é Atenção", () => {
    expect(pace({ consumption: 1_500, day: 10 })?.status).toBe("WARNING");
    expect(pace({ consumption: 1_200, day: 10 })?.status).toBe("HEALTHY");
  });

  it("a meta diária arredonda para baixo no centavo", () => {
    expect(pace({ budget: 100 })?.dailyTarget).toBe(3.33);
    expect(pace({ budget: 10, day: 28 })).toMatchObject({ daysLeft: 3, dailyTarget: 3.33 });
  });
});

describe("budgetUse", () => {
  it("o consumo contra o teto, nulo sem teto", () => {
    expect(budgetUse(1_000, 920)).toBe(0.92);
    expect(budgetUse(null, 5)).toBeNull();
    expect(budgetUse(0, 5)).toBeNull();
  });
});

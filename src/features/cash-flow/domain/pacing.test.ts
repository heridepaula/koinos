import { describe, expect, it } from "vitest";
import { budgetUse, dailyPacing, dividendCeiling } from "./pacing";
import { monthlyDividends } from "./test-support";

const pace = (patch: Partial<Parameters<typeof dailyPacing>[0]>) =>
  dailyPacing({
    budget: 3_000,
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

  it("o disponível é só o teto: a sobra do mês anterior não soma", () => {
    expect(pace({ consumption: 500, day: 16 })).toMatchObject({
      available: 3_000,
      remaining: 2_500,
      daysLeft: 15,
      dailyTarget: 166.66,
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

  it("o aluguel no começo do mês não acusa Atenção", () => {
    const rent = { budget: 6_000, consumption: 3_000, day: 2 };
    const withFixed = pace({ ...rent, fixedConsumption: 3_000 });
    expect(withFixed?.status).toBe("HEALTHY");
    expect(withFixed?.expected).toBeCloseTo(3_200 / 6_000, 10);
    expect(pace({ ...rent, fixedConsumption: 0 })?.status).toBe("WARNING");
  });

  it("o comprometido (parcelas e compras de antes do dia 1º) entra na curva como as fixas", () => {
    const base = { budget: 6_000, consumption: 1_200, day: 1 };
    expect(pace(base)).toMatchObject({ status: "WARNING", committed: 0 });
    const withCommitted = pace({ ...base, committed: 1_200 });
    expect(withCommitted).toMatchObject({ status: "HEALTHY", committed: 1_200 });
    expect(withCommitted?.expected).toBeCloseTo(1_360 / 6_000, 10);
  });

  it("fixas e comprometido somam na curva", () => {
    const mixed = pace({
      budget: 6_000,
      consumption: 4_200,
      fixedConsumption: 3_000,
      committed: 1_200,
      day: 1,
    });
    expect(mixed?.expected).toBeCloseTo(4_260 / 6_000, 10);
    expect(mixed?.status).toBe("HEALTHY");
  });

  it("fixas mais comprometido acima do teto ficam limitados ao teto", () => {
    expect(
      pace({
        budget: 1_000,
        consumption: 1_500,
        fixedConsumption: 800,
        committed: 700,
        day: 1,
      }),
    ).toMatchObject({ expected: 1, status: "EXCEEDED" });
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

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const YEAR = monthlyDividends("2025-11", 12, 7_812);

describe("dividendCeiling", () => {
  it("aberto: a média dos 12 meses fechados, sem o mês atual e sem o mais velho", () => {
    expect(
      dividendCeiling({
        month: "2026-11",
        closed: false,
        monthDividends: 400,
        dividends: [
          ...YEAR,
          { paidAt: day("2025-10-15"), amount: 9_999 },
          { paidAt: day("2026-11-10"), amount: 400 },
        ],
      }),
    ).toBe(7_812);
  });

  it("aberto sem histórico", () => {
    expect(
      dividendCeiling({ month: "2026-11", closed: false, monthDividends: 0, dividends: [] }),
    ).toBeNull();
  });

  it("aberto só com o provento do próprio mês", () => {
    expect(
      dividendCeiling({
        month: "2026-11",
        closed: false,
        monthDividends: 400,
        dividends: [{ paidAt: day("2026-11-10"), amount: 400 }],
      }),
    ).toBeNull();
  });

  it("aberto com histórico curto: divide por 12", () => {
    expect(
      dividendCeiling({
        month: "2026-11",
        closed: false,
        monthDividends: 0,
        dividends: [{ paidAt: day("2026-10-15"), amount: 1_200 }],
      }),
    ).toBe(100);
  });

  it("aberto, arredondado no centavo", () => {
    expect(
      dividendCeiling({
        month: "2026-11",
        closed: false,
        monthDividends: 0,
        dividends: [{ paidAt: day("2026-10-15"), amount: 1_000.01 }],
      }),
    ).toBe(83.33);
  });

  it("fechado: só o provento do mês, sem a média", () => {
    expect(
      dividendCeiling({
        month: "2026-10",
        closed: true,
        monthDividends: 1_234.56,
        dividends: YEAR,
      }),
    ).toBe(1_234.56);
  });

  it("fechado sem provento", () => {
    expect(
      dividendCeiling({ month: "2026-10", closed: true, monthDividends: 0, dividends: YEAR }),
    ).toBeNull();
  });
});

describe("budgetUse", () => {
  it("o consumo contra o teto, nulo sem teto", () => {
    expect(budgetUse(1_000, 920)).toBe(0.92);
    expect(budgetUse(null, 5)).toBeNull();
    expect(budgetUse(0, 5)).toBeNull();
  });
});

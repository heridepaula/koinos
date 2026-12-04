import { describe, expect, it } from "vitest";
import { buildCategories } from "./categories";
import {
  cashFlowHistory,
  categoryDeltas,
  categorySeries,
  CONSUMPTION_GROUPS,
  destinationSplit,
  incomeSplit,
  monthCapacity,
  monthHealth,
  monthSavingsRate,
  topLeak,
  variability,
  type HistoryPoint,
} from "./insights";
import type { Pacing } from "./pacing";
import { monthOf } from "./test-support";

const categories = buildCategories([], []);

const pacing = (status: Pacing["status"]): Pacing => ({
  available: 5_000,
  spent: 1_000,
  fixed: 0,
  committed: 0,
  remaining: 4_000,
  daysLeft: 10,
  dailyTarget: 400,
  percentSpent: 0.2,
  expected: 0.5,
  status,
});

const point = (month: string, totals: HistoryPoint["totals"], patch: Partial<HistoryPoint> = {}) =>
  ({
    month,
    closed: true,
    inflows: 0,
    consumption: 0,
    fixed: 0,
    invested: 0,
    passive: 0,
    capacity: 0,
    savingsRate: null,
    totals,
    ...patch,
  }) satisfies HistoryPoint;

describe("capacidade do mês", () => {
  it("entradas − consumo, sem contar o investimento como gasto", () => {
    // Aportar 8.000 de uma sobra antiga não deixa o mês negativo.
    const month = monthOf({
      inflows: 10_000,
      outflows: 14_000,
      invested: 8_000,
      consumption: 6_000,
    });
    expect(monthCapacity(month)).toBe(4_000);
    expect(monthSavingsRate(month)).toBe(0.4);
  });

  it("o reembolso que abateu o consumo não entra duas vezes", () => {
    const month = monthOf({ inflows: 10_300, outflows: 1_000, consumption: 700 });
    expect(monthCapacity(month)).toBe(9_300);
  });

  it("taxa nula sem entrada", () => {
    expect(monthSavingsRate(monthOf({ consumption: 100, outflows: 100 }))).toBeNull();
  });
});

describe("destinationSplit", () => {
  it("as partes somam as entradas e as frações somam 1", () => {
    const month = monthOf({
      inflows: 10_000,
      outflows: 8_000,
      invested: 3_000,
      consumption: 5_000,
      reserveOut: 1_000,
    });
    const split = destinationSplit(month);
    expect(split.segments.map((s) => [s.key, s.amount])).toEqual([
      ["consumo", 5_000],
      ["investido", 3_000],
      ["reserva", 1_000],
      ["sobra", 1_000],
    ]);
    expect(split.segments.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1);
    expect(split.shortfall).toBe(0);
  });

  it("o mês que usou mais do que entrou mostra a diferença", () => {
    const month = monthOf({ inflows: 5_000, outflows: 9_000, invested: 6_000, consumption: 3_000 });
    const split = destinationSplit(month);
    expect(split.segments.map((s) => s.key)).toEqual(["consumo", "investido"]);
    expect(split.shortfall).toBe(4_000);
  });

  it("o resgate da reserva entra como fonte e aumenta o que ficou", () => {
    const month = monthOf({ inflows: 1_000, outflows: 500, consumption: 500, reserveIn: 2_000 });
    const split = destinationSplit(month);
    expect(split.segments.map((s) => [s.key, s.amount])).toEqual([
      ["consumo", 500],
      ["sobra", 2_500],
    ]);
  });

  it("as parcelas de meses anteriores saem dos gastos do mês, sem mudar o total", () => {
    const month = monthOf({ inflows: 10_000, outflows: 8_000, consumption: 8_000 });
    const split = destinationSplit(month, 3_000);
    expect(split.segments.map((s) => [s.key, s.amount])).toEqual([
      ["consumo", 5_000],
      ["parcelas", 3_000],
      ["sobra", 2_000],
    ]);
    // Nunca passa do consumo, nem fica negativo.
    expect(destinationSplit(month, 9_999).segments[0]).toMatchObject({
      key: "parcelas",
      amount: 8_000,
    });
    expect(destinationSplit(month, -50).segments[0]).toMatchObject({
      key: "consumo",
      amount: 8_000,
    });
  });

  it("mês vazio não tem partes", () => {
    expect(destinationSplit(monthOf({})).segments).toEqual([]);
  });
});

describe("incomeSplit", () => {
  it("as entradas por grupo, com os proventos na renda passiva, somando as entradas do mês", () => {
    const month = monthOf({
      inflows: 7_899.88,
      totals: [
        { key: "proventos-b3", amount: 6_661.64 },
        { key: "reembolso-convenio", amount: 1_238.24 },
        { key: "mercado", amount: 900 },
      ],
    });
    const split = incomeSplit(month, categories);
    expect(split.segments.map((s) => [s.key, s.amount])).toEqual([
      ["passiva", 6_661.64],
      ["reembolso", 1_238.24],
    ]);
    expect(split.total).toBe(7_899.88);
  });

  it("a sobra mantida como saldo entra na frente, como Saldo do mês anterior", () => {
    const month = monthOf({
      carryIn: 3_450,
      inflows: 1_000,
      totals: [{ key: "salario-pj", amount: 1_000 }],
    });
    const split = incomeSplit(month, categories);
    expect(split.segments.map((s) => [s.key, s.amount])).toEqual([
      ["saldo", 3_450],
      ["trabalho", 1_000],
    ]);
    // Um saldo negativo (o que a reserva não cobriu) não é entrada.
    expect(incomeSplit(monthOf({ carryIn: -500 }), categories).segments).toEqual([]);
  });

  it("o resgate líquido da reserva entra como fonte; a categoria desconhecida, em eventuais", () => {
    const month = monthOf({
      inflows: 1_000,
      reserveIn: 2_000,
      reserveOut: 500,
      totals: [{ key: "salario-pj", amount: 800 }],
    });
    expect(incomeSplit(month, categories).segments.map((s) => [s.key, s.amount])).toEqual([
      ["trabalho", 800],
      ["eventual", 200],
      ["reserva", 1_500],
    ]);
  });
});

describe("monthHealth", () => {
  it("com teto, manda o ritmo", () => {
    const base = { capacity: 1_000, closed: false, budgetUse: 0.2 };
    expect(monthHealth({ ...base, pacing: pacing("EXCEEDED") }).tone).toBe("loss");
    expect(monthHealth({ ...base, pacing: pacing("WARNING") }).tone).toBe("warn");
    expect(monthHealth({ ...base, pacing: pacing("HEALTHY") })).toEqual({
      tone: "gain",
      label: "Gastos no ritmo",
    });
  });

  it("sem teto, a capacidade: negativa no mês aberto é atenção, no fechado é vermelho", () => {
    const base = { capacity: -500, pacing: null, budgetUse: null };
    expect(monthHealth({ ...base, closed: false }).tone).toBe("warn");
    expect(monthHealth({ ...base, closed: true }).tone).toBe("loss");
    expect(monthHealth({ ...base, capacity: 0, closed: true }).tone).toBe("gain");
  });

  it("mês fechado acima dos proventos, com capacidade positiva, é atenção", () => {
    expect(monthHealth({ capacity: 100, closed: true, pacing: null, budgetUse: 1.1 })).toEqual({
      tone: "warn",
      label: "Passou dos proventos",
    });
  });
});

describe("cashFlowHistory", () => {
  it("os últimos meses até o visto, do mais velho ao mais novo", () => {
    const months = ["2026-08", "2026-10", "2026-09", "2026-11"].map((month) =>
      monthOf({ month, inflows: 1_000, consumption: 250, outflows: 250 }),
    );
    const history = cashFlowHistory(months, "2026-10", 2);
    expect(history.map((p) => p.month)).toEqual(["2026-09", "2026-10"]);
    expect(history[0]).toMatchObject({ capacity: 750, savingsRate: 0.75 });
  });
});

describe("categoryDeltas", () => {
  it("só o consumo, do maior para o menor, com a variação", () => {
    const rows = categoryDeltas({
      current: [
        { key: "reinvestimento", amount: 5_000 },
        { key: "mercado", amount: 800 },
        { key: "restaurantes", amount: 1_200 },
        { key: "salario-pj", amount: 9_000 },
      ],
      previous: [{ key: "mercado", amount: 1_000 }],
      categories,
      groups: CONSUMPTION_GROUPS,
    });
    expect(rows).toEqual([
      { key: "restaurantes", amount: 1_200, previous: 0, delta: 1_200 },
      { key: "mercado", amount: 800, previous: 1_000, delta: -200 },
    ]);
  });

  it("nas entradas, com os proventos da B3 como categoria", () => {
    const rows = categoryDeltas({
      current: [
        { key: "proventos-b3", amount: 6_661.64 },
        { key: "reembolso-convenio", amount: 1_238.24 },
        { key: "mercado", amount: 800 },
      ],
      previous: [{ key: "proventos-b3", amount: 6_000 }],
      categories,
      groups: ["passiva", "reembolso"],
      direction: "IN",
    });
    expect(rows.map((row) => [row.key, row.delta])).toEqual([
      ["proventos-b3", 661.64],
      ["reembolso-convenio", 1_238.24],
    ]);
  });

  it("sem mês anterior, sem variação", () => {
    const [row] = categoryDeltas({
      current: [{ key: "mercado", amount: 800 }],
      previous: null,
      categories,
      groups: CONSUMPTION_GROUPS,
    });
    expect(row).toMatchObject({ previous: null, delta: null });
  });
});

describe("topLeak", () => {
  it("a maior alta contra a média dos 3 meses anteriores", () => {
    const history = [
      point("2026-07", [{ key: "restaurantes", amount: 9_000 }]),
      point("2026-08", [{ key: "restaurantes", amount: 400 }]),
      point("2026-09", [
        { key: "restaurantes", amount: 500 },
        { key: "mercado", amount: 1_000 },
      ]),
      point("2026-10", [
        { key: "restaurantes", amount: 600 },
        { key: "mercado", amount: 1_000 },
      ]),
      point("2026-11", [
        { key: "restaurantes", amount: 1_100 },
        { key: "mercado", amount: 1_200 },
      ]),
    ];
    // Julho fica fora da janela de 3 meses.
    expect(topLeak({ history, categories })).toEqual({
      key: "restaurantes",
      amount: 1_100,
      average: 500,
      increase: 600,
      months: 3,
    });
  });

  it("alta pequena não é ralo", () => {
    const history = [
      point("2026-10", [{ key: "mercado", amount: 1_000 }]),
      point("2026-11", [{ key: "mercado", amount: 1_090 }]),
    ];
    expect(topLeak({ history, categories })).toBeNull();
  });

  it("sem mês anterior, sem ralo", () => {
    expect(
      topLeak({ history: [point("2026-11", [{ key: "mercado", amount: 900 }])], categories }),
    ).toBeNull();
  });
});

describe("variability", () => {
  it("só meses fechados: a parte fixa e o desvio do variável", () => {
    const history = [
      point("2026-09", [], { consumption: 3_000, fixed: 1_000 }),
      point("2026-10", [], { consumption: 5_000, fixed: 1_000 }),
      point("2026-11", [], { consumption: 99_000, fixed: 0, closed: false }),
    ];
    expect(variability(history)).toEqual({
      fixedShare: 0.25,
      variableAverage: 3_000,
      variableSpread: 1_000,
      months: 2,
    });
  });

  it("com um mês fechado, sem desvio", () => {
    expect(variability([point("2026-10", [], { consumption: 100 })]).variableSpread).toBeNull();
  });
});

describe("categorySeries", () => {
  it("zero onde a categoria não apareceu", () => {
    const history = [point("2026-10", []), point("2026-11", [{ key: "mercado", amount: 10 }])];
    expect(categorySeries(history, "mercado")).toEqual([
      { month: "2026-10", amount: 0 },
      { month: "2026-11", amount: 10 },
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { addMonths } from "@/shared/lib/time";
import { buildCategories } from "./categories";
import { cashFlowMonths, spendingOf, type CashMonth, type ReplayInput } from "./cash-month";
import type { CashEntry, DividendCredit } from "./types";

const CATS = buildCategories([], []);

let sequence = 0;
function entry(
  category: string,
  amount: number,
  isoDate: string,
  patch: Partial<CashEntry> = {},
): CashEntry {
  sequence += 1;
  return {
    id: `e${sequence}`,
    direction: CATS.get(category)?.direction ?? "OUT",
    category,
    amount,
    date: new Date(`${isoDate}T00:00:00.000Z`),
    description: null,
    recurring: false,
    source: "MANUAL",
    turnoverOf: null,
    ...patch,
  };
}

const credit = (isoDate: string, amount: number): DividendCredit => ({
  paidAt: new Date(`${isoDate}T00:00:00.000Z`),
  amount,
});

function run(patch: Partial<ReplayInput> = {}): CashMonth[] {
  return cashFlowMonths({
    startMonth: "2026-09",
    untilMonth: "2026-11",
    currentMonth: "2026-11",
    entries: [],
    dividends: [],
    categories: CATS,
    reserveStart: 0,
    autoCoverDeficit: true,
    ...patch,
  });
}

const at = (months: CashMonth[], month: string): CashMonth => {
  const found = months.find((item) => item.month === month);
  if (!found) throw new Error(`sem o mês ${month}`);
  return found;
};

describe("a corrente", () => {
  it("a sobra passa de mês em mês, inclusive por um mês vazio", () => {
    const months = run({
      entries: [entry("salario-pj", 10_000, "2026-09-05"), entry("moradia", 3_000, "2026-09-10")],
    });
    expect(months.map((month) => month.month)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(at(months, "2026-09").carryOut).toBe(7_000);
    expect(at(months, "2026-10")).toMatchObject({ carryIn: 7_000, carryOut: 7_000 });
    expect(at(months, "2026-11").carryIn).toBe(7_000);
  });

  it("proventos antes do início não contam", () => {
    const september = at(
      run({ dividends: [credit("2026-08-15", 100), credit("2026-09-10", 50)] }),
      "2026-09",
    );
    expect(september).toMatchObject({ b3Dividends: 50, b3Count: 1, inflows: 50 });
  });

  it("lançamento atrasado refaz a corrente", () => {
    const entries = [entry("salario-pj", 10_000, "2026-09-05")];
    const before = at(run({ entries }), "2026-11").carryIn;
    const late = at(run({ entries: [...entries, entry("lazer", 500, "2026-10-20")] }), "2026-11");
    expect(late.carryIn).toBe(before - 500);
  });

  it("centavos exatos", () => {
    const september = at(
      run({
        entries: [
          entry("outras-entradas", 0.1, "2026-09-01"),
          entry("outras-entradas", 0.2, "2026-09-02"),
          entry("outros-gastos", 0.3, "2026-09-03"),
        ],
      }),
      "2026-09",
    );
    expect(september.inflows).toBe(0.3);
    expect(september.result).toBe(0);
  });

  it("totais por categoria, do maior para o menor, com os proventos", () => {
    const september = at(
      run({
        dividends: [credit("2026-09-15", 50)],
        entries: [entry("moradia", 3_000, "2026-09-10"), entry("salario-pj", 10_000, "2026-09-05")],
      }),
      "2026-09",
    );
    expect(september.totals).toEqual([
      { key: "salario-pj", amount: 10_000 },
      { key: "moradia", amount: 3_000 },
      { key: "proventos-b3", amount: 50 },
    ]);
  });
});

describe("a reserva", () => {
  it("cobre o déficit do mês fechado", () => {
    const september = at(
      run({ reserveStart: 5_000, entries: [entry("moradia", 3_000, "2026-09-10")] }),
      "2026-09",
    );
    expect(september).toMatchObject({
      result: -3_000,
      covered: 3_000,
      carryOut: 0,
      reserveEnd: 2_000,
    });
  });

  it("cobertura parcial: o resto passa negativo", () => {
    const months = run({ reserveStart: 1_000, entries: [entry("moradia", 3_000, "2026-09-10")] });
    expect(at(months, "2026-09")).toMatchObject({ covered: 1_000, carryOut: -2_000 });
    expect(at(months, "2026-10")).toMatchObject({ carryIn: -2_000, reserveBegin: 0 });
  });

  it("com a cobertura desligada, o déficit passa inteiro", () => {
    const september = at(
      run({
        reserveStart: 5_000,
        autoCoverDeficit: false,
        entries: [entry("moradia", 3_000, "2026-09-10")],
      }),
      "2026-09",
    );
    expect(september).toMatchObject({ covered: 0, carryOut: -3_000, reserveEnd: 5_000 });
  });

  it("mês aberto nunca é coberto", () => {
    const [september] = run({
      untilMonth: "2026-09",
      currentMonth: "2026-09",
      reserveStart: 5_000,
      entries: [entry("moradia", 3_000, "2026-09-10")],
    });
    expect(september).toMatchObject({ closed: false, covered: 0, carryOut: -3_000 });
  });

  it("guardar e resgatar mexem na reserva, não nas entradas e saídas", () => {
    const september = at(
      run({
        reserveStart: 1_000,
        entries: [
          entry("salario-pj", 10_000, "2026-09-05"),
          entry("guardar-reserva", 2_000, "2026-09-06"),
          entry("resgate-reserva", 500, "2026-09-20"),
        ],
      }),
      "2026-09",
    );
    expect(september).toMatchObject({
      inflows: 10_000,
      outflows: 0,
      reserveOut: 2_000,
      reserveIn: 500,
      result: 8_500,
      reserveEnd: 2_500,
    });
  });

  it("resgate maior que a reserva deixa a reserva negativa e não cobre nada", () => {
    const september = at(
      run({
        reserveStart: 100,
        entries: [
          entry("resgate-reserva", 300, "2026-09-02"),
          entry("moradia", 1_000, "2026-09-10"),
        ],
      }),
      "2026-09",
    );
    expect(september).toMatchObject({
      result: -700,
      covered: 0,
      carryOut: -700,
      reserveEnd: -200,
    });
    expect(Object.values(september).some((value) => Number.isNaN(value))).toBe(false);
  });
});

describe("consumo e renda", () => {
  it("o reembolso do convênio é entrada do mês e não abate a saúde", () => {
    const september = at(
      run({
        entries: [
          entry("saude", 500, "2026-09-03"),
          entry("reembolso-convenio", 350, "2026-09-20"),
          entry("mercado", 1_000, "2026-09-04"),
        ],
      }),
      "2026-09",
    );
    expect(september).toMatchObject({
      inflows: 350,
      outflows: 1_500,
      consumption: 1_500,
      essentialNet: 1_500,
    });
  });

  it("investimento e reserva não são consumo", () => {
    const september = at(
      run({
        entries: [
          entry("reinvestimento", 5_000, "2026-09-15"),
          entry("guardar-reserva", 1_000, "2026-09-15"),
          entry("lazer", 200, "2026-09-16"),
        ],
      }),
      "2026-09",
    );
    expect(september).toMatchObject({ consumption: 200, invested: 5_000 });
  });

  it("as contas fixas somam à parte", () => {
    const september = at(
      run({
        entries: [entry("moradia", 3_000, "2026-09-01"), entry("mercado", 800, "2026-09-02")],
      }),
      "2026-09",
    );
    expect(september).toMatchObject({ fixedConsumption: 3_000, consumption: 3_800 });
  });

  it("renda passiva: proventos da B3 e aluguel recebido", () => {
    const september = at(
      run({
        dividends: [credit("2026-09-15", 400)],
        entries: [entry("aluguel-recebido", 1_500, "2026-09-10")],
      }),
      "2026-09",
    );
    expect(september.passive).toBe(1_900);
  });

  it("categoria que não existe cai pelo sentido", () => {
    const september = at(
      run({
        entries: [
          entry("c-ausente", 100, "2026-09-01", { direction: "OUT" }),
          entry("c-sumida", 40, "2026-09-02", { direction: "IN" }),
        ],
      }),
      "2026-09",
    );
    expect(september).toMatchObject({ outflows: 100, consumption: 100, inflows: 40, passive: 0 });
  });
});

/** Sorteio repetível (mulberry32), como em independence/domain/plan.test.ts. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const cents = (value: number) => Math.round(value * 100);

describe("a fatura do cartão", () => {
  const bill = (iso: string, lines: { category: string; amount: number }[]) => ({
    closedOn: new Date(`${iso}T00:00:00.000Z`),
    lines,
  });

  it("entra no mês do fechamento como saída por categoria, com as fixas", () => {
    const months = run({
      entries: [entry("salario-pj", 10_000, "2026-11-05")],
      cardBills: [
        bill("2026-11-23", [
          { category: "mercado", amount: 1000 },
          { category: "educacao", amount: 289.7 },
        ]),
      ],
    });
    const nov = at(months, "2026-11");
    expect(nov.outflows).toBe(1289.7);
    expect(nov.consumption).toBe(1289.7);
    expect(nov.essentialNet).toBe(1289.7);
    expect(nov.fixedConsumption).toBe(289.7);
    expect(nov.cardBills).toBe(1289.7);
    expect(nov.cardBillsCount).toBe(1);
    expect(nov.totals).toEqual([
      { key: "salario-pj", amount: 10_000 },
      { key: "mercado", amount: 1000 },
      { key: "educacao", amount: 289.7 },
    ]);
    expect(at(months, "2026-10").cardBills).toBe(0);
  });

  it("uma linha negativa (estorno maior que as compras) abate; a sobra passa adiante", () => {
    const months = run({
      currentMonth: "2026-12",
      untilMonth: "2026-12",
      cardBills: [
        bill("2026-11-23", [
          { category: "compras", amount: -50 },
          { category: "mercado", amount: 200 },
        ]),
      ],
    });
    expect(at(months, "2026-11").outflows).toBe(150);
    expect(at(months, "2026-12").carryIn).toBe(-150);
  });

  it("uma saída da conta corrente conta no mês do dia dela", () => {
    const months = run({
      bankOutflows: [
        { date: new Date("2026-10-31T00:00:00.000Z"), category: "contas-casa", amount: 180 },
        { date: new Date("2026-11-02T00:00:00.000Z"), category: "outros-gastos", amount: 40 },
      ],
    });
    expect(at(months, "2026-10")).toMatchObject({
      outflows: 180,
      fixedConsumption: 180,
      bank: 180,
    });
    expect(at(months, "2026-11")).toMatchObject({ outflows: 40, consumption: 40, bank: 40 });
  });

  it("spendingOf soma lançamentos e linhas; o reembolso do convênio não entra no consumo", () => {
    expect(
      spendingOf({
        entries: [
          entry("mercado", 300, "2026-11-02"),
          entry("reembolso-convenio", 80, "2026-11-03"),
        ],
        lines: [
          { category: "restaurantes", amount: 120 },
          { category: "saude", amount: 100 },
          { category: "internet-celular", amount: 99.9 },
        ],
        categories: CATS,
      }),
    ).toEqual({ consumption: 619.9, essentialNet: 499.9, fixed: 99.9 });
  });
});

describe("invariantes", () => {
  it("em 500 históricos sorteados, nenhum centavo aparece ou some", () => {
    const random = seeded(20261127);
    const keys = [...CATS.keys()];
    const int = (max: number) => Math.floor(random() * max);
    for (let round = 0; round < 500; round++) {
      const startMonth = `${2025 + int(2)}-${String(1 + int(12)).padStart(2, "0")}`;
      const length = 1 + int(18);
      const untilMonth = addMonths(startMonth, length - 1);
      const currentMonth = addMonths(untilMonth, int(3));
      const day = () => String(1 + int(28)).padStart(2, "0");
      const entries = Array.from({ length: int(40) }, () =>
        entry(
          keys[int(keys.length)]!,
          (1 + int(500_000)) / 100,
          `${addMonths(startMonth, int(length))}-${day()}`,
        ),
      );
      // Às vezes um mês antes do início: precisa ficar de fora.
      const dividends = Array.from({ length: int(10) }, () =>
        credit(`${addMonths(startMonth, int(length + 1) - 1)}-15`, (1 + int(100_000)) / 100),
      );
      const consumption = keys.filter((key) =>
        ["essencial", "estilo"].includes(CATS.get(key)!.group),
      );
      const cardBills = Array.from({ length: int(8) }, () => ({
        closedOn: new Date(`${addMonths(startMonth, int(length + 1) - 1)}-${day()}T00:00:00.000Z`),
        lines: Array.from({ length: 1 + int(4) }, () => ({
          category: consumption[int(consumption.length)]!,
          amount: (int(300_000) - 20_000) / 100,
        })),
      }));
      const bankOutflows = Array.from({ length: int(10) }, () => ({
        date: new Date(`${addMonths(startMonth, int(length + 1) - 1)}-${day()}T00:00:00.000Z`),
        category: consumption[int(consumption.length)]!,
        amount: (1 + int(200_000)) / 100,
      }));
      const reserveStart = int(2_000_000) / 100;
      const months = cashFlowMonths({
        cardBills,
        bankOutflows,
        startMonth,
        untilMonth,
        currentMonth,
        entries,
        dividends,
        categories: CATS,
        reserveStart,
        autoCoverDeficit: random() < 0.7,
      });
      expect(months).toHaveLength(length);
      let flow = 0;
      months.forEach((month, index) => {
        expect(cents(month.carryOut)).toBe(
          cents(month.carryIn) +
            cents(month.inflows) -
            cents(month.outflows) +
            cents(month.reserveIn) -
            cents(month.reserveOut) +
            cents(month.covered),
        );
        expect(month.covered).toBeGreaterThanOrEqual(0);
        if (!month.closed) expect(month.covered).toBe(0);
        expect(cents(month.covered)).toBeLessThanOrEqual(
          Math.max(0, cents(month.reserveBegin) + cents(month.reserveOut) - cents(month.reserveIn)),
        );
        expect(cents(month.reserveEnd)).toBe(
          cents(month.reserveBegin) +
            cents(month.reserveOut) -
            cents(month.reserveIn) -
            cents(month.covered),
        );
        const next = months[index + 1];
        if (next) {
          expect(next.carryIn).toBe(month.carryOut);
          expect(next.reserveBegin).toBe(month.reserveEnd);
        }
        flow += cents(month.inflows) - cents(month.outflows);
      });
      const last = months[months.length - 1]!;
      expect(cents(last.carryOut) + cents(last.reserveEnd)).toBe(cents(reserveStart) + flow);
    }
  });
});

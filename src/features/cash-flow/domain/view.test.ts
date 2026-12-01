import { describe, expect, it } from "vitest";
import type { LedgerEntry } from "@/features/transactions";
import type { CashEntry, CashFlowSettings, DividendCredit } from "./types";
import { cashFlowHistory } from "./insights";
import { monthlyDividends } from "./test-support";
import { buildCashFlowView, cardsSince, replayCashFlow } from "./view";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const YEAR = monthlyDividends("2025-11", 12, 7_812);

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
  entry("salario-pj", 10_000, "2026-11-05", "IN"),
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
    const late = view({ now: new Date("2026-12-01T02:30:00.000Z"), dividends: YEAR });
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
    expect(view().entries.map((item) => item.category)).toEqual(["moradia", "salario-pj"]);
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

describe("o teto pelos proventos (spec 2026-12-01)", () => {
  it("mês aberto: o teto é a média dos 12 meses fechados, e o salário não entra", () => {
    const nov = view({
      settings: { ...SETTINGS, startMonth: "2026-11" },
      dividends: [
        ...YEAR,
        { paidAt: day("2025-10-15"), amount: 9_999 },
        { paidAt: day("2026-11-10"), amount: 400 },
      ],
    });
    expect(nov.budget).toBe(7_812);
    expect(nov.pacing).toMatchObject({
      available: 7_812,
      spent: 3_000,
      fixed: 3_000,
      remaining: 4_812,
      daysLeft: 4,
      dailyTarget: 1_203,
      status: "HEALTHY",
    });
    expect(nov.budgetUse).toBeCloseTo(3_000 / 7_812, 10);
    expect(nov.cashMonth).toMatchObject({ carryIn: 0, b3Dividends: 400, inflows: 10_400 });
  });

  it("a sobra do mês anterior não soma ao teto", () => {
    const nov = view({ dividends: YEAR });
    expect(nov.cashMonth.carryIn).toBe(32_124);
    expect(nov.budget).toBe(7_812);
    expect(nov.pacing?.available).toBe(7_812);
    expect(nov.turnover).toMatchObject({ month: "2026-10", kind: "SURPLUS", carryOut: 32_124 });
  });

  it("mês aberto sem histórico de proventos: sem teto e sem ritmo", () => {
    const none = view();
    expect(none.budget).toBeNull();
    expect(none.pacing).toBeNull();
    expect(none.budgetUse).toBeNull();
    expect(none.cashMonth.inflows).toBe(10_000);
    const own = view({ dividends: [{ paidAt: day("2026-11-10"), amount: 400 }] });
    expect(own.budget).toBeNull();
    expect(own.pacing).toBeNull();
    expect(own.cashMonth).toMatchObject({ b3Dividends: 400, inflows: 10_400 });
  });

  it("histórico curto: a média divide por 12, como na previsão", () => {
    const nov = view({ dividends: [{ paidAt: day("2026-10-15"), amount: 1_200 }] });
    expect(nov.budget).toBe(100);
    expect(nov.pacing).toMatchObject({
      available: 100,
      remaining: -2_900,
      dailyTarget: 0,
      status: "EXCEEDED",
    });
  });

  it("mês fechado com lucro: o teto é só o provento da B3 do mês", () => {
    const oct = view({
      requestedMonth: "2026-10",
      entries: [...ENTRIES, entry("rendimentos", 200, "2026-10-08", "IN")],
      dividends: [
        { paidAt: day("2026-10-15"), amount: 1_000 },
        { paidAt: day("2026-10-25"), amount: 234.56 },
      ],
    });
    expect(oct.budget).toBe(1_234.56);
    expect(oct.pacing).toBeNull();
    expect(oct.spending.consumption).toBe(500);
    expect(oct.budgetUse).toBeCloseTo(500 / 1_234.56, 10);
    expect(oct.cashMonth).toMatchObject({
      b3Dividends: 1_234.56,
      inflows: 11_434.56,
      result: 17_934.56,
      covered: 0,
      carryOut: 17_934.56,
    });
  });

  it("mês fechado com prejuízo: o reembolso não entra no teto e a reserva não paga", () => {
    const sep = view({
      requestedMonth: "2026-09",
      entries: [...ENTRIES, entry("reembolso-convenio", 500, "2026-09-20", "IN")],
      dividends: [{ paidAt: day("2026-09-15"), amount: 1_000 }],
    });
    expect(sep.budget).toBe(1_000);
    expect(sep.budgetUse).toBe(3);
    expect(sep.spending.consumption).toBe(3_000);
    expect(sep.cashMonth).toMatchObject({
      inflows: 11_500,
      consumption: 3_000,
      result: 8_500,
      covered: 0,
      carryOut: 8_500,
      reserveEnd: 5_000,
    });
  });

  it("mês fechado sem proventos: sem teto", () => {
    const oct = view({ requestedMonth: "2026-10" });
    expect(oct.budget).toBeNull();
    expect(oct.budgetUse).toBeNull();
  });

  it("o teto não mexe no caixa: a cobertura pela reserva segue o replay", () => {
    const sep = view({
      requestedMonth: "2026-09",
      entries: [entry("moradia", 3_000, "2026-09-10")],
      dividends: [{ paidAt: day("2026-09-15"), amount: 1_000 }],
    });
    expect(sep.budget).toBe(1_000);
    expect(sep.budgetUse).toBe(3);
    expect(sep.cashMonth).toMatchObject({
      inflows: 1_000,
      result: -2_000,
      covered: 2_000,
      carryOut: 0,
      reserveEnd: 3_000,
    });
  });

  it("o mês da view é o do replay", () => {
    const replay = replayCashFlow({
      now: NOW,
      settings: SETTINGS,
      entries: ENTRIES,
      customCategories: [],
      dividends: YEAR,
    });
    for (const m of ["2026-09", "2026-10", "2026-11"]) {
      const seen = view({ requestedMonth: m, dividends: YEAR });
      expect(seen.cashMonth).toEqual(replay.months.find((item) => item.month === m));
      expect(seen.history).toEqual(cashFlowHistory(replay.months, m));
    }
  });
});

describe("os cartões na tela", () => {
  const card = {
    id: "c1",
    label: "BANCO INTER",
    accounts: [
      { accountId: "bank", type: "BANK", name: "BANCO INTER", brand: null },
      { accountId: "card", type: "CREDIT", name: "BLACK", brand: "MASTERCARD" },
    ],
    itemStatus: "UPDATED",
    itemUpdatedAt: day("2026-11-27"),
    lastSyncStartedAt: new Date("2026-11-27T11:00:00Z"),
    lastSyncAt: new Date("2026-11-27T11:01:00Z"),
    lastSyncError: null,
  };
  const bill = {
    id: "doc-b1",
    billId: "b1",
    accountId: "card",
    dueDate: day("2026-12-01"),
    closingDate: day("2026-11-23"),
    totalAmount: 2_000,
    minimumPayment: null,
  };
  let n = 0;
  const tx = (iso: string, amount: number, billId: string | null, categoryId = "10000000") => {
    n += 1;
    return {
      id: `t${n}`,
      accountId: "card",
      accountType: "CREDIT" as const,
      operationType: null,
      selfTransfer: false,
      billId,
      date: day(iso),
      amount,
      description: "LOJA",
      merchantKey: "LOJA",
      categoryId,
      status: "POSTED" as const,
      kind: amount > 0 ? ("CHARGE" as const) : ("REFUND" as const),
      installment: null,
    };
  };
  const cards = {
    enabled: true,
    connections: [card],
    bills: [bill],
    rules: [],
    transactions: [
      tx("2026-10-25", 1_500, "b1"),
      tx("2026-11-10", 500, "b1"),
      tx("2026-11-26", 300, null, "11010000"),
      tx("2026-10-12", 250, null),
    ],
  };

  it("o ritmo de novembro usa as compras de novembro, não a fatura de 23/11", () => {
    const nov = view({ cards, dividends: YEAR });
    expect(nov.cashMonth.outflows).toBe(5_000);
    expect(nov.cashMonth.cardBills).toBe(2_000);
    expect(nov.spending).toEqual({ consumption: 3_800, fixed: 3_000 });
    expect(nov.pacing?.spent).toBe(3_800);
    expect(nov.cards.purchases).toEqual({ amount: 800, count: 2 });
    expect(nov.cards.bills.map((b) => [b.id, b.spending, b.card])).toEqual([
      ["doc-b1", 2_000, "BLACK"],
    ]);
  });

  it("as saídas da conta (Pix e boletos) entram no saldo e no ritmo do mês", () => {
    const pix = {
      ...tx("2026-11-20", -60, null, "05070000"),
      accountId: "bank",
      accountType: "BANK" as const,
      operationType: "PIX",
    };
    const nov = view({ cards: { ...cards, transactions: [...cards.transactions, pix] } });
    expect(nov.cashMonth.outflows).toBe(5_060);
    expect(nov.spending.consumption).toBe(3_860);
    expect(nov.bank).toMatchObject({ amount: 60, count: 1 });
    expect(nov.bank?.items.map((i) => [i.amount, i.category])).toEqual([[60, "outros-gastos"]]);
    expect(view({ cards }).bank).toMatchObject({ amount: 0, count: 0 });
  });

  it("o uso do teto de outubro (fechado) usa as compras de outubro", () => {
    const oct = view({
      cards,
      requestedMonth: "2026-10",
      dividends: [{ paidAt: day("2026-10-15"), amount: 4_500 }],
    });
    expect(oct.spending.consumption).toBe(2_250);
    expect(oct.budgetUse).toBe(2_250 / 4_500);
    expect(oct.cards.bills).toEqual([]);
  });

  it("a conexão vai para a tela sem o id da Pluggy", () => {
    const [conn] = view({ cards }).cardSetup.connections;
    expect(conn).toEqual({
      id: "c1",
      label: "BANCO INTER",
      cards: ["BLACK"],
      state: "OK",
      lastSyncAt: new Date("2026-11-27T11:01:00Z"),
      itemUpdatedAt: day("2026-11-27"),
      error: null,
      canRefresh: true,
    });
    expect(JSON.stringify(view({ cards }))).not.toContain('"b1"');
  });

  it("sem cartão, o ritmo é o de antes e não há compras", () => {
    const plain = view();
    expect(plain.cards).toEqual({ bills: [], purchases: null });
    expect(plain.bank).toBeNull();
    expect(plain.spending).toEqual({ consumption: 3_000, fixed: 3_000 });
    expect(plain.cardSetup).toEqual({ enabled: false, connections: [] });
  });

  it("cardsSince: o 1º dia de 12 meses antes do início", () => {
    expect(cardsSince("2026-11")).toEqual(day("2025-11-01"));
  });
});

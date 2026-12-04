import { describe, expect, it } from "vitest";
import type { LedgerEntry } from "@/features/transactions";
import type { CashEntry, CashFlowSettings, DividendCredit } from "./types";
import { cashFlowHistory } from "./insights";
import { pendingTurnover } from "./turnover";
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

  it("o teto de novembro usa a fatura de 23/11, não as compras de novembro", () => {
    const nov = view({ cards, dividends: YEAR });
    expect(nov.cashMonth.outflows).toBe(5_000);
    expect(nov.cashMonth.cardBills).toBe(2_000);
    // A compra de 25/10 já estava decidida antes de novembro; a de 26/11 é da fatura de dezembro.
    expect(nov.spending).toEqual({
      consumption: 5_000,
      fixed: 3_000,
      newSpend: 5_000,
      installments: 0,
      pending: 0,
      committed: 1_500,
      earlier: 1_500,
      earlierItems: expect.any(Array),
      deferred: { month: "2026-12", amount: 300 },
    });
    expect(nov.spending.consumption).toBe(nov.cashMonth.consumption);
    expect(nov.pacing?.spent).toBe(5_000);
    expect(nov.pacing?.committed).toBe(1_500);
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
    expect(nov.spending.consumption).toBe(5_060);
    expect(nov.bank).toMatchObject({ amount: 60, count: 1 });
    expect(nov.bank?.items.map((i) => [i.amount, i.category])).toEqual([[60, "outros-gastos"]]);
    expect(view({ cards }).bank).toMatchObject({ amount: 0, count: 0 });
  });

  it("o uso do teto de outubro (fechado) usa as faturas fechadas em outubro", () => {
    const oct = view({
      cards,
      requestedMonth: "2026-10",
      dividends: [{ paidAt: day("2026-10-15"), amount: 4_500 }],
    });
    // Nenhuma fatura fechou em outubro: a de 25/10 está na de novembro e a de 12/10 é órfã.
    expect(oct.spending.consumption).toBe(500);
    expect(oct.budgetUse).toBe(500 / 4_500);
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
    expect(plain.spending).toEqual({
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
    expect(plain.cardSetup).toEqual({ enabled: false, connections: [] });
  });

  it("cardsSince: o 1º dia de 12 meses antes do início", () => {
    expect(cardsSince("2026-11")).toEqual(day("2025-11-01"));
  });

  describe("as parcelas no teto (pedido de 2026-12-01)", () => {
    const DIV = monthlyDividends("2025-12", 12, 7_812);
    const DEC1 = new Date("2026-12-01T15:00:00Z");
    const DEC24 = new Date("2026-12-24T15:00:00Z");
    const DEC20 = new Date("2026-12-20T15:00:00Z");
    const amazonConn = {
      ...card,
      id: "c2",
      label: "AMAZON",
      accounts: [{ accountId: "amazon", type: "CREDIT", name: "AMAZON", brand: "VISA" }],
    };
    const pbill = (
      billId: string,
      closing: string,
      due: string,
      total: number,
      accountId = "card",
    ) => ({
      id: `doc-${billId}`,
      billId,
      accountId,
      dueDate: day(due),
      closingDate: day(closing),
      totalAmount: total,
      minimumPayment: null,
    });
    const ptx = (
      iso: string,
      amount: number,
      billId: string | null,
      patch: Record<string, unknown> = {},
    ) => ({ ...tx(iso, amount, billId), ...patch });
    const bn = pbill("bn", "2026-11-23", "2026-12-01", 350);
    const p1 = ptx("2026-10-28", 100, "bn");
    const p2 = ptx("2026-11-10", 200, "bn");
    const colchao = {
      description: "COLCHAO",
      merchantKey: "COLCHAO",
      categoryId: "08040000",
      installment: { number: 2, total: 3 },
    };
    const p3 = ptx("2026-09-15", 50, "bn", colchao);
    const p4 = ptx("2026-11-26", 300, null);
    const third = { ...colchao, installment: { number: 3, total: 3 } };
    const pcards = (
      transactions: unknown[],
      extra: { bills?: unknown[]; connections?: unknown[] } = {},
    ) =>
      ({
        enabled: true,
        connections: extra.connections ?? [card],
        bills: [bn, ...(extra.bills ?? [])],
        rules: [],
        transactions,
      }) as never;
    const at = (now: Date, month: string | null, cardsInput: never) =>
      view({ now, requestedMonth: month, cards: cardsInput, dividends: DIV });
    const base = [p1, p2, p3, p4];
    const twoCards = () => {
      const a1 = pbill("a1", "2026-11-16", "2026-12-01", 120, "amazon");
      const a2 = pbill("a2", "2026-12-16", "2027-01-01", 40, "amazon");
      const amazon = (iso: string, amount: number, billId: string | null) =>
        ptx(iso, amount, billId, { accountId: "amazon" });
      return pcards(
        [
          ...base,
          amazon("2026-11-05", 120, "a1"),
          amazon("2026-11-20", 40, "a2"),
          amazon("2026-12-18", 25, null),
        ],
        { bills: [a1, a2], connections: [card, amazonConn] },
      );
    };

    it("dezembro em 01/12: a fatura aberta traz o lançado e a parcela por vir", () => {
      const dec = at(DEC1, null, pcards(base));
      expect(dec.spending).toEqual({
        consumption: 350,
        fixed: 0,
        newSpend: 300,
        installments: 50,
        pending: 50,
        committed: 350,
        earlier: 300,
        earlierItems: expect.any(Array),
        deferred: null,
      });
      expect(dec.pacing).toMatchObject({
        available: 7_812,
        spent: 350,
        remaining: 7_462,
        daysLeft: 31,
        dailyTarget: 240.7,
        committed: 350,
      });
      expect(dec.pacing?.expected).toBeCloseTo((35_000 + 746_200 / 31) / 781_200, 10);
    });

    it("novembro em 01/12: o mesmo número do replay, com a fatura em partes", () => {
      const nov = at(DEC1, "2026-11", pcards(base));
      expect(nov.spending.consumption).toBe(3_350);
      expect(nov.spending.consumption).toBe(nov.cashMonth.consumption);
      expect(nov.spending.fixed).toBe(nov.cashMonth.fixedConsumption);
      expect(nov.spending.fixed).toBe(3_000);
      expect(nov.spending.installments).toBe(50);
      expect(nov.spending.installments).toBe(nov.carriedInstallments);
      expect(nov.budgetUse).toBe(3_350 / 7_812);
      expect(nov.cards.bills[0]!.split).toEqual({ newSpend: 300, installments: 50 });
    });

    it("setembro e outubro não ganham as compras das faturas de novembro", () => {
      expect(at(DEC1, "2026-09", pcards(base)).spending.consumption).toBe(3_000);
      expect(at(DEC1, "2026-10", pcards(base)).spending.consumption).toBe(500);
    });

    it("sem dupla contagem de um mês para o outro", () => {
      const nov = at(DEC1, "2026-11", pcards(base));
      const dec = at(DEC1, null, pcards(base));
      // 100 + 200 + 50 + 300 de compras, mais 50 projetados.
      expect(nov.spending.consumption - 3_000 + dec.spending.consumption).toBe(700);
    });

    it("a parcela relançada no ciclo aberto conta uma vez, com a data nova ou a antiga", () => {
      const renewed = at(DEC1, null, pcards([...base, ptx("2026-11-25", 50, null, third)]));
      expect(renewed.spending).toMatchObject({ consumption: 350, installments: 50, pending: 0 });
      const old = at(DEC1, null, pcards([...base, ptx("2026-09-15", 50, null, third)]));
      expect(old.spending).toMatchObject({ consumption: 350, pending: 50 });
    });

    it("depois do fechamento, a fatura real entra e as compras novas vão para o mês seguinte", () => {
      const bd = pbill("bd", "2026-12-23", "2027-01-01", 350);
      const closedTxs = [
        p1,
        p2,
        p3,
        ptx("2026-11-26", 300, "bd"),
        ptx("2026-09-15", 50, "bd", third),
        ptx("2026-12-24", 80, null),
      ];
      const input = pcards(closedTxs, { bills: [bd] });
      expect(at(DEC24, null, input).spending).toMatchObject({
        consumption: 350,
        installments: 50,
        pending: 0,
        committed: 350,
        deferred: { month: "2027-01", amount: 80 },
      });
      expect(at(DEC24, "2026-11", input).spending.consumption).toBe(3_350);
    });

    it("dois cartões, um fechado e outro aberto no mesmo mês", () => {
      const input = twoCards();
      const dec = at(DEC20, null, input);
      expect(dec.spending.consumption).toBe(390);
      expect(dec.spending.deferred).toEqual({ month: "2027-01", amount: 25 });
      expect(at(DEC20, "2026-11", input).spending.consumption).toBe(3_470);
    });

    it("o replay não muda e o DTO não leva o id da Pluggy", () => {
      const bd = pbill("bd", "2026-12-23", "2027-01-01", 350);
      const scenarios = [
        { now: DEC1, cards: pcards(base) },
        { now: DEC24, cards: pcards([p1, p2, p3, ptx("2026-11-26", 300, "bd")], { bills: [bd] }) },
        {
          now: DEC1,
          cards: pcards([...base, ptx("2026-11-25", 50, null, third)]),
        },
        { now: DEC20, cards: twoCards() },
      ];
      for (const { now, cards: cardsInput } of scenarios) {
        const replay = replayCashFlow({
          now,
          settings: SETTINGS,
          entries: ENTRIES,
          customCategories: [],
          dividends: DIV,
          cards: cardsInput,
        });
        for (const m of ["2026-09", "2026-10", "2026-11"]) {
          const seen = at(now, m, cardsInput);
          expect(seen.cashMonth).toEqual(replay.months.find((item) => item.month === m));
          expect(seen.history).toEqual(cashFlowHistory(replay.months, m));
        }
        const pending = pendingTurnover({
          months: replay.months,
          currentMonth: "2026-12",
          startMonth: SETTINGS.startMonth,
          reviewedThrough: SETTINGS.reviewedThrough,
        });
        const turnover = at(now, null, cardsInput).turnover;
        expect(turnover === null).toBe(pending === null);
        if (pending) expect(turnover).toMatchObject(pending);
        expect(JSON.stringify(at(now, null, cardsInput))).not.toContain('"bn"');
      }
    });
  });
});

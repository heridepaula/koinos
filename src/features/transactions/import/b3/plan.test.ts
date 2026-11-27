import { describe, expect, it } from "vitest";
import { planB3Import, type PlanInput } from "./plan";
import type {
  AssetTypeInfo,
  B3ImportAnswers,
  B3Trade,
  ExistingTransaction,
  MovementRow,
  PendingItem,
} from "./types";

// As conversões do plano (spec importacao-b3 §5.4 e 2026-11-27-incorporacao-sem-resgate-design.md).

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

const movement = (
  kind: string,
  code: string,
  iso: string,
  fields: Partial<MovementRow> = {},
): MovementRow => ({
  row: 0,
  credit: true,
  date: day(iso),
  kind,
  code,
  name: null,
  quantity: null,
  unitPrice: null,
  value: null,
  ...fields,
});

const trade = (ticker: string, iso: string, quantity: number, unitPrice: number): B3Trade => ({
  row: 0,
  date: day(iso),
  type: "BUY",
  ticker,
  quantity,
  unitPrice,
});

let nextId = 0;
const held = (
  ticker: string,
  quantity: number,
  unitPrice: number,
  iso = "2025-01-02",
): ExistingTransaction => {
  nextId++;
  return {
    id: `e${nextId}`,
    ticker,
    type: "BUY",
    quantity,
    unitPrice,
    fees: 0,
    date: day(iso),
    createdAt: new Date(nextId),
    kind: "NEGOCIO",
    source: "MANUAL",
    priceSource: null,
    relatedTicker: null,
    notes: null,
  };
};

const FII: AssetTypeInfo = { type: "fund", subType: "fii" };
const FIAGRO: AssetTypeInfo = { type: "fund", subType: "fi-agro" };

function plan(options: {
  trades: B3Trade[];
  rows: MovementRow[];
  existing: ExistingTransaction[];
  types: Record<string, AssetTypeInfo | null>;
  answers?: B3ImportAnswers;
}) {
  const dates = [...options.trades.map((t) => t.date), ...options.rows.map((r) => r.date)];
  const first = new Date(Math.min(...dates.map((d) => d.getTime())));
  const last = new Date(Math.max(...dates.map((d) => d.getTime())));
  const input: PlanInput = {
    negociacao: {
      trades: options.trades,
      otherMarkets: 0,
      rowErrors: [],
      firstDate: first,
      lastDate: last,
    },
    movimentacao: { rows: options.rows, rowErrors: [], firstDate: first, lastDate: last },
    eventos: null,
    asOf: last,
    planilha: null,
    existing: options.existing,
    assetTypes: new Map(Object.entries(options.types)),
    answers: options.answers,
  };
  return planB3Import(input);
}

const conversion = (pending: PendingItem[]) =>
  pending.find(
    (item): item is Extract<PendingItem, { type: "CONVERSAO" }> => item.type === "CONVERSAO",
  );

describe("SNCI11 → SNME11 (extrato real de 27/11/2026): sem Resgate e com a origem no catálogo", () => {
  // A B3 só creditou as cotas novas; o SNFF11 teve o saldo confirmado no mesmo dia.
  const rows = [
    movement("Atualização", "SNFF11", "2026-11-23", { quantity: 2000 }),
    movement("Atualização", "SNME11", "2026-11-23", {
      quantity: 16005.4,
      name: "SUNO MULTIESTRATÉGIA FDO DE INV IMOB",
    }),
    movement("Rendimento", "SNCI11", "2026-11-25", {
      quantity: 1000,
      unitPrice: 1,
      value: 1000,
      name: "SUNO RECEBÍVEIS IMOBILIÁRIOS FDO DE INV IMOB",
    }),
    movement("Rendimento", "SNAG11", "2026-11-25", {
      quantity: 10000,
      unitPrice: 0.12,
      value: 1200,
      name: "SUNO AGRO - FIAGRO-IMOBILIARIO",
    }),
  ];
  const trades = [trade("XPML11", "2026-10-30", 10, 90), trade("XPML11", "2026-11-26", 24, 84.92)];
  const existing = [
    held("SNCI11", 1000, 95),
    held("SNFF11", 2000, 75),
    held("SNAG11", 10000, 9.5),
    held("XPML11", 300, 100),
  ];
  const types = { SNCI11: FII, SNFF11: FII, SNAG11: FIAGRO, SNME11: FII, XPML11: FII };

  it("o SNCI11 é candidato e vem sugerido; o SNFF11 (saldo confirmado) e o XPML11 (compra depois) não", () => {
    const pending = conversion(plan({ trades, rows, existing, types }).pending)!;
    expect(pending.id).toBe("conv:SNME11:2026-11-23:16005.4");
    expect(pending.candidates).toEqual(["SNCI11", "SNAG11"]);
    expect(pending.suggestion).toBe("SNCI11");
    expect(pending.source).toBeNull(); // a prévia ainda pede a confirmação
  });

  it("confirmada, o custo do SNCI11 passa inteiro para as 16.005,4 cotas de SNME11", () => {
    const result = plan({
      trades,
      rows,
      existing,
      types,
      answers: { conversions: { "conv:SNME11:2026-11-23:16005.4": "SNCI11" } },
    });
    const incorporations = result.inserts.filter((entry) => entry.kind === "INCORPORACAO");
    expect(incorporations.map((entry) => [entry.type, entry.ticker, entry.quantity])).toEqual([
      ["SELL", "SNCI11", 1000],
      ["BUY", "SNME11", 16005.4],
    ]);
    const buy = incorporations[1]!;
    expect(buy.quantity * buy.unitPrice).toBeCloseTo(95_000, 6);
    const byTicker = new Map(result.tickers.map((t) => [t.ticker, t]));
    expect(byTicker.get("SNCI11")).toMatchObject({ status: "OK", quantity: 0 });
    expect(byTicker.get("SNME11")).toMatchObject({ status: "OK", quantity: 16005.4 });
    expect(byTicker.get("SNME11")!.group).toEqual(["SNCI11", "SNME11"]);
  });

  it("com o SNME11 fora do catálogo, o empate com o SNAG11 não sugere, mas o SNCI11 está na lista", () => {
    const pending = conversion(
      plan({ trades, rows, existing, types: { ...types, SNME11: null } }).pending,
    )!;
    expect(pending.suggestion).toBeNull();
    expect(pending.candidates).toContain("SNCI11");
  });
});

describe("os casos antigos continuam iguais", () => {
  it("MALL11 → PMLL11: a origem fora do catálogo é a sugestão", () => {
    const result = plan({
      trades: [trade("XPML11", "2025-07-01", 1, 100)],
      rows: [movement("Atualização", "PMLL11", "2025-07-23", { quantity: 197 })],
      existing: [held("MALL11", 197, 110), held("XPML11", 50, 100)],
      types: { MALL11: null, PMLL11: FII, XPML11: FII },
    });
    const pending = conversion(result.pending)!;
    expect(pending.suggestion).toBe("MALL11");
    expect(pending.candidates).toEqual(["MALL11", "XPML11"]);
  });

  it("IRDM11 → IRIM11: Resgate como troco e a fração somada à conversão", () => {
    const result = plan({
      trades: [trade("XPML11", "2025-12-01", 1, 100)],
      rows: [
        movement("Atualização", "IRIM11", "2025-12-12", { quantity: 251 }),
        movement("Resgate", "IRDM11", "2025-12-12", { credit: false, quantity: 284, value: 27.09 }),
        movement("Leilão de Fração", "IRIM11", "2025-12-20", {
          quantity: 0.28,
          unitPrice: 68.21,
          value: 19.1,
        }),
      ],
      existing: [held("IRDM11", 284, 80), held("XPML11", 50, 100)],
      types: { IRDM11: FII, IRIM11: FII, XPML11: FII },
      answers: { conversions: { "conv:IRIM11:2025-12-12:251": "IRDM11" } },
    });
    const pending = conversion(result.pending)!;
    expect(pending.suggestion).toBe("IRDM11");
    const buy = result.inserts.find(
      (entry) => entry.kind === "INCORPORACAO" && entry.type === "BUY",
    )!;
    expect(buy).toMatchObject({ ticker: "IRIM11", quantity: 251.28, relatedTicker: "IRDM11" });
    expect(result.warnings.some((w) => w.includes("troco da incorporação"))).toBe(true);
  });
});

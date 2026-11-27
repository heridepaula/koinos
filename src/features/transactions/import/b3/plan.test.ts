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

describe("SNFF11 → SNME11 (extrato real de 27/11/2026 e fato relevante de 26/11/2026)", () => {
  // As duas únicas "Atualização" do extrato: o SNFF11 com o saldo antigo e o SNME11 com as novas.
  // O SNME11 vem antes da origem, para a "Atualização" do SNFF11 cair depois da conversão.
  const rows = [
    movement("Atualização", "SNME11", "2026-11-23", {
      quantity: 16005.4,
      name: "SUNO MULTIESTRATÉGIA FDO DE INV IMOB",
    }),
    movement("Atualização", "SNFF11", "2026-11-23", {
      quantity: 2000,
      name: "SUNO FUNDO DE FUNDOS DE INVESTIMENTO IMOBILIÁRIO",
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
  // Preço médio fictício do SNFF11 acima do valor de alienação: a incorporação dá prejuízo.
  const existing = [
    held("SNCI11", 1000, 95),
    held("SNFF11", 2000, 80),
    held("SNAG11", 10000, 9.5),
    held("XPML11", 300, 100),
  ];
  const types = { SNCI11: FII, SNFF11: FII, SNAG11: FIAGRO, SNME11: FII, XPML11: FII };
  const ID = "conv:SNME11:2026-11-23:16005.4";
  // Fato relevante: R$ 75,04793638 por cota de SNFF11 (R$ 3,02 em dinheiro + 8,0027 SNME11 a
  // R$ 9,00) e R$ 9,00 de custo por cota de SNME11.
  const VALUES = {
    [`incv:SNME11:2026-11-23:16005.4`]: 75.04793638,
    [`incc:SNME11:2026-11-23:16005.4`]: 9,
  };

  it("o SNFF11 vem sugerido pela Atualização do mesmo dia; o XPML11 (compra depois) fica fora", () => {
    const pending = conversion(plan({ trades, rows, existing, types }).pending)!;
    expect(pending.id).toBe(ID);
    expect(pending.candidates).toEqual(["SNFF11", "SNCI11", "SNAG11"]);
    expect(pending.suggestion).toBe("SNFF11");
    expect(pending.source).toBeNull(); // a prévia ainda pede a confirmação
    expect(pending.salePrice).toBeNull();
  });

  it("sem os valores, o custo do SNFF11 passa inteiro ao SNME11, sem resultado", () => {
    const result = plan({
      trades,
      rows,
      existing,
      types,
      answers: { conversions: { [ID]: "SNFF11" } },
    });
    const incorporations = result.inserts.filter((entry) => entry.kind === "INCORPORACAO");
    expect(incorporations.map((entry) => [entry.type, entry.ticker, entry.quantity])).toEqual([
      ["SELL", "SNFF11", 2000],
      ["BUY", "SNME11", 16005.4],
    ]);
    expect(incorporations[1]!.quantity * incorporations[1]!.unitPrice).toBeCloseTo(160_000, 6);
    const byTicker = new Map(result.tickers.map((t) => [t.ticker, t]));
    expect(byTicker.get("SNFF11")).toMatchObject({ status: "OK", quantity: 0, realizedPnL: 0 });
    expect(byTicker.get("SNME11")).toMatchObject({ status: "OK", quantity: 16005.4 });
    expect(byTicker.get("SNME11")!.group).toEqual(["SNFF11", "SNME11"]);
    // A "Atualização" do SNFF11 depois da conversão não vira outra conversão.
    expect(result.pending.filter((item) => item.type === "CONVERSAO")).toHaveLength(1);
  });

  it("com os valores do fato relevante, o SNFF11 sai por R$ 75,05 e realiza o prejuízo", () => {
    const result = plan({
      trades,
      rows,
      existing,
      types,
      answers: { conversions: { [ID]: "SNFF11" }, prices: VALUES },
    });
    const [sale, buy] = result.inserts.filter((entry) => entry.kind === "INCORPORACAO");
    expect(sale).toMatchObject({
      type: "SELL",
      ticker: "SNFF11",
      quantity: 2000,
      unitPrice: 75.04793638,
      priceSource: "USUARIO",
      relatedTicker: "SNME11",
    });
    expect(buy).toMatchObject({
      type: "BUY",
      ticker: "SNME11",
      quantity: 16005.4,
      unitPrice: 9,
      priceSource: "USUARIO",
      relatedTicker: "SNFF11",
    });
    const byTicker = new Map(result.tickers.map((t) => [t.ticker, t]));
    expect(byTicker.get("SNFF11")!.realizedPnL).toBeCloseTo(2000 * (75.04793638 - 80), 6);
    expect(byTicker.get("SNME11")).toMatchObject({ quantity: 16005.4, averagePrice: 9 });
    expect(conversion(result.pending)).toMatchObject({ salePrice: 75.04793638, costPrice: 9 });
  });

  it("no envio seguinte, o par gravado devolve a origem e os dois valores", () => {
    const first = plan({
      trades,
      rows,
      existing,
      types,
      answers: { conversions: { [ID]: "SNFF11" }, prices: VALUES },
    });
    const stored: ExistingTransaction[] = first.inserts
      .filter((entry) => entry.kind === "INCORPORACAO")
      .map((entry, index) => ({
        ...entry,
        id: `inc${index}`,
        createdAt: new Date(index),
        source: "B3",
      }));
    const again = plan({ trades, rows, existing: [...existing, ...stored], types });
    expect(conversion(again.pending)).toMatchObject({
      source: "SNFF11",
      salePrice: 75.04793638,
      costPrice: 9,
    });
    const sale = again.inserts.find(
      (entry) => entry.kind === "INCORPORACAO" && entry.type === "SELL",
    );
    expect(sale?.unitPrice).toBe(75.04793638);
  });

  it("o dinheiro da Amortização de Caixa (27/11) num extrato sem a conversão não vira venda", () => {
    const first = plan({
      trades,
      rows,
      existing,
      types,
      answers: { conversions: { [ID]: "SNFF11" }, prices: VALUES },
    });
    const stored: ExistingTransaction[] = first.inserts
      .filter((entry) => entry.kind === "INCORPORACAO")
      .map((entry, index) => ({
        ...entry,
        id: `inc${index}`,
        createdAt: new Date(index),
        source: "B3",
      }));
    const later = plan({
      trades: [trade("XPML11", "2026-11-28", 1, 85)],
      rows: [
        movement("Resgate", "SNFF11", "2026-11-27", {
          credit: false,
          quantity: 2000,
          value: 6047.32,
        }),
        movement("Rendimento", "XPML11", "2026-12-01", {
          quantity: 334,
          unitPrice: 0.92,
          value: 307.28,
        }),
      ],
      existing: [...existing, ...stored],
      types,
    });
    expect(later.inserts.some((entry) => entry.ticker === "SNFF11")).toBe(false);
    expect(later.pending.some((item) => item.ticker === "SNFF11")).toBe(false);
    expect(later.warnings.some((w) => w.includes("SNFF11") && w.includes("troco"))).toBe(true);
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

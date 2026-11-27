import "server-only";
import mongoose, { Types } from "mongoose";
import { connectMongo } from "@/shared/db/mongo";
import type { Bias } from "../domain/bias";
import type { Category } from "../domain/categories";
import { TargetAssetModel, type TargetAssetDoc } from "./target-asset.model";

// Toda função recebe o portfolioId explícito e o usa em todos os filtros ({ portfolioId, ticker }).

export type TargetAssetRecord = {
  ticker: string;
  inStrategy: boolean;
  rank: number | null;
  ceilingPrice: number | null;
  suggestedPercent: number | null;
  category: Category | null;
  bias: Bias | null;
  /** Removido da Carteira Alvo pelo dono: some da tabela mesmo em carteira. */
  hidden: boolean;
};

export type TargetAssetPatch = Partial<Omit<TargetAssetRecord, "ticker">>;

const toObjectId = (id: string) => new Types.ObjectId(id);

/** Os crons ignoram o que o dono removeu da Carteira Alvo. */
const visible = () => ({ hidden: mongoose.trusted({ $ne: true }) });

const DEFAULTS: Omit<TargetAssetRecord, "ticker"> = {
  inStrategy: true,
  rank: null,
  ceilingPrice: null,
  suggestedPercent: null,
  category: null,
  bias: null,
  hidden: false,
};

function toRecord(doc: TargetAssetDoc): TargetAssetRecord {
  return {
    ticker: doc.ticker,
    inStrategy: doc.inStrategy,
    rank: doc.rank ?? null,
    ceilingPrice: doc.ceilingPrice ?? null,
    suggestedPercent: doc.suggestedPercent ?? null,
    category: doc.category ?? null,
    bias: doc.bias ?? null,
    hidden: doc.hidden ?? false,
  };
}

export async function listTargetAssets(portfolioId: string): Promise<TargetAssetRecord[]> {
  await connectMongo();
  const docs = await TargetAssetModel.find({ portfolioId: toObjectId(portfolioId) })
    .sort({ ticker: 1 })
    .lean<TargetAssetDoc[]>();
  return docs.map(toRecord);
}

/** A configuração de um ativo, ou null se ele ainda não foi configurado nesta carteira. */
export async function findTargetAsset(
  portfolioId: string,
  ticker: string,
): Promise<TargetAssetRecord | null> {
  await connectMongo();
  const doc = await TargetAssetModel.findOne({
    portfolioId: toObjectId(portfolioId),
    ticker,
  }).lean<TargetAssetDoc>();
  return doc ? toRecord(doc) : null;
}

/**
 * Atualiza (ou cria) a configuração de um ativo. `defaultsOnCreate` só vale na criação,
 * e nunca sobrescreve campos que vieram no patch.
 */
export async function upsertTargetAsset(
  portfolioId: string,
  ticker: string,
  patch: TargetAssetPatch,
  defaultsOnCreate: TargetAssetPatch = {},
): Promise<void> {
  await connectMongo();
  const onInsert: Record<string, unknown> = { ...DEFAULTS, ...defaultsOnCreate };
  for (const key of Object.keys(patch)) delete onInsert[key];
  await TargetAssetModel.updateOne(
    { portfolioId: toObjectId(portfolioId), ticker },
    { $set: patch, $setOnInsert: { ...onInsert, portfolioId: toObjectId(portfolioId), ticker } },
    { upsert: true, runValidators: true },
  );
}

/**
 * Tira o ativo da Carteira Alvo: sai da estratégia, perde rank, teto, % e viés e some da tabela,
 * mesmo em carteira (sem o documento, um ativo com posição voltaria como linha). A categoria fica,
 * porque a composição do patrimônio usa. O "Adicionar" o traz de volta.
 */
export async function hideTargetAsset(portfolioId: string, ticker: string): Promise<void> {
  await upsertTargetAsset(portfolioId, ticker, {
    hidden: true,
    inStrategy: false,
    rank: null,
    ceilingPrice: null,
    suggestedPercent: null,
    bias: null,
  });
}

/**
 * Ticker e melhor rank de cada ativo configurado em qualquer carteira. Uso interno do cron do
 * resumo da IA: nada de usuário além do rank, que nunca sai do servidor.
 */
export async function listAllTargetRanks(): Promise<{ ticker: string; rank: number | null }[]> {
  await connectMongo();
  const rows = await TargetAssetModel.aggregate<{ _id: string; rank: number | null }>([
    { $match: { hidden: { $ne: true } } },
    { $group: { _id: "$ticker", rank: { $min: "$rank" } } },
  ]);
  return rows.map((row) => ({ ticker: row._id, rank: row.rank ?? null }));
}

/**
 * Rank, teto e viés de cada ticker da estratégia, para a tese do ativo (cron do Radar). Uso interno
 * do cron: nada de usuário. Com o ticker em mais de uma carteira, vale o de melhor rank.
 */
export async function listAllTargetSignals(): Promise<
  { ticker: string; rank: number | null; ceiling: number | null; bias: Bias | null }[]
> {
  await connectMongo();
  const rows = await TargetAssetModel.find(
    { inStrategy: true },
    { ticker: 1, rank: 1, ceilingPrice: 1, bias: 1 },
  ).lean();
  const best = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const known = best.get(row.ticker);
    if (!known || (row.rank ?? Infinity) < (known.rank ?? Infinity)) best.set(row.ticker, row);
  }
  return [...best.values()].map((row) => ({
    ticker: row.ticker,
    rank: row.rank ?? null,
    ceiling: row.ceilingPrice ?? null,
    bias: row.bias ?? null,
  }));
}

/** Tickers configurados em qualquer carteira. Uso interno do cron: só tickers, nada de usuário. */
export async function listAllTargetTickers(): Promise<string[]> {
  await connectMongo();
  return TargetAssetModel.distinct("ticker", visible());
}

import "server-only";
import mongoose from "mongoose";
import { connectMongo } from "@/shared/db/mongo";
import { env } from "@/shared/env";
import { fetchBolsaiCompany } from "../adapters/bolsai";
import { companyActivity } from "../domain/company-profile";
import { AssetModel } from "./models";
import { recordBolsaiRequest } from "./usage";

/** O perfil muda pouco (a CVM atualiza o FCA uma vez por ano): uma consulta por empresa a cada 30 dias. */
const PROFILE_MAX_AGE_MS = 30 * 86_400_000;
/** No máximo isso por chamada, para não comer a cota diária do cron dos FIIs (200/dia). */
const MAX_PER_RUN = 25;
const CONCURRENCY = 2;

export type CompanyProfileSummary = {
  requested: number;
  updated: number;
  /** A API não conhecia a empresa (404). */
  missing: number;
  failed: number;
  /** Ficaram para a próxima chamada (limite por chamada ou prazo). */
  skipped: number;
};

/**
 * Atualiza o perfil das empresas pela usebolsai (`/companies/{ticker}`): CNPJ, razão social e a
 * atividade sem nome nem número (`companyActivity`). Só ações, só as vencidas, as mais antigas
 * primeiro; nenhuma chamada começa depois de `deadline` (epoch ms). Um ticker que falha não grava
 * nada e volta na próxima; um 404 grava a data, para não gastar cota toda semana.
 */
export async function refreshCompanyProfiles(
  stockTickers: readonly string[],
  now = new Date(),
  deadline = Number.POSITIVE_INFINITY,
): Promise<CompanyProfileSummary> {
  const summary: CompanyProfileSummary = {
    requested: 0,
    updated: 0,
    missing: 0,
    failed: 0,
    skipped: 0,
  };
  const apiKey = env.BOLSAI_API_KEY;
  const unique = [...new Set(stockTickers)];
  if (!apiKey || unique.length === 0) return summary;
  await connectMongo();
  const docs = await AssetModel.find(
    { _id: mongoose.trusted({ $in: unique }) },
    { companyProfileFetchedAt: 1 },
  ).lean();
  const fetchedAt = new Map(docs.map((doc) => [doc._id, doc.companyProfileFetchedAt ?? null]));
  const due = unique
    .filter((ticker) => {
      const at = fetchedAt.get(ticker);
      return !at || now.getTime() - at.getTime() >= PROFILE_MAX_AGE_MS;
    })
    .sort((a, b) => (fetchedAt.get(a)?.getTime() ?? 0) - (fetchedAt.get(b)?.getTime() ?? 0));
  const batch = due.slice(0, MAX_PER_RUN);
  summary.skipped = due.length - batch.length;

  const queue = [...batch];
  const worker = async () => {
    for (let ticker = queue.shift(); ticker; ticker = queue.shift()) {
      if (Date.now() >= deadline) {
        summary.skipped++;
        continue;
      }
      summary.requested++;
      try {
        // O contador grava junto com a chamada: um 404 também gasta a cota.
        const [profile] = await Promise.all([
          fetchBolsaiCompany(ticker, apiKey),
          recordBolsaiRequest(now),
        ]);
        if (!profile) {
          summary.missing++;
          await AssetModel.updateOne(
            { _id: ticker },
            { $set: { companyProfileFetchedAt: now } },
            { upsert: true },
          );
          continue;
        }
        await AssetModel.updateOne(
          { _id: ticker },
          {
            $set: {
              companyCnpj: profile.cnpj,
              companyLegalName: profile.legalName,
              companyActivity: companyActivity(profile.description, [
                profile.legalName,
                profile.tradeName,
                ticker.slice(0, 4),
              ]),
              companyProfileFetchedAt: now,
            },
          },
          { upsert: true },
        );
        summary.updated++;
      } catch (error) {
        summary.failed++;
        console.warn(
          `[perfil ${ticker}] usebolsai falhou: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return summary;
}

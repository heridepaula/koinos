import "server-only";
import mongoose, { Types } from "mongoose";
import { connectMongo } from "@/shared/db/mongo";
import type { CardRule } from "../domain/card-categories";
import { CUSTOM_PREFIX } from "../domain/constants";
import type { CategoryIconKey } from "../domain/icon-keys";
import type { MerchantGroupRule, MerchantGroupSource } from "../domain/merchant-groups";
import type {
  CashEntry,
  CashFlowSettings,
  CategoryDef,
  CategoryGroup,
  Direction,
} from "../domain/types";
import { CashFlowCardRuleModel } from "./card-rule.model";
import { CashFlowCategoryModel, type CashFlowCategoryDoc } from "./category.model";
import { CashFlowEntryModel, type CashFlowEntryDoc } from "./entry.model";
import { CashFlowMerchantGroupModel } from "./merchant-group.model";
import { CashFlowSettingsModel } from "./settings.model";

// Toda função recebe o portfolioId explícito e o usa em TODOS os filtros. Editar e excluir filtram
// por { _id, portfolioId } numa só operação: um id de outra carteira não encontra nada.

export type NewEntry = Omit<CashEntry, "id" | "source" | "turnoverOf">;

export type CustomCategoryInput = {
  name: string;
  direction: Direction;
  group: CategoryGroup;
  icon: CategoryIconKey;
  fixed: boolean;
  archived: boolean;
};

const toObjectId = (id: string) => new Types.ObjectId(id);

/** A virada de `month` ainda não foi resolvida: `reviewedThrough` vazio ou anterior a ele. */
const notReviewed = (month: string) => mongoose.trusted({ $not: { $gte: month } });

export async function findCashFlowSettings(portfolioId: string): Promise<CashFlowSettings | null> {
  await connectMongo();
  const doc = await CashFlowSettingsModel.findOne({ portfolioId: toObjectId(portfolioId) }).lean();
  if (!doc) return null;
  return {
    startMonth: doc.startMonth,
    monthlyBudget: doc.monthlyBudget ?? null,
    reserveStart: doc.reserveStart ?? 0,
    autoCoverDeficit: doc.autoCoverDeficit ?? true,
    hiddenCategories: doc.hiddenCategories ?? [],
    reviewedThrough: doc.reviewedThrough ?? null,
  };
}

/** Cria ou atualiza a configuração, sem mexer na virada já resolvida. */
export async function saveCashFlowSettings(
  portfolioId: string,
  input: Omit<CashFlowSettings, "reviewedThrough">,
): Promise<void> {
  await connectMongo();
  await CashFlowSettingsModel.updateOne(
    { portfolioId: toObjectId(portfolioId) },
    { $set: input, $setOnInsert: { reviewedThrough: null } },
    { upsert: true, runValidators: true },
  );
}

function toEntry(doc: CashFlowEntryDoc): CashEntry {
  return {
    id: doc._id.toHexString(),
    direction: doc.direction,
    category: doc.category,
    amount: doc.amount,
    date: doc.date,
    description: doc.description ?? null,
    recurring: doc.recurring ?? false,
    source: doc.source ?? "MANUAL",
    turnoverOf: doc.turnoverOf ?? null,
  };
}

/** Todos os lançamentos da carteira, do mais novo ao mais velho. */
export async function listCashFlowEntries(portfolioId: string): Promise<CashEntry[]> {
  await connectMongo();
  const docs = await CashFlowEntryModel.find({ portfolioId: toObjectId(portfolioId) })
    .sort({ date: -1, createdAt: -1 })
    .lean<CashFlowEntryDoc[]>();
  return docs.map(toEntry);
}

export async function insertCashFlowEntries(
  portfolioId: string,
  entries: readonly NewEntry[],
): Promise<void> {
  if (entries.length === 0) return;
  await connectMongo();
  const owner = toObjectId(portfolioId);
  await CashFlowEntryModel.insertMany(
    entries.map((entry) => ({ ...entry, portfolioId: owner, source: "MANUAL", turnoverOf: null })),
  );
}

/** Edita um lançamento desta carteira; false se não existe. A origem fica como estava. */
export async function updateCashFlowEntry(
  portfolioId: string,
  id: string,
  entry: NewEntry,
): Promise<boolean> {
  await connectMongo();
  const result = await CashFlowEntryModel.updateOne(
    { _id: toObjectId(id), portfolioId: toObjectId(portfolioId) },
    { $set: entry },
    { runValidators: true },
  );
  return result.matchedCount === 1;
}

export async function deleteCashFlowEntry(portfolioId: string, id: string): Promise<boolean> {
  await connectMongo();
  const result = await CashFlowEntryModel.deleteOne({
    _id: toObjectId(id),
    portfolioId: toObjectId(portfolioId),
  });
  return result.deletedCount === 1;
}

function toCategory(doc: CashFlowCategoryDoc): CategoryDef {
  return {
    key: `${CUSTOM_PREFIX}${doc._id.toHexString()}`,
    name: doc.name,
    direction: doc.direction,
    group: doc.group,
    icon: doc.icon,
    fixed: doc.fixed ?? false,
    offsets: null,
    required: false,
    custom: true,
    hidden: false,
    archived: doc.archived ?? false,
    help: null,
  };
}

export async function listCustomCategories(portfolioId: string): Promise<CategoryDef[]> {
  await connectMongo();
  const docs = await CashFlowCategoryModel.find({ portfolioId: toObjectId(portfolioId) })
    .sort({ name: 1 })
    .lean<CashFlowCategoryDoc[]>();
  return docs.map(toCategory);
}

/** Cria uma categoria própria e devolve a chave dela. */
export async function insertCustomCategory(
  portfolioId: string,
  input: CustomCategoryInput,
): Promise<string> {
  await connectMongo();
  const doc = await CashFlowCategoryModel.create({
    ...input,
    portfolioId: toObjectId(portfolioId),
  });
  return `${CUSTOM_PREFIX}${doc._id.toHexString()}`;
}

const customId = (key: string) => toObjectId(key.slice(CUSTOM_PREFIX.length));

export async function updateCustomCategory(
  portfolioId: string,
  key: string,
  input: CustomCategoryInput,
): Promise<boolean> {
  await connectMongo();
  const result = await CashFlowCategoryModel.updateOne(
    { _id: customId(key), portfolioId: toObjectId(portfolioId) },
    { $set: input },
    { runValidators: true },
  );
  return result.matchedCount === 1;
}

export async function countEntriesOfCategory(portfolioId: string, key: string): Promise<number> {
  await connectMongo();
  return CashFlowEntryModel.countDocuments({ portfolioId: toObjectId(portfolioId), category: key });
}

/** Marca a virada de `month` como resolvida; false se ela já estava (outra aba, outro clique). */
export async function markTurnoverReviewed(portfolioId: string, month: string): Promise<boolean> {
  await connectMongo();
  const result = await CashFlowSettingsModel.updateOne(
    { portfolioId: toObjectId(portfolioId), reviewedThrough: notReviewed(month) },
    { $set: { reviewedThrough: month } },
  );
  return result.modifiedCount === 1;
}

/**
 * O "novo aporte" da virada numa transação: marca o mês como resolvido e grava o lançamento de
 * Reinvestimento. false (sem gravar nada) se a virada já tinha sido resolvida.
 */
export async function applyTurnoverAporte(
  portfolioId: string,
  month: string,
  entry: NewEntry,
): Promise<boolean> {
  await connectMongo();
  const owner = toObjectId(portfolioId);
  const session = await mongoose.startSession();
  try {
    let claimed = false;
    await session.withTransaction(async () => {
      claimed = false;
      const result = await CashFlowSettingsModel.updateOne(
        { portfolioId: owner, reviewedThrough: notReviewed(month) },
        { $set: { reviewedThrough: month } },
        { session },
      );
      if (result.modifiedCount !== 1) return;
      await CashFlowEntryModel.create(
        [{ ...entry, portfolioId: owner, source: "TURNOVER", turnoverOf: month }],
        { session },
      );
      claimed = true;
    });
    return claimed;
  } finally {
    await session.endSession();
  }
}

/** As categorias que o dono escolheu para compras e estabelecimentos do cartão. */
export async function listCardRules(portfolioId: string): Promise<CardRule[]> {
  await connectMongo();
  const docs = await CashFlowCardRuleModel.find({ portfolioId: toObjectId(portfolioId) }).lean();
  return docs.map((doc) => ({ scope: doc.scope, key: doc.key, category: doc.category }));
}

/**
 * Grava a regra. Com o estabelecimento, apaga a regra da própria compra (`txId`), para a nova
 * valer também para ela.
 */
export async function saveCardRule(
  portfolioId: string,
  rule: CardRule,
  txId: string | null,
): Promise<void> {
  await connectMongo();
  const owner = toObjectId(portfolioId);
  await CashFlowCardRuleModel.updateOne(
    { portfolioId: owner, scope: rule.scope, key: rule.key },
    { $set: { category: rule.category } },
    { upsert: true, runValidators: true },
  );
  if (rule.scope === "MERCHANT" && txId) {
    await CashFlowCardRuleModel.deleteOne({ portfolioId: owner, scope: "TX", key: txId });
  }
}

/** As decisões de grupo das lojas do cartão, da mais velha para a mais nova (spec cartões §14). */
export async function listMerchantGroupRules(portfolioId: string): Promise<MerchantGroupRule[]> {
  await connectMongo();
  const docs = await CashFlowMerchantGroupModel.find({ portfolioId: toObjectId(portfolioId) })
    .sort({ updatedAt: 1, _id: 1 })
    .lean();
  return docs.map((doc) => ({
    name: doc.name,
    label: doc.label ?? "",
    status: doc.status,
    source: doc.source,
    reason: doc.reason ?? null,
  }));
}

/** O dono juntou a loja ao grupo (ou renomeou o grupo): a decisão aceita anterior e a sugestão saem. */
export async function acceptMerchantGroup(
  portfolioId: string,
  name: string,
  label: string,
  source: MerchantGroupSource,
): Promise<void> {
  await connectMongo();
  const owner = toObjectId(portfolioId);
  await CashFlowMerchantGroupModel.deleteMany({
    portfolioId: owner,
    name,
    label: mongoose.trusted({ $ne: label }),
    status: mongoose.trusted({ $in: ["ACCEPTED", "PENDING", "ALONE", "CHECKED", "FLAGGED"] }),
  });
  await CashFlowMerchantGroupModel.updateOne(
    { portfolioId: owner, name, label },
    { $set: { status: "ACCEPTED", source, reason: null } },
    { upsert: true, runValidators: true },
  );
}

/** O dono recusou juntar a loja ao grupo: a sugestão vira recusa e não volta. */
export async function declineMerchantGroup(
  portfolioId: string,
  name: string,
  label: string,
  source: MerchantGroupSource,
): Promise<void> {
  await connectMongo();
  await CashFlowMerchantGroupModel.updateOne(
    { portfolioId: toObjectId(portfolioId), name, label },
    { $set: { status: "DECLINED", source } },
    { upsert: true, runValidators: true },
  );
}

/**
 * As respostas do Gemini: um grupo vira sugestão à espera; nenhum grupo marca o nome como visto.
 * Nada passa por cima do que já existe para o nome (a decisão do dono ou uma recusa).
 */
export async function saveGeminiGroupAnswers(
  portfolioId: string,
  answers: readonly { name: string; label: string | null }[],
): Promise<number> {
  if (answers.length === 0) return 0;
  await connectMongo();
  const owner = toObjectId(portfolioId);
  const result = await CashFlowMerchantGroupModel.bulkWrite(
    answers.map((answer) => ({
      updateOne: {
        filter: { portfolioId: owner, name: answer.name, label: answer.label ?? "" },
        update: {
          $setOnInsert: {
            status: answer.label === null ? ("ALONE" as const) : ("PENDING" as const),
            source: "GEMINI" as const,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  return result.upsertedCount;
}

/** A conferência do Gemini nos grupos formados: cada nome conferido, certo ou divergente. */
export async function saveGeminiGroupChecks(
  portfolioId: string,
  checks: readonly { name: string; label: string }[],
  divergences: readonly { name: string; label: string; reason: string }[],
): Promise<void> {
  if (checks.length === 0) return;
  await connectMongo();
  const owner = toObjectId(portfolioId);
  const flagged = new Map(divergences.map((item) => [`${item.name}→${item.label}`, item.reason]));
  await CashFlowMerchantGroupModel.bulkWrite(
    checks.map((check) => {
      const reason = flagged.get(`${check.name}→${check.label}`);
      return {
        updateOne: {
          filter: { portfolioId: owner, name: check.name, label: check.label },
          update: {
            $setOnInsert: {
              status: reason === undefined ? ("CHECKED" as const) : ("FLAGGED" as const),
              source: "GEMINI" as const,
              reason: reason ?? null,
            },
          },
          upsert: true,
        },
      };
    }),
    { ordered: false },
  );
}

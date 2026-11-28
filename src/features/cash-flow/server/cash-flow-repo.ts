import "server-only";
import mongoose, { Types } from "mongoose";
import { connectMongo } from "@/shared/db/mongo";
import type { CardRule } from "../domain/card-categories";
import { CUSTOM_PREFIX } from "../domain/constants";
import type { CategoryIconKey } from "../domain/icon-keys";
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

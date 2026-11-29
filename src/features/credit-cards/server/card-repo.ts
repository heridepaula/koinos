import "server-only";
import mongoose, { Types } from "mongoose";
import { connectMongo } from "@/shared/db/mongo";
import { parseTradeDate } from "@/shared/lib/time";
import { toStoredTransaction } from "../domain/classify";
import { staleTransactionIds } from "../domain/sync-window";
import type {
  CardAccount,
  CardBill,
  CardConnectionRecord,
  CardSyncErrorCode,
  CardTransaction,
  PluggyBill,
  PluggyItem,
  PluggyTransaction,
} from "../domain/types";
import {
  CardBillModel,
  CardConnectionModel,
  CardTransactionModel,
  type CardConnectionDoc,
} from "./models";

// Toda função recebe o portfolioId explícito e o usa em todos os filtros (spec §7.2).

const toObjectId = (id: string) => new Types.ObjectId(id);

/** O nome da conexão: o da conta corrente do item (o banco) ou o do primeiro cartão. */
export function connectionLabel(accounts: readonly CardAccount[]): string {
  const bank = accounts.find((account) => account.type === "BANK");
  const card = accounts.find((account) => account.type === "CREDIT");
  return bank?.name ?? card?.name ?? "Cartão";
}

const toRecord = (doc: CardConnectionDoc): CardConnectionRecord => ({
  id: doc._id.toString(),
  label: connectionLabel(doc.accounts ?? []),
  accounts: (doc.accounts ?? []).map((account) => ({
    accountId: account.accountId,
    type: account.type,
    name: account.name,
    brand: account.brand ?? null,
  })),
  itemStatus: doc.itemStatus ?? null,
  itemUpdatedAt: doc.itemUpdatedAt ?? null,
  lastSyncStartedAt: doc.lastSyncStartedAt ?? null,
  lastSyncAt: doc.lastSyncAt ?? null,
  lastSyncError: doc.lastSyncError ?? null,
});

/** Todas as conexões de todas as carteiras: só para o cron. */
export async function listAllConnections(): Promise<{ portfolioId: string; itemId: string }[]> {
  await connectMongo();
  const docs = await CardConnectionModel.find({}, { portfolioId: 1, itemId: 1 }).lean();
  return docs.map((doc) => ({ portfolioId: doc.portfolioId.toString(), itemId: doc.itemId }));
}

/** As carteiras com cartão conectado: só para o cron. */
export async function listConnectedPortfolios(): Promise<string[]> {
  const connections = await listAllConnections();
  return [...new Set(connections.map((connection) => connection.portfolioId))];
}

/**
 * As descrições das compras e estornos do cartão desde `since`, uma por transação (para contar):
 * o agrupamento das compras lê só isso (spec §14). Nunca a conta corrente.
 */
export async function listCardDescriptions(portfolioId: string, since: Date): Promise<string[]> {
  await connectMongo();
  const docs = await CardTransactionModel.find(
    {
      portfolioId: toObjectId(portfolioId),
      accountType: mongoose.trusted({ $ne: "BANK" }),
      kind: mongoose.trusted({ $in: ["CHARGE", "REFUND"] }),
      date: mongoose.trusted({ $gte: since }),
    },
    { description: 1 },
  ).lean();
  return docs.map((doc) => doc.description);
}

export async function countConnections(): Promise<number> {
  await connectMongo();
  return CardConnectionModel.countDocuments({});
}

export async function listConnections(
  portfolioId: string,
): Promise<(CardConnectionRecord & { itemId: string })[]> {
  await connectMongo();
  const docs = await CardConnectionModel.find({ portfolioId: toObjectId(portfolioId) })
    .sort({ createdAt: 1 })
    .lean();
  return docs.map((doc) => ({ ...toRecord(doc), itemId: doc.itemId }));
}

export async function insertConnection(
  portfolioId: string,
  itemId: string,
): Promise<"created" | "exists"> {
  await connectMongo();
  try {
    await CardConnectionModel.create({ portfolioId: toObjectId(portfolioId), itemId });
    return "created";
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return "exists";
    throw error;
  }
}

/** Apaga a conexão, as faturas e as transações dela numa transação. Falso se não era da carteira. */
export async function removeConnection(portfolioId: string, id: string): Promise<boolean> {
  await connectMongo();
  const owner = toObjectId(portfolioId);
  const session = await mongoose.startSession();
  try {
    let removed = false;
    await session.withTransaction(async () => {
      removed = false;
      const doc = await CardConnectionModel.findOneAndDelete(
        { _id: toObjectId(id), portfolioId: owner },
        { session },
      ).lean();
      if (!doc) return;
      await CardBillModel.deleteMany({ portfolioId: owner, itemId: doc.itemId }, { session });
      await CardTransactionModel.deleteMany(
        { portfolioId: owner, itemId: doc.itemId },
        { session },
      );
      removed = true;
    });
    return removed;
  } finally {
    await session.endSession();
  }
}

/** Marca o começo da leitura. Nulo quando a conexão não existe mais. */
export async function markSyncStarted(
  portfolioId: string,
  itemId: string,
  at: Date,
): Promise<{ syncedFrom: Date | null } | null> {
  await connectMongo();
  const doc = await CardConnectionModel.findOneAndUpdate(
    { portfolioId: toObjectId(portfolioId), itemId },
    { $set: { lastSyncStartedAt: at } },
  ).lean();
  return doc ? { syncedFrom: doc.syncedFrom ?? null } : null;
}

export async function saveSyncResult(
  portfolioId: string,
  itemId: string,
  result: {
    at: Date;
    error: CardSyncErrorCode | null;
    syncedFrom?: Date;
    item?: PluggyItem;
    accounts?: CardAccount[];
  },
): Promise<void> {
  await connectMongo();
  await CardConnectionModel.updateOne(
    { portfolioId: toObjectId(portfolioId), itemId },
    {
      $set: {
        lastSyncAt: result.at,
        lastSyncError: result.error,
        ...(result.syncedFrom ? { syncedFrom: result.syncedFrom } : {}),
        ...(result.item
          ? { itemStatus: result.item.status, itemUpdatedAt: result.item.lastUpdatedAt }
          : {}),
        ...(result.accounts ? { accounts: result.accounts } : {}),
      },
    },
  );
}

/**
 * Substitui o que está guardado de uma conta pelo que a Pluggy devolveu (spec §7.3): as faturas
 * inteiras, e as transações a partir da janela (o que sumiu é apagado). Tudo numa transação; nulo
 * quando a conexão foi removida durante a leitura (nada é gravado).
 */
export async function replaceAccountData(input: {
  portfolioId: string;
  itemId: string;
  accountId: string;
  accountType: "CREDIT" | "BANK";
  bills: PluggyBill[];
  transactions: PluggyTransaction[];
  from: Date;
}): Promise<{ written: number; deleted: number } | null> {
  await connectMongo();
  const owner = toObjectId(input.portfolioId);
  const scope = { portfolioId: owner, accountId: input.accountId };
  const records = input.transactions.map((tx) => toStoredTransaction(tx, input.accountType));
  const session = await mongoose.startSession();
  try {
    let result: { written: number; deleted: number } | null = null;
    await session.withTransaction(async () => {
      result = null;
      const alive = await CardConnectionModel.exists({
        portfolioId: owner,
        itemId: input.itemId,
      }).session(session);
      if (!alive) return;

      const billIds = input.bills.map((bill) => bill.id);
      const goneBills = await CardBillModel.deleteMany(
        { ...scope, billId: mongoose.trusted({ $nin: billIds }) },
        { session },
      );
      if (input.bills.length > 0) {
        await CardBillModel.bulkWrite(
          input.bills.map((bill) => ({
            updateOne: {
              filter: { portfolioId: owner, billId: bill.id },
              update: {
                $set: {
                  itemId: input.itemId,
                  accountId: input.accountId,
                  dueDate: parseTradeDate(bill.dueDate),
                  closingDate: bill.closingDate ? parseTradeDate(bill.closingDate) : null,
                  totalAmount: bill.totalAmount,
                  minimumPayment: bill.minimumPayment,
                  financeCharges: bill.financeCharges,
                },
              },
              upsert: true,
            },
          })),
          { session },
        );
      }

      const stored = await CardTransactionModel.find(
        { ...scope, date: mongoose.trusted({ $gte: input.from }) },
        { pluggyId: 1, date: 1 },
      )
        .session(session)
        .lean();
      const stale = staleTransactionIds({
        stored,
        returned: new Set(records.map((record) => record.pluggyId)),
        from: input.from,
      });
      if (stale.length > 0) {
        await CardTransactionModel.deleteMany(
          { ...scope, pluggyId: mongoose.trusted({ $in: stale }) },
          { session },
        );
      }
      if (records.length > 0) {
        await CardTransactionModel.bulkWrite(
          records.map((record) => ({
            updateOne: {
              filter: { portfolioId: owner, pluggyId: record.pluggyId },
              update: {
                $set: {
                  ...record,
                  itemId: input.itemId,
                  accountId: input.accountId,
                  accountType: input.accountType,
                },
              },
              upsert: true,
            },
          })),
          { session },
        );
      }
      result = { written: records.length, deleted: stale.length + goneBills.deletedCount };
    });
    return result;
  } finally {
    await session.endSession();
  }
}

/** O que o fluxo de caixa lê: as conexões, as faturas e as transações desde `since`. */
export async function listCardData(
  portfolioId: string,
  since: Date,
): Promise<{
  connections: CardConnectionRecord[];
  accounts: CardAccount[];
  bills: CardBill[];
  transactions: CardTransaction[];
}> {
  await connectMongo();
  const owner = toObjectId(portfolioId);
  const [connections, bills, transactions] = await Promise.all([
    CardConnectionModel.find({ portfolioId: owner }).sort({ createdAt: 1 }).lean(),
    CardBillModel.find({ portfolioId: owner }).lean(),
    CardTransactionModel.find({ portfolioId: owner, date: mongoose.trusted({ $gte: since }) })
      .sort({ date: -1, _id: 1 })
      .lean(),
  ]);
  const records = connections.map(toRecord);
  return {
    connections: records,
    accounts: records.flatMap((record) => record.accounts),
    bills: bills.map((doc) => ({
      id: doc._id.toString(),
      billId: doc.billId,
      accountId: doc.accountId,
      dueDate: doc.dueDate,
      closingDate: doc.closingDate ?? null,
      totalAmount: doc.totalAmount,
      minimumPayment: doc.minimumPayment ?? null,
    })),
    transactions: transactions.map((doc) => ({
      id: doc._id.toString(),
      accountId: doc.accountId,
      accountType: doc.accountType ?? "CREDIT",
      operationType: doc.operationType ?? null,
      selfTransfer: doc.selfTransfer ?? false,
      billId: doc.billId ?? null,
      date: doc.date,
      amount: doc.amount,
      description: doc.description,
      merchantKey: doc.merchantKey ?? "",
      categoryId: doc.categoryId ?? null,
      status: doc.status,
      kind: doc.kind,
      installment:
        doc.installmentNumber && doc.totalInstallments && doc.totalInstallments > 1
          ? { number: doc.installmentNumber, total: doc.totalInstallments }
          : null,
    })),
  };
}

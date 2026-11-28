import "server-only";
import mongoose, { Schema, type Model, type Types } from "mongoose";
import type { CardAccount, CardSyncErrorCode, CardTxKind, CardTxStatus } from "../domain/types";

// O espelho da Pluggy (spec §7.2). Toda consulta filtra por portfolioId.

export interface CardConnectionDoc {
  _id: Types.ObjectId;
  portfolioId: Types.ObjectId;
  itemId: string;
  accounts: CardAccount[];
  itemStatus: string | null;
  itemUpdatedAt: Date | null;
  lastSyncStartedAt: Date | null;
  lastSyncAt: Date | null;
  lastSyncError: CardSyncErrorCode | null;
  /** O primeiro dia já lido inteiro (a primeira leitura pega 12 meses). */
  syncedFrom: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const accountSchema = new Schema<CardAccount>(
  {
    accountId: { type: String, required: true },
    type: { type: String, required: true },
    name: { type: String, required: true },
    brand: { type: String, default: null },
  },
  { _id: false },
);

const connectionSchema = new Schema<CardConnectionDoc>(
  {
    portfolioId: { type: Schema.Types.ObjectId, required: true, index: true },
    itemId: { type: String, required: true },
    accounts: { type: [accountSchema], default: [] },
    itemStatus: { type: String, default: null },
    itemUpdatedAt: { type: Date, default: null },
    lastSyncStartedAt: { type: Date, default: null },
    lastSyncAt: { type: Date, default: null },
    lastSyncError: { type: String, default: null },
    syncedFrom: { type: Date, default: null },
  },
  { timestamps: true },
);
// Um item da Pluggy pertence a uma carteira só.
connectionSchema.index({ itemId: 1 }, { unique: true });

export interface CardBillDoc {
  _id: Types.ObjectId;
  portfolioId: Types.ObjectId;
  itemId: string;
  accountId: string;
  billId: string;
  dueDate: Date;
  closingDate: Date | null;
  totalAmount: number;
  minimumPayment: number | null;
  financeCharges: number;
}

const billSchema = new Schema<CardBillDoc>(
  {
    portfolioId: { type: Schema.Types.ObjectId, required: true },
    itemId: { type: String, required: true },
    accountId: { type: String, required: true },
    billId: { type: String, required: true },
    dueDate: { type: Date, required: true },
    closingDate: { type: Date, default: null },
    totalAmount: { type: Number, required: true },
    minimumPayment: { type: Number, default: null },
    financeCharges: { type: Number, default: 0 },
  },
  { timestamps: true },
);
billSchema.index({ portfolioId: 1, billId: 1 }, { unique: true });

export interface CardTransactionDoc {
  _id: Types.ObjectId;
  portfolioId: Types.ObjectId;
  itemId: string;
  accountId: string;
  /** CREDIT (o cartão) ou BANK (a conta corrente: só Pix e boletos de saída). */
  accountType: "CREDIT" | "BANK";
  pluggyId: string;
  date: Date;
  amount: number;
  description: string;
  merchantKey: string;
  categoryId: string | null;
  status: CardTxStatus;
  kind: CardTxKind;
  billId: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  purchaseDate: Date | null;
  operationType: string | null;
  selfTransfer: boolean;
}

const transactionSchema = new Schema<CardTransactionDoc>(
  {
    portfolioId: { type: Schema.Types.ObjectId, required: true },
    itemId: { type: String, required: true },
    accountId: { type: String, required: true },
    accountType: { type: String, required: true, enum: ["CREDIT", "BANK"], default: "CREDIT" },
    pluggyId: { type: String, required: true },
    date: { type: Date, required: true },
    amount: { type: Number, required: true },
    description: { type: String, required: true },
    merchantKey: { type: String, default: "" },
    categoryId: { type: String, default: null },
    status: { type: String, required: true, enum: ["PENDING", "POSTED"] },
    kind: { type: String, required: true, enum: ["CHARGE", "PAYMENT", "REFUND"] },
    billId: { type: String, default: null },
    installmentNumber: { type: Number, default: null },
    totalInstallments: { type: Number, default: null },
    purchaseDate: { type: Date, default: null },
    operationType: { type: String, default: null },
    selfTransfer: { type: Boolean, default: false },
  },
  { timestamps: true },
);
transactionSchema.index({ portfolioId: 1, pluggyId: 1 }, { unique: true });
transactionSchema.index({ portfolioId: 1, accountId: 1, date: -1 });

const modelOf = <T>(name: string, schema: Schema<T>, collection: string): Model<T> =>
  (mongoose.models[name] as Model<T> | undefined) ?? mongoose.model<T>(name, schema, collection);

export const CardConnectionModel = modelOf("CardConnection", connectionSchema, "card_connections");
export const CardBillModel = modelOf("CardBill", billSchema, "card_bills");
export const CardTransactionModel = modelOf(
  "CardTransaction",
  transactionSchema,
  "card_transactions",
);

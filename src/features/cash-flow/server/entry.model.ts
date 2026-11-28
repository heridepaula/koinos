import "server-only";
import mongoose, { Schema, type Model, type Types } from "mongoose";
import { DESCRIPTION_MAX } from "../domain/constants";
import type { Direction, EntrySource } from "../domain/types";

/** Um lançamento do fluxo de caixa. A direção é gravada para o replay não depender da categoria. */
export interface CashFlowEntryDoc {
  _id: Types.ObjectId;
  portfolioId: Types.ObjectId;
  direction: Direction;
  category: string;
  amount: number;
  date: Date;
  description: string | null;
  recurring: boolean;
  source: EntrySource;
  turnoverOf: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const cashFlowEntrySchema = new Schema<CashFlowEntryDoc>(
  {
    portfolioId: { type: Schema.Types.ObjectId, required: true },
    direction: { type: String, required: true, enum: ["IN", "OUT"] },
    category: { type: String, required: true, maxlength: 40 },
    amount: { type: Number, required: true, min: 0.01 },
    date: { type: Date, required: true },
    description: { type: String, default: null, maxlength: DESCRIPTION_MAX },
    recurring: { type: Boolean, required: true, default: false },
    source: { type: String, required: true, enum: ["MANUAL", "TURNOVER"], default: "MANUAL" },
    turnoverOf: { type: String, default: null },
  },
  { timestamps: true },
);

cashFlowEntrySchema.index({ portfolioId: 1, date: -1 });
// Trava extra da virada (§12, decisão 8): um só aporte por mês fechado.
cashFlowEntrySchema.index(
  { portfolioId: 1, turnoverOf: 1 },
  { unique: true, partialFilterExpression: { source: "TURNOVER" } },
);

export const CashFlowEntryModel: Model<CashFlowEntryDoc> =
  (mongoose.models.CashFlowEntry as Model<CashFlowEntryDoc> | undefined) ??
  mongoose.model<CashFlowEntryDoc>("CashFlowEntry", cashFlowEntrySchema, "cash_flow_entries");

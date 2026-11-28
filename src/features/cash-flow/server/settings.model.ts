import "server-only";
import mongoose, { Schema, type Model, type Types } from "mongoose";
import { MONTH_KEY } from "../domain/constants";
import type { CashFlowSettings } from "../domain/types";

/** A configuração do fluxo de caixa, uma por carteira. */
export interface CashFlowSettingsDoc extends CashFlowSettings {
  _id: Types.ObjectId;
  portfolioId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const cashFlowSettingsSchema = new Schema<CashFlowSettingsDoc>(
  {
    portfolioId: { type: Schema.Types.ObjectId, required: true },
    startMonth: { type: String, required: true, match: MONTH_KEY },
    monthlyBudget: { type: Number, default: null, min: 0 },
    reserveStart: { type: Number, required: true, default: 0, min: 0 },
    autoCoverDeficit: { type: Boolean, required: true, default: true },
    hiddenCategories: { type: [String], default: [] },
    reviewedThrough: { type: String, default: null },
  },
  { timestamps: true },
);

cashFlowSettingsSchema.index({ portfolioId: 1 }, { unique: true });

export const CashFlowSettingsModel: Model<CashFlowSettingsDoc> =
  (mongoose.models.CashFlowSettings as Model<CashFlowSettingsDoc> | undefined) ??
  mongoose.model<CashFlowSettingsDoc>(
    "CashFlowSettings",
    cashFlowSettingsSchema,
    "cash_flow_settings",
  );

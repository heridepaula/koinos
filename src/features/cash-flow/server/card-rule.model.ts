import "server-only";
import mongoose, { Schema, type Model, type Types } from "mongoose";

/**
 * A categoria que o dono escolheu para uma compra do cartão (`TX`, a chave é o _id da transação)
 * ou para um estabelecimento (`MERCHANT`, a chave é o merchantKey). Spec cartões §6.2.
 */
export interface CashFlowCardRuleDoc {
  _id: Types.ObjectId;
  portfolioId: Types.ObjectId;
  scope: "TX" | "MERCHANT";
  key: string;
  category: string;
  createdAt: Date;
  updatedAt: Date;
}

const cardRuleSchema = new Schema<CashFlowCardRuleDoc>(
  {
    portfolioId: { type: Schema.Types.ObjectId, required: true },
    scope: { type: String, required: true, enum: ["TX", "MERCHANT"] },
    key: { type: String, required: true, maxlength: 200 },
    category: { type: String, required: true, maxlength: 40 },
  },
  { timestamps: true },
);

cardRuleSchema.index({ portfolioId: 1, scope: 1, key: 1 }, { unique: true });

export const CashFlowCardRuleModel: Model<CashFlowCardRuleDoc> =
  (mongoose.models.CashFlowCardRule as Model<CashFlowCardRuleDoc> | undefined) ??
  mongoose.model<CashFlowCardRuleDoc>("CashFlowCardRule", cardRuleSchema, "cash_flow_card_rules");

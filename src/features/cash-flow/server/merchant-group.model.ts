import "server-only";
import mongoose, { Schema, type Model, type Types } from "mongoose";
import type { MerchantGroupSource, MerchantGroupStatus } from "../domain/merchant-groups";

/**
 * Uma decisão sobre o grupo de uma loja do cartão (spec cartões §14): o dono juntou (ACCEPTED),
 * recusou (DECLINED), o Gemini sugeriu (PENDING), deixou sozinha (ALONE, `label` vazio), confirmou
 * no grupo (CHECKED) ou apontou como divergente (FLAGGED, com `reason`). `name`
 * é o nome limpo da loja; começando com "=", renomeia o grupo `name` para `label`.
 */
export interface CashFlowMerchantGroupDoc {
  _id: Types.ObjectId;
  portfolioId: Types.ObjectId;
  name: string;
  label: string;
  status: MerchantGroupStatus;
  source: MerchantGroupSource;
  /** O motivo de uma divergência apontada pelo Gemini (FLAGGED). */
  reason?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const merchantGroupSchema = new Schema<CashFlowMerchantGroupDoc>(
  {
    portfolioId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, maxlength: 80 },
    label: { type: String, default: "", maxlength: 40 },
    status: {
      type: String,
      required: true,
      enum: ["ACCEPTED", "PENDING", "DECLINED", "ALONE", "CHECKED", "FLAGGED"],
    },
    source: { type: String, required: true, enum: ["OWNER", "SIMILAR", "GEMINI"] },
    reason: { type: String, default: null, maxlength: 200 },
  },
  { timestamps: true },
);

merchantGroupSchema.index({ portfolioId: 1, name: 1, label: 1 }, { unique: true });

export const CashFlowMerchantGroupModel: Model<CashFlowMerchantGroupDoc> =
  (mongoose.models.CashFlowMerchantGroup as Model<CashFlowMerchantGroupDoc> | undefined) ??
  mongoose.model<CashFlowMerchantGroupDoc>(
    "CashFlowMerchantGroup",
    merchantGroupSchema,
    "cash_flow_merchant_groups",
  );

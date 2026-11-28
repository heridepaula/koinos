import "server-only";
import mongoose, { Schema, type Model, type Types } from "mongoose";
import { CATEGORY_GROUPS } from "../domain/categories";
import { CATEGORY_NAME_MAX } from "../domain/constants";
import { CATEGORY_ICON_KEYS, type CategoryIconKey } from "../domain/icon-keys";
import type { CategoryGroup, Direction } from "../domain/types";

/** Uma categoria própria. Nunca é apagada: arquivada, some do seletor e os lançamentos ficam. */
export interface CashFlowCategoryDoc {
  _id: Types.ObjectId;
  portfolioId: Types.ObjectId;
  direction: Direction;
  group: CategoryGroup;
  name: string;
  icon: CategoryIconKey;
  fixed: boolean;
  archived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const cashFlowCategorySchema = new Schema<CashFlowCategoryDoc>(
  {
    portfolioId: { type: Schema.Types.ObjectId, required: true },
    direction: { type: String, required: true, enum: ["IN", "OUT"] },
    group: { type: String, required: true, enum: [...CATEGORY_GROUPS] },
    name: { type: String, required: true, maxlength: CATEGORY_NAME_MAX },
    icon: { type: String, required: true, enum: [...CATEGORY_ICON_KEYS] },
    fixed: { type: Boolean, required: true, default: false },
    archived: { type: Boolean, required: true, default: false },
  },
  { timestamps: true },
);

cashFlowCategorySchema.index({ portfolioId: 1 });

export const CashFlowCategoryModel: Model<CashFlowCategoryDoc> =
  (mongoose.models.CashFlowCategory as Model<CashFlowCategoryDoc> | undefined) ??
  mongoose.model<CashFlowCategoryDoc>(
    "CashFlowCategory",
    cashFlowCategorySchema,
    "cash_flow_categories",
  );

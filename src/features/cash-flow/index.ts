// API pública pura da feature cash-flow (o fluxo de caixa, spec 2026-11-27-fluxo-de-caixa-design).
export {
  B3_CATEGORY,
  buildCategories,
  CATEGORY_GROUPS,
  CUSTOM_GROUPS,
  DEFAULT_CATEGORIES,
  GROUP_LABELS,
  GROUPS_BY_DIRECTION,
  pickableCategories,
} from "./domain/categories";
export { CATEGORY_ICON_KEYS, type CategoryIconKey } from "./domain/icon-keys";
export type { CashMonth } from "./domain/cash-month";
export type { Pacing, PaceStatus } from "./domain/pacing";
export type { FreedomSummary } from "./domain/ratios";
export type { PendingTurnover } from "./domain/turnover";
export type { RecurringSuggestion } from "./domain/recurring";
export type { CardConnectionView, CashFlowView, ConfiguredCashFlowView } from "./domain/view";
export type { CardBillView, CardItemView, CardLine } from "./domain/card-month";
export type {
  CashEntry,
  CashFlowSettings,
  CategoryDef,
  CategoryGroup,
  Direction,
} from "./domain/types";

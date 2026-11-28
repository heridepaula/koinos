// API pública pura da feature credit-cards (spec 2026-11-28-cartoes-pluggy-design.md).
export {
  billClosingDay,
  billSpending,
  previousBill,
  type BillSpending,
} from "./domain/bill-spending";
export { cardTxKind, merchantKey, saoPauloDay } from "./domain/classify";
export { canRefresh, connectionState, type ConnectionState } from "./domain/connection-state";
export type {
  CardAccount,
  CardBill,
  CardConnectionRecord,
  CardSyncErrorCode,
  CardTransaction,
  CardTxKind,
  ConnectionSync,
} from "./domain/types";

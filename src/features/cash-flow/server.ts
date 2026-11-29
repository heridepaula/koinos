// API pública de servidor da feature cash-flow.
import "server-only";

export { getCashFlowView } from "./server/cash-flow-view";
export { suggestMerchantGroups, type MerchantGroupRun } from "./server/merchant-group-suggest";

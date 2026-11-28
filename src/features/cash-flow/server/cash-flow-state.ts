import "server-only";
import type { Tenant } from "@/features/auth/server";
import type { LedgerEntry } from "@/features/transactions";
import { listDividendsOf, listTransactionsOf } from "@/features/transactions/server";
import type { CashEntry, CashFlowSettings, CategoryDef, DividendCredit } from "../domain/types";
import { findCashFlowSettings, listCashFlowEntries, listCustomCategories } from "./cash-flow-repo";

/** O que o replay precisa, lido de uma vez: a tela e as actions usam o mesmo. */
export type CashFlowState = {
  settings: CashFlowSettings | null;
  entries: CashEntry[];
  customCategories: CategoryDef[];
  dividends: DividendCredit[];
  ledger: LedgerEntry[];
};

export async function loadCashFlowState(tenant: Tenant): Promise<CashFlowState> {
  const [settings, entries, customCategories, dividends, ledger] = await Promise.all([
    findCashFlowSettings(tenant.portfolioId),
    listCashFlowEntries(tenant.portfolioId),
    listCustomCategories(tenant.portfolioId),
    listDividendsOf(tenant),
    listTransactionsOf(tenant),
  ]);
  return {
    settings,
    entries,
    customCategories,
    dividends: dividends.map((item) => ({ paidAt: item.paidAt, amount: item.amount })),
    ledger,
  };
}

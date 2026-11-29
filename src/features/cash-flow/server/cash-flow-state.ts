import "server-only";
import type { Tenant } from "@/features/auth/server";
import { cardsEnabled, listCardDataOf } from "@/features/credit-cards/server";
import type { LedgerEntry } from "@/features/transactions";
import { listDividendsOf, listTransactionsOf } from "@/features/transactions/server";
import type { CashEntry, CashFlowSettings, CategoryDef, DividendCredit } from "../domain/types";
import { cardsSince, type CardFlowInput } from "../domain/view";
import {
  findCashFlowSettings,
  listCardRules,
  listCashFlowEntries,
  listCustomCategories,
  listMerchantGroupRules,
} from "./cash-flow-repo";

/** O que o replay precisa, lido de uma vez: a tela e as actions usam o mesmo. */
export type CashFlowState = {
  settings: CashFlowSettings | null;
  entries: CashEntry[];
  customCategories: CategoryDef[];
  dividends: DividendCredit[];
  ledger: LedgerEntry[];
  /** Os cartões (spec cartões §6): só do banco, nunca da Pluggy. */
  cards: CardFlowInput;
};

export async function loadCashFlowState(tenant: Tenant): Promise<CashFlowState> {
  const [settings, entries, customCategories, dividends, ledger, rules, merchantRules] =
    await Promise.all([
      findCashFlowSettings(tenant.portfolioId),
      listCashFlowEntries(tenant.portfolioId),
      listCustomCategories(tenant.portfolioId),
      listDividendsOf(tenant),
      listTransactionsOf(tenant),
      listCardRules(tenant.portfolioId),
      listMerchantGroupRules(tenant.portfolioId),
    ]);
  const cardData = settings ? await listCardDataOf(tenant, cardsSince(settings.startMonth)) : null;
  return {
    settings,
    entries,
    customCategories,
    dividends: dividends.map((item) => ({ paidAt: item.paidAt, amount: item.amount })),
    ledger,
    cards: {
      enabled: cardsEnabled(),
      connections: cardData?.connections ?? [],
      bills: cardData?.bills ?? [],
      transactions: cardData?.transactions ?? [],
      rules,
      merchantRules,
    },
  };
}

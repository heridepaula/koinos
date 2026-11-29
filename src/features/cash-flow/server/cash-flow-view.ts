import "server-only";
import { cache } from "react";
import { getTenant } from "@/features/auth/server";
import { monthlyYieldOf } from "@/features/independence";
import { getPortfolioSnapshot } from "@/features/portfolio/server";
import { getMyDividendForecast } from "@/features/transactions/server";
import { currentMonthKey } from "@/shared/lib/time";
import { traced } from "@/shared/lib/tracing";
import { buildCashFlowView, type CashFlowView } from "../domain/view";
import { loadCashFlowState } from "./cash-flow-state";

/**
 * O fluxo de caixa do usuário logado no mês pedido (`?mes=`). Só lê: todo número sai do replay dos
 * lançamentos (spec §4). O DTO não tem `portfolioId`; os ids só identificam lançamento e categoria.
 */
export const getCashFlowView = cache(
  traced(
    "view.cash-flow",
    async (requestedMonth: string | null): Promise<CashFlowView> => {
      const tenant = await getTenant(); // chama connection(): só em tempo de requisição
      const now = new Date();
      const [state, forecast] = await Promise.all([
        loadCashFlowState(tenant),
        getMyDividendForecast(),
      ]);
      if (!state.settings) return { configured: false, currentMonth: currentMonthKey(now) };
      const input = {
        now,
        requestedMonth,
        settings: state.settings,
        entries: state.entries,
        customCategories: state.customCategories,
        dividends: state.dividends,
        cards: state.cards,
        ledger: state.ledger,
        forecastAsOf: forecast?.asOf ?? null,
        announced: forecast?.items ?? [],
        monthlyYield: null,
      };
      const view = buildCashFlowView(input);
      if (!view.needsYield) return view;
      // Só com sobra acumulada: o DY da carteira dá o custo de oportunidade (§5.6).
      const snapshot = await getPortfolioSnapshot("TODOS");
      return buildCashFlowView({
        ...input,
        monthlyYield: monthlyYieldOf(snapshot.summary.dy12m),
      });
    },
    (view) => ({
      "koinos.view.entries": view.configured ? view.entries.length : 0,
      "koinos.view.months": view.configured ? view.months.length : 0,
      "koinos.cash_flow.turnover_pending": view.configured && view.turnover !== null,
      "koinos.cash_flow.card_bills": view.configured ? view.cards.bills.length : 0,
      "koinos.cash_flow.card_connections": view.configured ? view.cardSetup.connections.length : 0,
    }),
  ),
);

---
paths:
  - "src/app/**"
  - "src/features/**"
  - "src/shared/components/**"
---

# Pages

**Pages** (`src/app/(app)`): each one renders a static header and streams a `<Suspense>` section that awaits a DAL view from `portfolio/server.ts` or `transactions/server.ts`.

- `/dashboard`: `getPortfolioSnapshot` (summary, monthly aportes, allocation, positions and the closed card), the day's movers (`DayMovers`: the top 3 gains and top 3 losses of the open positions by the session's %, `dayMovers` in `portfolio/domain/day-movers.ts`, with `MarketStatus`), plus `getEvolution` (Domain flow, item 7) and `getPeriodResults` (item 8), each in its own `<Suspense>`.
- **Class filter:** the Dashboard, `/proventos` (and its reinvestment subpage), `/encerradas` (and its IR) and `/transacoes` take `?classe=` (Geral, FIIs or Ações, default Geral) through `AssetClassControl` and `shared/lib/class-filter.ts`. Every view takes the filter and splits the ledger and the dividends by class before calling the pure code. Carteira Alvo (its own `?classe=` tabs) and Recomendações (FIIs by default, see below) use the same control for other purposes.
- `/transacoes`: `getMyTransactions`, with filters (the class one runs in the client, through `assetClass` in `TransactionRow`), pagination and the create, edit and delete actions.
- `/encerradas`: `getClosedPositionsView` (item 6): cost, proceeds and result per closed FII. Its subpage `/encerradas/ir` shows the estimated tax from the same view, and the sidebar lists it as a sub-item. The Dashboard's closed card links here, and `/dashboard/encerradas` redirects here from `next.config.ts`.
- `/proventos`: `getDividendsView` (item 4). Its subpage `/proventos/reinvestimento?mes=AAAA-MM` uses `getReinvestmentView` (item 5), and the sidebar lists it as a sub-item, like the IR under `/encerradas`.
- `/atualizacao-b3`: the client `B3ImportWizard`, which calls the preview and confirm actions (see B3 update).
- `/carteira-alvo`: the snapshot's strategy rows, one tab per class in `?classe=` (`fiis` by default, `acoes`), with `AssetClassControl includeAll={false}`. Both tabs have the same 12 columns: Ativo, Estratégia, Rank, Teto, % sugerida, Categoria, Viés, Preço atual, Margem, Peso/meta, Prioridade and remove.
  - Categoria is a select for FIIs and the read-only text "Ação" for stocks.
  - Viés (Comprar, Aguardar or empty) is in both, and Aguardar takes a FII or a stock out of the aporte.
  - Prioridade is the place in the aporte queue (the cascade for FIIs, `stockPriorities` for stocks, both with `CURRENT_ENGINE`'s options) or the reason the asset is out, the 3.1 ones included (`ABAIXO_DO_MINIMO` can't show, since the zero aporte has no minimum).
  - Edited in the table through `strategy/actions.ts`.
  - Remove works on every row, held assets included (owner's request of 2026-11-27): it keeps the document with `hidden: true`, out of the strategy and without rank, ceiling, % and bias (the category stays, for the patrimony composition), so a held asset doesn't come back as a row nor as the "na carteira, mas não na estratégia" alert. The crons' target lists skip it, and "Adicionar" brings it back.
  - In both tabs the suggested % should add up to 100%: when they don't, a panel shows what is missing or over and the fix from `suggestPercentFix` (split the rest among the assets without %, or scale the existing ones), saved in one click by `setSuggestedPercentsAction` (one class at a time). The engines rescale the % to 100% anyway, so the panel only fixes the stored numbers.
- **Larger pages have their own rule file**, which loads with that page's paths: `pages-ativos.md`, `pages-recomendacoes.md`, `pages-independencia.md`, `pages-fluxo-de-caixa.md` and `pages-imposto-de-renda.md`.

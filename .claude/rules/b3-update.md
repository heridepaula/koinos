---
paths:
  - "src/features/transactions/**"
  - "scripts/**"
  - "src/app/(app)/atualizacao-b3/**"
---

# B3 update

**B3 update (`/atualizacao-b3`):**

- The parsing and the plan are pure: `transactions/import/b3`, with `detectB3File`, the three readers (Negociação, Movimentação, Eventos) and `planB3Import`.
  - `codes.ts` holds the B3 code patterns.
  - `classify.ts` holds the classification: FIIs, Fiagros, stocks and units enter.
  - `lending.ts` holds the lending pairing.
  - `dividends.ts` holds the dividends, the "a receber" and the check by dividends.
- The diff is pure too: `import/b3/changes.ts` (`diffLedger`, `diffDividends`, `sameForecast`).
  - A stored B3 entry equal to a planned one stays, with the same `_id`. Repeats count, as a multiset.
  - The rest of what the plan replaces is deleted by id, and the rest of the plan is inserted.
  - For the preview, each deleted row is paired with the first inserted row of the same FII, type and date.
- The service is `transactions/server/b3-import.ts`.
  - It requires exactly the three statements and refuses the spreadsheet.
  - It validates the upload in memory, takes a per-portfolio lock and writes only the difference in one Mongo transaction (`applyB3Update` in `transaction-repo.ts`).
  - Re-uploading the same files writes nothing, and the preview says "Nada novo".
- `scripts/import-b3.ts` shares the plan but still takes Negociação and Movimentação (plus the optional spreadsheet). It writes through `applyTransactionChanges`, which swaps the whole period.
- "A B3 manda": inside the statements' period, the entries of FIIs and stocks are replaced by B3's, and B3-sourced entries are locked in the Transações UI.
- **A receber:** the Eventos statement's dividend rows (FII "Rendimento" and "Reembolso - Rendimento"; stock "DIVIDENDO", "JUROS SOBRE CAPITAL PRÓPRIO" and their "Reembolso - …" rows) become the snapshot in `dividend_forecasts` (one document per portfolio, `asOf` = upload day).
  - Every write replaces the whole snapshot.
  - Only a change in the items counts as new, not a later `asOf`.
  - An item whose quantity differs from the position is only a warning.
- **Dividends:**
  - The plan also extracts the dividend credits from the Movimentação statement into the `dividends` collection (`transactions/server/dividend.model.ts`):
    - Rendimento and Reembolso, of FIIs and stocks;
    - Dividendo;
    - Juros Sobre Capital Próprio (`JCP`, already net of the 15%);
    - the lending fee, from an "Empréstimo" row with a value (`ALUGUEL`), of FIIs and stocks.
  - Inside the Movimentação period they are replaced asset by asset. The scope is the assets with status OK plus the assets that only appear through dividend rows; FORA, PENDENTE and excluded assets keep what they have.
  - The write happens in the same transaction as the ledger, and only the difference is written.
- **Stocks:**
  - **Entries:** a stock uses its own code, with no family.
    - Negócios, desdobro and leilão de fração work as for FIIs.
    - A "Bonificação em Ativos" is a `BONIFICACAO` buy at the cost the company assigns. It is asked once per event (`bon:TICKER:date`, 0 allowed). The answer stays on the stored entry, so a re-upload is already answered.
    - Grupamento, an "Atualização" that differs from the position and a stock subscription receipt (…9, …10) leave the stock out (FORA).
  - **Lending:**
    - A "Transferência - Liquidação" that doesn't settle the day's trades (summed, 0 to 7 days later) is a lending out (debit) or back (credit).
    - A back closes the oldest open out of the same quantity, or else the largest smaller one.
    - Shares that come back above what went out enter as the bonificação or desdobro of the loan period. Without one, there is only a warning. Example: EGIE3, Nov 2025, 32 out and 44 back.
  - **Check by dividends:** it looks for the position up to 365 days before a stock payment (45 for FIIs). A stock month matches when any row, or the sum of the rows of the same payment, matches.
- **Conversions (incorporation, ticker change):** an "Atualização" credit with no receipt is a candidate conversion. Every FII with a position and no entry after the date is a candidate source. The source's own "Atualização" on the same day ranks first (SNFF11 → SNME11, 2026-11-23: the only two "Atualização" rows, no Resgate), then out of the catalog or a Resgate within 30 days (by quantity), else the product name in common with the destination (the manager, `MovementRow.name`) and the same catalog subtype, and a suggestion only with a clear winner (`rankConversionSources`, `import/b3/conversion.ts`; spec `2026-11-27-incorporacao-sem-resgate-design.md`). The preview always asks.
  - **Valued incorporation:** the pending item takes two optional prices from the fato relevante, the sale value per source share (`incv:`) and the destination cost per share (`incc:`). With both, the source leaves at the sale value (a realized result) and the destination enters at its cost; the pair carries `priceSource: "USUARIO"` and the next upload reuses both prices. `countsAsSale` (`transactions/domain/positions.ts`) makes such an exit a sale in closed positions, the estimated tax and the monthly apuration; an incorporation at the average price stays out. A Resgate within 30 days of a stored incorporation exit is change (a warning), not a sale.
- **Subscription prices:** a stored subscription with `priceSource` PLANILHA counts as a previous answer, like USUARIO and ESTIMADO. So uploading the full history without the spreadsheet opens no pendências.

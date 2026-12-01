---
paths:
  - "src/features/smart-buy/**"
  - "src/features/strategy/**"
  - "src/features/portfolio/**"
  - "src/features/market-data/domain/**"
  - ".claude/skills/conselho-investidores/**"
---

# Aporte engines and asset class

Moved from `CLAUDE.md`. The formula-review rule (the `conselho-investidores` skill) stays there.

## Asset class

**Asset class:** `assetClassOf` (`market-data/domain/asset-class.ts`, pure) says `FII` or `ACAO` from the brapi catalog: `stock` (stocks and units) is ACAO, and `fund` with `fii` or `fi-agro` is FII. Out of the catalog, `XXXX11` is a FII and 4 characters + 3 to 8 is a stock.

- Views get the classes from `getAssetClasses` (`market-data/server`, over the cached catalog) and pass a map into the pure code.
- Stocks have their own Carteira Alvo, with the same fields as the FIIs' (rank, ceiling, suggested %, bias, quarantine) and the category always Ação. The strategy rows, the alerts and the target-asset actions take them by class. Their buy input is `stockBuyInput`, and they have their own engine, `stockSmartBuy` (specs `2026-10-31-smart-buy-acoes-design.md` and `2026-10-31-tabelas-unificadas-design.md`).
- The `bias` (`COMPRAR`, `AGUARDAR` or null) is a field of both classes, and the target-asset actions accept it on either. `AGUARDAR` is what blocks: a FII or a stock with it gets no aporte (in the cascade's eligibility for a FII, in `stockSmartBuy` for a stock). `COMPRAR` and empty change nothing.

## Aporte engine and stocks

- **Aporte engine (Koinos 3.0, the owner's document of 2026-10-30):** recommendation logic follows it as implemented in `fii-cascade.ts` (Domain flow, item 3), on the ranking base:
  - Only buy below the ceiling price, filling assets in ranking order up to what each one asks (the gap to the target times the tensors, which can take a FII past its target).
  - Rebalance only through new money, never by selling; the change stays in cash (the leftover rule is step 2 of Domain flow, item 3).
  - The risk caps are fixed: 25% of the aporte per FII, 35% per sector and 60% per macro. On 2026-10-30 they replaced the "entrada gradual" cap (33% by default) and its "Máximo por FII" selector. The document says 20% per FII; the owner set 25% the same day.
  - Since 2026-10-31 the owner chooses the FIIs/stocks split at each aporte, on the Recomendações screen (spec `2026-10-31-smart-buy-acoes-design.md`). Stocks use the stock smart buy by margin of safety, not this cascade. The first version's class target was removed.
  - Also since 2026-10-31 (spec `2026-10-31-tabelas-unificadas-design.md`, the owner's choices): the bias Aguardar takes a FII out of the aporte, as it does a stock, and the stocks' suggested % are rescaled to 100% like the FIIs', which replaced "the rest stays in cash".
  - **Koinos 3.1** (2026-11-01, spec `2026-11-01-koinos-3-1-design.md`, the owner's choices, from the council's reports): no small orders. FIIs get a minimum per order (the fair share, aporte ÷ number of FIIs, up to 12.5% of the aporte) and a suspension brake (`PROVENTO_SUSPENSO`). The owner asked for the minimum ("evite compras pequenas") and for the lot ("o lote mínimo para ações é 100"), so stocks are bought in lots of 100 with a leftover step by lot, which replace the stock engine's "no leftover step". The idle-cash warning was declined. The rules are options of the real engines (`ENGINE_VERSIONS`), the 3.0 stays as the default without options, and the screen has no switches: it uses `CURRENT_ENGINE`. Before changing the screen's version, compare the two with the lab's `comparar`.
  - The continuous tensors replaced the Índice de Convicção of 2026-10-24 (×1.2, ×1 and ×0.5 steps). Don't bring back the old spreadsheet's IPA formula either.
- **Stocks (2026-10-30):** they enter positions, dividends, lending and the estimated tax; since 2026-10-31 they have their own Carteira Alvo and engine (see Asset class). Specs: stage 1 `2026-10-30-acoes-etapa-1-design.md`, stage 2 (the Geral/FIIs/Ações views) `2026-10-31-acoes-etapa-2-design.md`, the Carteira Alvo `2026-10-31-carteira-alvo-acoes-design.md`, and the unified tables `2026-10-31-tabelas-unificadas-design.md`, which gave the two Carteira Alvo tabs the same columns and the % panel and put FIIs and stocks in one orders table.

## The engines on the real portfolio

`.claude/skills/conselho-investidores/scripts/lab.mts` rebuilds the snapshot read-only and runs both engines (`snapshot`, `recomendar`, `projetar`, `choque`, `mes`, `comparar --a 3.0 --b 3.1`, which puts the first aporte of two versions side by side with the lens scores, and `fruicao [--periodos 24] [--retencao 25] [--ipca 4.5]`, which lives off the dividends with no aporte, reinvesting the retention). `--versao 3.0|3.1` picks the version of the other commands (default `CURRENT_ENGINE`, the screen's). Prefer it to a new throwaway script. `tsconfig.json` includes `.claude/skills/**/*.mts`, because the default globs skip dot folders, so `typecheck` covers it.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

Koinos is a single-owner dashboard for a Brazilian portfolio of FIIs (REITs) and stocks that replaced the owner's spreadsheet. The Carteira Alvo and the aporte recommendations cover FIIs and stocks. UI copy, code comments and docs are Brazilian Portuguese. Commit messages are English Conventional Commits (`feat(scope): …`).

## Commands

- `npm run dev`: dev server on :3000.
- `npm run lint`: ESLint, including the feature-boundary rules (see Architecture).
- `npm run typecheck`: runs `next typegen` and then `tsc --noEmit`.
  - In a fresh checkout, a bare `tsc` fails on `PageProps`/`LayoutProps`, because those types are generated.
- `npm run build`: needs the server env vars. Without `.env.local`, use the dummy values in `.github/workflows/ci.yml`.
- `npm run format` / `npm run format:check`: Prettier, with the Tailwind plugin.
- `npm test`: Vitest (`vitest run`) over `src/**/*.test.ts`. One file: `npx vitest run src/features/smart-buy/domain/fii-cascade.test.ts`.
- `npm run import:b3` / `npm run import:planilha`: operator scripts for loading the B3 statements or the old spreadsheet. Users update from B3 on the `/atualizacao-b3` page, with the three statements (`/transacoes/importar` redirects there from `next.config.ts`).
  - `import:b3` also writes the dividends. Run it with `--dry-run` first.
  - `--alvo` overwrites the Carteira Alvo with the spreadsheet's rank and ceiling. Only pass it when the owner asks.

**Tests:** unit tests cover only pure code: the aportes (the rules that pick them, their inputs and their explanation; the owner asked for them on 2026-10-24, and before that there was no suite, by their decision) and, since 2026-10-30, the stock rules (asset class, lending, dividend kinds and the stock tax).

- They sit next to the code (`*.test.ts`, mostly in `domain/`), import from `vitest` explicitly and need no database. `vitest.config.mts` maps the `@/` alias.
- What each test file covers is in `.claude/rules/tests.md` (loads with test files).
- Verify with `format:check`, `lint`, `typecheck`, `test` and `build`. CI runs the same checks on Node 24 and 26.
- Check behavior with throwaway scripts kept outside the repo:

  ```bash
  npx tsx --conditions=react-server --env-file=.env.local <script>
  ```

  The `react-server` condition is required because server modules import `server-only`.

  - **`@/` aliases:** a script outside the repo can't resolve them. Import the repo's `src` through absolute `file://` URLs, or copy the script into the repo root just to run it and delete it afterwards. Never commit it.
  - **Session DAL:** modules that reach it (the `server.ts` entry points, through `next/navigation`) don't run under tsx. Import the repository modules instead (`repo.ts`, `server/*-repo.ts`).
  - **The engines on the real portfolio:** `.claude/skills/conselho-investidores/scripts/lab.mts` rebuilds the snapshot read-only and runs both engines (`snapshot`, `recomendar`, `projetar`, `choque`, `mes`, `comparar --a 3.0 --b 3.1`, which puts the first aporte of two versions side by side with the lens scores, and `fruicao [--periodos 24] [--retencao 25] [--ipca 4.5]`, which lives off the dividends with no aporte, reinvesting the retention). `--versao 3.0|3.1` picks the version of the other commands (default `CURRENT_ENGINE`, the screen's). Prefer it to a new throwaway script. `tsconfig.json` includes `.claude/skills/**/*.mts`, because the default globs skip dot folders, so `typecheck` covers it.

**Database warning:** `MONGODB_URI` in `.env.local` points at the production database (`koinos`). Local dev and every script read and write real data, so use a separate database name for experiments.

## Architecture

**Layout:** a feature-module monolith.

- `src/features/{auth,transactions,market-data,strategy,portfolio,smart-buy,independence,tax-report,cash-flow,credit-cards}`.
- `src/shared`: `db`, `env`, `lib`, `ui`, `components`. `ui` is shadcn "base-nova" on Base UI, so components take a `render` prop instead of `asChild`.
- `src/app`: the `(app)` group (authenticated), `(public)/login`, and `api/{auth,cron/*,tickers,vitals}`.

**Pages, domain flow, market data, observability, B3 update and the UI gotchas** live in `.claude/rules/*.md`, each loading when you work with the matching paths. Read the one for your area before changing behavior there.

- **A new top-level page** also needs a `proxy.ts` matcher entry (see Tenancy) and an entry in `shared/components/nav-items.ts` with its `group` (`carteira`, `aporte` or `registros`, spec `2026-11-14-menus-por-prioridade-design.md`), which feeds the sidebar (one labelled group each, `navGroups`), the iPhone tab bar (only items with a `tab` label) and its "Mais" sheet (the rest, by the same groups). Subpages need neither: the matcher's `:path*` covers them, and the menus highlight the parent by prefix. A subpage that should appear in the menu goes in the item's `children`, with its own icon; its page header keeps a button back to the parent on desktop, and on phones the nav bar shows a back button (`parentOf`).

**Public entry points per feature.** `eslint.config.mjs` enforces these with `no-restricted-imports`:

- `index.ts`: pure domain, types and Zod schemas, safe on client and server.
- `ui.ts`: client components.
- `server.ts`: the server-only DAL. The owner always comes from the session.
- `actions.ts`: Server Actions.
- `repo.ts`: functions that take an explicit `portfolioId`. Only for `scripts/`; lint forbids it in `src/`.

**Import rules:**

- Inside a feature, imports are relative.
- `domain/` is pure TypeScript: no Next, React, database, env or I/O.
- `components/` may not import `server/` or db modules, not even types. Put DTO types that the UI needs in a pure module, as `transactions/import/b3/types.ts` does.

**Tenancy:**

- `Tenant` is a branded type that only `auth/server/session.ts` can create: `getTenant()` for rendering, `requireTenant()` for actions and routes.
- Every query filters by the tenant's `portfolioId`. Updates and deletes filter by `_id` and portfolio.
- DTOs sent to the client carry no internal ids.
- `src/proxy.ts` (Next 16's middleware) only does an optimistic cookie redirect. The real auth and allowlist check is in the DAL.
  - `/login` with a valid session redirects to `/dashboard` (`redirectIfSignedIn`). It checks the real session, not the cookie, so an expired cookie doesn't loop between the two.
  - Its `matcher` lists each top-level `(app)` route as `/<route>/:path*`, which also covers its subpages. Add every new top-level route there, or the page renders its shell without a session before the DAL redirects.

**Rendering:**

- `cacheComponents` and `partialPrefetching` are on. Pages render a static shell and stream session-dependent parts inside `<Suspense>`.
- `getCurrentUser` uses `'use cache: private'`.
- `getTenant` calls `connection()` before touching the database. Any new database path reached from rendering must go through `getTenant` or call `await connection()` first. Otherwise prerendering fails on the Mongo driver's internal `new Date()`.
- The DAL readers (`getMyTransactions`, `getMyDividends`, `getPortfolioSnapshot`…) are wrapped in React `cache`, so several `<Suspense>` sections of one page can call them and each query runs once per request.
- Client state that should survive a reload or a shared link lives in the URL through `nuqs`: the tables' filters, page and sort (`shared/hooks/use-sort-state.ts`), the list pages through `usePagedRows` (`pagina`/`por` in the transactions, `recebidos`/`recebidos-por` in the asset's dividends; the next lists take their own keys, like `ordens`/`ordens-por`), the dividends grouping and month (`?agrupar=&mes=`), the class (`?classe=`), the dividend kind (`?tipo=`, `DividendKindSelect`) the aporte amount (`?valor=`) and the FIIs % (`?fiis=`). The reinvestment month uses `shallow: false`, because the server reads it.

**Mutations:**

- Server Actions use `authActionClient` (next-safe-action, `auth/server/action-client.ts`) with Zod input schemas.
- Throw `ActionError` for messages the user should see. Any other error becomes a generic message.
- Call `refresh()` from `next/cache` after writing.

**Data layer:**

- One `MongoClient`, shared by Better Auth (native driver) and Mongoose, lives in `shared/db/mongo.ts`.
- `sanitizeFilter` is on, so query operators written in code must be wrapped in `mongoose.trusted(...)`.
- Sessions and the rate limit live in Redis through Better Auth's `secondaryStorage`. Values are sealed with AES-256-GCM in `auth/server/session-storage.ts`.
- **Session lifetime:** a session expires after 1 h without use (`expiresIn` 1 h, `updateAge` 5 min).
  - Server Components can't set cookies.
  - So `SessionKeepAlive` (`auth/components/session-keep-alive.tsx`) asks `/api/auth` for the session on real interaction, at most every 5 min, and that renews the cookie.
- A distributed lock is in `shared/db/lock.ts`.
- `shared/env.ts` validates the server env with t3-env. There are no `NEXT_PUBLIC_` variables.
- `ALLOWED_EMAILS` is optional.
  - Locally it restricts who can sign in.
  - In production it stays empty: access is controlled by the Google OAuth app's test users, and Google must report the e-mail as verified.

**Asset class:** `assetClassOf` (`market-data/domain/asset-class.ts`, pure) says `FII` or `ACAO` from the brapi catalog: `stock` (stocks and units) is ACAO, and `fund` with `fii` or `fi-agro` is FII. Out of the catalog, `XXXX11` is a FII and 4 characters + 3 to 8 is a stock.

- Views get the classes from `getAssetClasses` (`market-data/server`, over the cached catalog) and pass a map into the pure code.
- Stocks have their own Carteira Alvo, with the same fields as the FIIs' (rank, ceiling, suggested %, bias, quarantine) and the category always Ação. The strategy rows, the alerts and the target-asset actions take them by class. Their buy input is `stockBuyInput`, and they have their own engine, `stockSmartBuy` (specs `2026-10-31-smart-buy-acoes-design.md` and `2026-10-31-tabelas-unificadas-design.md`).
- The `bias` (`COMPRAR`, `AGUARDAR` or null) is a field of both classes, and the target-asset actions accept it on either. `AGUARDAR` is what blocks: a FII or a stock with it gets no aporte (in the cascade's eligibility for a FII, in `stockSmartBuy` for a stock). `COMPRAR` and empty change nothing.

## Product rules

- **Aporte engine (Koinos 3.0, the owner's document of 2026-10-30):** recommendation logic follows it as implemented in `fii-cascade.ts` (Domain flow, item 3), on the ranking base:
  - Only buy below the ceiling price, filling assets in ranking order up to what each one asks (the gap to the target times the tensors, which can take a FII past its target).
  - Rebalance only through new money, never by selling; the change stays in cash (the leftover rule is step 2 of Domain flow, item 3).
  - The risk caps are fixed: 25% of the aporte per FII, 35% per sector and 60% per macro. On 2026-10-30 they replaced the "entrada gradual" cap (33% by default) and its "Máximo por FII" selector. The document says 20% per FII; the owner set 25% the same day.
  - Since 2026-10-31 the owner chooses the FIIs/stocks split at each aporte, on the Recomendações screen (spec `2026-10-31-smart-buy-acoes-design.md`). Stocks use the stock smart buy by margin of safety, not this cascade. The first version's class target was removed.
  - Also since 2026-10-31 (spec `2026-10-31-tabelas-unificadas-design.md`, the owner's choices): the bias Aguardar takes a FII out of the aporte, as it does a stock, and the stocks' suggested % are rescaled to 100% like the FIIs', which replaced "the rest stays in cash".
  - **Koinos 3.1** (2026-11-01, spec `2026-11-01-koinos-3-1-design.md`, the owner's choices, from the council's reports): no small orders. FIIs get a minimum per order (the fair share, aporte ÷ number of FIIs, up to 12.5% of the aporte) and a suspension brake (`PROVENTO_SUSPENSO`). The owner asked for the minimum ("evite compras pequenas") and for the lot ("o lote mínimo para ações é 100"), so stocks are bought in lots of 100 with a leftover step by lot, which replace the stock engine's "no leftover step". The idle-cash warning was declined. The rules are options of the real engines (`ENGINE_VERSIONS`), the 3.0 stays as the default without options, and the screen has no switches: it uses `CURRENT_ENGINE`. Before changing the screen's version, compare the two with the lab's `comparar`.
  - The continuous tensors replaced the Índice de Convicção of 2026-10-24 (×1.2, ×1 and ×0.5 steps). Don't bring back the old spreadsheet's IPA formula either.
- **No B3 calls:** don't call B3 systems or endpoints. B3 offers integrations only to companies, so B3 data enters only through statements the user uploads. A P/VP feature built on B3 lookups was dropped. Its spec and plan are marked discarded.
- **Stocks (2026-10-30):** they enter positions, dividends, lending and the estimated tax; since 2026-10-31 they have their own Carteira Alvo and engine (see Asset class). Specs: stage 1 `2026-10-30-acoes-etapa-1-design.md`, stage 2 (the Geral/FIIs/Ações views) `2026-10-31-acoes-etapa-2-design.md`, the Carteira Alvo `2026-10-31-carteira-alvo-acoes-design.md`, and the unified tables `2026-10-31-tabelas-unificadas-design.md`, which gave the two Carteira Alvo tabs the same columns and the % panel and put FIIs and stocks in one orders table.
- **Dividends start at the first B3 statement (Nov 2019).** The owner decided not to estimate older ones: before that, the app only knows the prior positions of 2019-11-07, without purchase dates.
- **Read the spec first:** design specs and implementation plans per feature are in `docs/superpowers/specs` and `docs/superpowers/plans`. Read the relevant spec before changing behavior.
- **Formula reviews:** before changing an aporte formula (the cascade, the stock smart buy, the split, the weights or the reinvestment), and whenever the owner asks to evaluate one, use the `conselho-investidores` skill (`.claude/skills/`).
  - It checks the math, the edge cases and the invariants, runs the engines on the real portfolio (read-only) and reviews the formula through the lenses of Tiago Reis, Professor Baroni, Warren Buffett and Luiz Barsi.
  - It reports and doesn't change code.

## Workflow

- Specs go in `docs/superpowers/specs`.
- Checks: `format:check`, `lint`, `typecheck`, `test`, `build`.
- A visual change is opened with the Claude in Chrome tools (`mcp__claude-in-chrome__*`, the owner's choice of 2026-11-28), never the chrome-devtools MCP. Vercel MCP only when the owner asks about a deploy.
- **Hook:** `.claude/settings.json` runs ESLint on each edited file under `src` and returns only the errors. Don't run `lint` after every edit; `typecheck` and the tests run once per step.

## Gotchas

- **Client bundle:** `package.json` declares `"sideEffects": ["*.css"]`. Without it, Turbopack shipped every client component of a feature barrel (`ui.ts`) to any page that imported one name from it: Carteira Alvo got all the charts and every app page got the Google sign-in button. A module that must run on import (not `import()`) would need its own entry in that list.
  - Recharts (~150 KB gzip) only loads on demand: each card renders its plot (`*-plot.tsx`, `allocation-donut.tsx`) through `next/dynamic` with `ssr: false` and a `ChartPlaceholder` of the same height. A new chart follows the same split.
  - The Better Auth client loads only on `/login`; `SessionKeepAlive` and `signOutAndLeave` `import()` it when they need it.
  - To measure, read the `/_next/static/chunks/*.js` referenced by each `.next/server/app/<page>.html` after a build and gzip them.
- **Dates in the static shell:** a client component outside `<Suspense>` (the page header, like `NewTransactionButton`) can't call `new Date()` while rendering. That includes JSX props of a closed dialog's content, because JSX is evaluated eagerly. Compute the date in the event that opens it.
- **Mongoose models in dev:** the models are reused from `mongoose.models` across hot reloads, so a field added to a schema is silently dropped (strict mode) until the dev server restarts.
- **`cn`:** import it from `@/shared/lib/utils`, never from `"cn"`. The project's `createCn` knows the type tokens (`text-headline`…); the package's own `cn` takes them for colors and drops them next to a `text-*` color. A later class overrides a conflicting one.
- **`next.config.ts`:**
  - `turbopackFileSystemCacheForBuild` is off on purpose: Vercel's restored build cache shipped stale CSS.
  - `serverActions.bodySizeLimit` is `4mb`, for the statement uploads; Vercel caps a request at 4.5 MB.
- **Deploy:**
  - Only `main` deploys (`vercel.json`), to region `gru1`. Functions run on Node 24 at Vercel; local dev uses Node 26 (`.nvmrc`).
  - Workflow: work on a branch, fast-forward `main`, push. Every push to `main` goes to production.
  - The production domain must match `BETTER_AUTH_URL`. Pages opened on other `*.vercel.app` hosts redirect there; `/api` is exempt so the cron works.

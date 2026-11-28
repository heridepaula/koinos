# Cartões de crédito (Pluggy) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** As faturas fechadas dos cartões entram sozinhas no fluxo de caixa, no mês do fechamento e
por categoria, e o ritmo diário segue as compras do mês, com os dados lidos da Pluggy (Meu Pluggy)
em segundo plano.

**Architecture:** Feature nova `src/features/credit-cards`: o espelho da Pluggy (adaptador `fetch`,
parsers puros, três coleções, leitura agendada com a janela substituída, actions de conexão). O
`cash-flow` lê esse espelho, decide a categoria de cada compra (mapa + regras do dono), soma as
faturas fechadas no replay e as compras do mês no ritmo. Nada chama a Pluggy ao renderizar.

**Tech Stack:** Next 16 (App Router, `after()`), TypeScript, Mongoose, next-safe-action + Zod,
Redis (`withLock`), Vitest, cron-job.org.

**Spec:** `docs/superpowers/specs/2026-11-28-cartoes-pluggy-design.md` (as §§ abaixo são dela).

## Global Constraints

- Branch `feat/cartoes-pluggy`. Commit só quando o dono pedir; mensagens em inglês, Conventional
  Commits, escopos `credit-cards` e `cash-flow`, com `Co-Authored-By: Claude Opus 5.5
  <noreply@anthropic.com>`.
- Textos de tela, comentários e docs em português do Brasil.
- Toda consulta filtra por `portfolioId`; editar e excluir por `_id` e `portfolioId`; operadores do
  Mongo em `mongoose.trusted(...)`.
- `domain/` puro; `components/` não importa `server/`; entre features só `index.ts`, `ui.ts`,
  `server.ts` e `actions.ts`. DTO para o cliente sem id da Pluggy (`itemId`, `accountId`, `billId`,
  `pluggyId`): só o `_id` nosso como `id`.
- Dia de São Paulo (`todayTradeDate` do instante), guardado à meia-noite UTC; dinheiro em centavos
  inteiros no domínio (`toCents`/`fromCents` de `cash-flow/domain/money.ts`; em `credit-cards`, os
  mesmos dois helpers locais).
- Pluggy: `https://api.pluggy.ai`; chave de `POST /auth` reusada por 1 h 50; timeout 30 s; até 4
  tentativas em 5xx, 429 e erro de rede, espera 2, 4 e 8 s (ou `Retry-After`); 401, 403 e 404 sem
  nova tentativa.
- Janela: 1ª leitura desde o 1º dia de 12 meses atrás; depois desde o 1º dia de 2 meses atrás.
  Trava `cards:<itemId>` de 5 min. "Ler agora" no máximo a cada 10 min por conexão.
- Gasto da fatura: `total(B) − total(B−1) + Σ pagamentos(B)`, B−1 com vencimento 20 a 40 dias antes.
- APM: spans `cards.sync` só com contagens; nada do cartão em log, span, Gemini ou query string.
- `MONGODB_URI` é produção: o teste de ponta a ponta usa o banco `koinos_cards_test`.
- Testes importam de `vitest`; servidor com `vi.mock("server-only", () => ({}))`.

## Review Focus

1. **A Pluggy cai no meio da leitura** (502 na 2ª página): nada da conta é gravado, o status mostra
   o erro, a página segue com os dados anteriores. Teste em Task 7 (`card-sync.test.ts`).
2. **Compra às 22h do último dia do mês** (01:00Z do dia 1): conta no mês de São Paulo, no ritmo e
   na fatura. Testes em Task 1 (`saoPauloDay`) e Task 10 (`monthPurchaseLines`).
3. **Fatura que fecha no mês de início com o ciclo começado no mês anterior:** entra inteira,
   porque a view carrega as transações desde o 1º dia do mês anterior ao início. Teste em Task 12.
4. **Conexão removida durante a leitura:** a leitura não grava nada dela. Teste em Task 7.
5. **Dois cartões com fatura no mesmo mês:** as duas entram no saldo e aparecem na lista. Teste em
   Task 10.

---

### Task 1: Tipos e classificação das transações do cartão

**Files:**
- Create: `src/features/credit-cards/domain/types.ts`, `src/features/credit-cards/domain/classify.ts`
- Test: `src/features/credit-cards/domain/classify.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  - `CardTxKind = "CHARGE" | "PAYMENT" | "REFUND"`, `CardTxStatus = "PENDING" | "POSTED"`.
  - `PluggyTransaction = { id: string; date: Date; description: string; amount: number; status: CardTxStatus; operationType: string | null; categoryId: string | null; billId: string | null; installmentNumber: number | null; totalInstallments: number | null; purchaseDate: string | null }` (o `date` é o instante; `purchaseDate` é `AAAA-MM-DD`).
  - `PluggyBill = { id: string; dueDate: string; closingDate: string | null; totalAmount: number; minimumPayment: number | null; financeCharges: number }` (datas `AAAA-MM-DD`).
  - `PluggyAccount = { id: string; type: string; name: string; brand: string | null }`.
  - `PluggyItem = { id: string; status: string; executionStatus: string | null; lastUpdatedAt: Date | null }`.
  - `CardTransaction = { id: string; accountId: string; billId: string | null; date: Date; amount: number; description: string; merchantKey: string; categoryId: string | null; status: CardTxStatus; kind: CardTxKind; installment: { number: number; total: number } | null }` (o que o `cash-flow` lê; `id` é o `_id`, `date` o dia de São Paulo).
  - `CardBill = { id: string; billId: string; accountId: string; dueDate: Date; closingDate: Date | null; totalAmount: number; minimumPayment: number | null }`.
  - `CardAccount = { accountId: string; type: string; name: string; brand: string | null }`.
  - `CardSyncErrorCode = "NOT_FOUND" | "UNAUTHORIZED" | "UNAVAILABLE" | "INVALID_DATA"`.
- Produces (`classify.ts`): `cardTxKind(tx: Pick<PluggyTransaction, "amount" | "operationType" | "categoryId" | "description">): CardTxKind`, `isFutureInstallment(tx: Pick<PluggyTransaction, "status" | "installmentNumber">): boolean`, `saoPauloDay(instant: Date): Date`, `merchantKey(description: string): string`.

- [ ] **Step 1: Escrever os testes**
  - `cardTxKind`: `81.75` → CHARGE; `3.85` "IOF INTERNACIONAL" `TARIFA` → CHARGE; `-10064.62` "PAGAMENTO ON LINE" (`PAGAMENTO`, `08000000`) → PAYMENT; `-100` "Pagamento recebido" `PAGAMENTO_FATURA` → PAYMENT; `-100` "CREDITO" `05100000` → PAYMENT; `-12` "Pagto. por débito em conta" → PAYMENT; `-52.04` "SHEIN   AVITH LTDA     NOVA SE" (`PAGAMENTO`) → REFUND; `-5` "CASHBACK" `CASHBACK` `08090000` → REFUND.
  - `isFutureInstallment`: PENDING/2 → true; PENDING/1, POSTED/3, PENDING/null → false.
  - `saoPauloDay`: `2025-11-28T00:25:20.000Z` → `2025-11-27T00:00:00.000Z`; `2026-11-22T03:00:00.000Z` → `2026-11-22`; `2026-12-01T02:59:00.000Z` → `2026-11-30`.
  - `merchantKey`: "DROGASIL2807" → "DROGASIL"; "AMAZON BR              SAO" → "AMAZON BR"; "MERCADO MERCADOLIVRE   JACAR" → "MERCADO MERCADOLIVRE"; "SHEIN   SHEIN.COM      VILA" → "SHEIN"; "Padaria São João  SAO" → "PADARIA SAO JOAO"; "UBER *TRIP" → "UBER *TRIP"; "IFOOD *IFD*" → "IFOOD *IFD"; "  " → "".
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/features/credit-cards/domain/classify.test.ts`: FAIL (módulo não existe).
- [ ] **Step 3: Implementar** os tipos e as quatro funções (§5.1, §5.2, §5.5). `saoPauloDay` = `todayTradeDate(instant)`. Pagamento pela descrição: maiúsculas, sem acento (`normalize("NFD")`), `/^(PAGAMENTO|PAGTO|PGTO)\b/`.
- [ ] **Step 4: Rodar e ver passar** — o mesmo comando: PASS.

### Task 2: Parsers das respostas da Pluggy

**Files:**
- Create: `src/features/credit-cards/domain/pluggy-parse.ts`
- Test: `src/features/credit-cards/domain/pluggy-parse.test.ts`

**Interfaces:**
- Consumes: os tipos `Pluggy*` da Task 1.
- Produces: `class PluggyDataError extends Error`; `parseTransactionsPage(json: unknown): { results: PluggyTransaction[]; next: string | null; discarded: number }`; `parseBillsPage(json: unknown): { results: PluggyBill[]; page: number; totalPages: number; discarded: number }`; `parseAccounts(json: unknown): { results: PluggyAccount[]; discarded: number }`; `parseItem(json: unknown): PluggyItem`.

- [ ] **Step 1: Escrever os testes**
  - Uma transação completa (`creditCardMetadata: { billId: "b1", installmentNumber: 2, totalInstallments: 3, purchaseDate: "2026-10-22T00:00:00.000Z" }`) vira `PluggyTransaction` com `purchaseDate: "2026-10-22"`, `billId: "b1"`, `date` como `Date`.
  - `{ results: [valida, { id: "x", amount: "12" }], next: "?accountId=a&after=b" }` → 1 resultado, `discarded: 1`, `next` igual; `next: null` → `null`.
  - Sem `results` (ou `results` que não é lista) → lança `PluggyDataError`.
  - Fatura `{ id, dueDate: "2026-12-01T00:00:00", billClosingDate: "2026-11-23T00:00:00", totalAmount: 8694.51, minimumPaymentAmount: 1304.18, financeCharges: [{ amount: 3.85 }, { amount: 0.5 }] }` → `dueDate "2026-12-01"`, `closingDate "2026-11-23"`, `financeCharges 4.35`; `billClosingDate: null` → `closingDate null`; envelope `{ page: 1, totalPages: 2 }`.
  - Contas: uma `BANK` sem `creditData` (`brand: null`) e uma `CREDIT` com `creditData.brand "MASTERCARD"`.
  - Item `{ id, status: "UPDATED", executionStatus: "SUCCESS", lastUpdatedAt: "2026-11-28T12:30:02.263Z" }` → `lastUpdatedAt` `Date`; sem `id` → `PluggyDataError`.
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/features/credit-cards/domain/pluggy-parse.test.ts`.
- [ ] **Step 3: Implementar** com Zod (`safeParse` por registro: inválido é contado e descartado; envelope inválido lança). Datas da fatura: `slice(0, 10)` depois de validar `^\d{4}-\d{2}-\d{2}`.
- [ ] **Step 4: Rodar e ver passar.**

### Task 3: O gasto da fatura fechada

**Files:**
- Create: `src/features/credit-cards/domain/money.ts` (`toCents`, `fromCents`), `src/features/credit-cards/domain/bill-spending.ts`
- Test: `src/features/credit-cards/domain/bill-spending.test.ts`

**Interfaces:**
- Consumes: `CardBill`, `CardTransaction` (Task 1).
- Produces: `billClosingDay(bill: CardBill, transactions: readonly CardTransaction[]): Date`; `previousBill(bill: CardBill, bills: readonly CardBill[]): CardBill | null`; `type BillSpending = { spending: number; charges: number; refunds: number; payments: number; previousTotal: number | null; reconciled: boolean }`; `billSpending(bill: CardBill, bills: readonly CardBill[], transactions: readonly CardTransaction[]): BillSpending` (as transações podem ser de qualquer fatura; a função filtra por `billId` e `accountId`).

- [ ] **Step 1: Escrever os testes** (§5.3)
  - As três faturas reais: B1 (vence 2026-10-01, total 8.177,02), B2 (2026-11-01, 10.064,62) e B3 (2026-12-01, 8.694,51), anterior de B1 com 9.013,96. Transações de B3: compras 9.000,00 + 208,05, estorno −52,04, pagamentos −10.064,62 e −498,00 → `spending 9192.51`, `charges 9208.05`, `refunds 52.04`, `payments 10562.62`, `previousTotal 10064.62`, `reconciled true`. B2 com compras 10.049,19 e pagamentos −8.177,02 e −21,07 → `10085.69`. B1 com compras 8.919,53, estorno −443,23, pagamentos −9.013,96 e −335,78 → `8512.80`.
  - Sem fatura anterior → `spending = charges − refunds`, `reconciled false`.
  - Anterior com total > 0 e nenhum pagamento ligado a B → `charges − refunds`, `reconciled false`.
  - Anterior com total 0 e sem pagamento → `spending = total(B)`, `reconciled true`.
  - Anterior com vencimento 15 ou 45 dias antes → tratada como inexistente.
  - Rotativo: anterior 1.000,00, pagamento 300,00, compras 400,00, total(B) 1.150,00 → `spending 450.00`.
  - Uma transação de outra conta com o mesmo `billId` fica fora.
  - `billClosingDay`: com `closingDate` → ela; sem → o maior `date` das `POSTED` da fatura; sem transação → `dueDate − 7` dias.
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/features/credit-cards/domain/bill-spending.test.ts`.
- [ ] **Step 3: Implementar** em centavos; `previousBill` = a do mesmo `accountId` com vencimento de 20 a 40 dias antes, a mais próxima.
- [ ] **Step 4: Rodar e ver passar.**

### Task 4: Janela da leitura e estado da conexão

**Files:**
- Create: `src/features/credit-cards/domain/sync-window.ts`, `src/features/credit-cards/domain/connection-state.ts`
- Test: `src/features/credit-cards/domain/sync-window.test.ts`, `src/features/credit-cards/domain/connection-state.test.ts`

**Interfaces:**
- Produces: `BACKFILL_MONTHS = 12`, `LIVE_MONTHS = 2`, `REFRESH_INTERVAL_MS = 10 * 60_000`, `READING_STALE_MS = 10 * 60_000`; `syncWindowStart(input: { today: Date; syncedFrom: Date | null }): { from: Date; backfill: boolean }`; `staleTransactionIds(input: { stored: readonly { pluggyId: string; date: Date }[]; returned: ReadonlySet<string>; from: Date }): string[]`; `type ConnectionSync = { lastSyncStartedAt: Date | null; lastSyncAt: Date | null; lastSyncError: CardSyncErrorCode | null }`; `connectionState(conn: ConnectionSync, now: Date): "NEVER" | "READING" | "OK" | "ERROR"`; `canRefresh(conn: ConnectionSync, now: Date): boolean`.

- [ ] **Step 1: Escrever os testes**
  - `syncWindowStart({ today: 2026-11-28, syncedFrom: null })` → `{ from: 2025-11-01, backfill: true }`; `syncedFrom 2025-11-01` → `{ from: 2026-09-01, backfill: false }`; `syncedFrom 2026-10-15` (depois da janela viva) → `{ from: 2025-11-01, backfill: true }`.
  - `staleTransactionIds`: guardadas `a` (2026-09-01), `b` (2026-09-02), `c` (2026-10-10); voltou `c`; `from 2026-09-01` → `["b"]`.
  - `connectionState`: nunca lida → NEVER; começou há 2 min sem terminar → READING; começou há 20 min sem nunca terminar (a leitura morreu) → NEVER; começou há 2 min depois de uma leitura boa → READING; a última terminou com erro → ERROR; terminou bem → OK.
  - `canRefresh`: começou há 5 min → false; há 11 min → true; nunca → true.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** READING só quando `lastSyncStartedAt` é posterior a `lastSyncAt` (ou não há `lastSyncAt`) e tem menos de `READING_STALE_MS`.
- [ ] **Step 4: Rodar e ver passar.**

### Task 5: Variáveis de ambiente e a redação de ids nas URLs

**Files:**
- Modify: `src/shared/env.ts`, `src/shared/lib/telemetry-redaction.ts`, `.env.example`, `.env.local` (só acrescentar as duas chaves)
- Test: `src/shared/lib/telemetry-redaction.test.ts`

**Interfaces:**
- Produces: `env.PLUGGY_CLIENT_ID` (`z.uuid().optional()`), `env.PLUGGY_CLIENT_SECRET` (`z.string().min(8).optional()`); `maskIds(text: string): string` em `telemetry-redaction.ts`, aplicada nos atributos de URL e no nome do span.

- [ ] **Step 1: Escrever os testes** — `maskIds("https://api.pluggy.ai/items/c9f37d29-0154-4cc0-98ac-f7660cc3e25e")` → `"https://api.pluggy.ai/items/:id"`; `redactAttributes({ "url.full": ".../items/<uuid>?x=1" })` → `".../items/:id"`; `stripQuery("/a?b=1#c")` → `"/a"`; um texto sem UUID fica igual.
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/shared/lib/telemetry-redaction.test.ts`.
- [ ] **Step 3: Implementar** (UUID: `/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi`); o `onStart` aplica `maskIds(stripQuery(name))`. Acrescentar as variáveis em `env.ts` (com o comentário: Meu Pluggy, sem as duas a leitura fica desligada) e em `.env.example`.
- [ ] **Step 4: Rodar e ver passar.**

### Task 6: O adaptador da Pluggy

**Files:**
- Create: `src/features/credit-cards/server/pluggy-client.ts`
- Test: `src/features/credit-cards/server/pluggy-client.test.ts` (com `fetch` dublê)

**Interfaces:**
- Consumes: os parsers (Task 2), `env` (Task 5).
- Produces: `class PluggyError extends Error { code: CardSyncErrorCode; status: number | null }`; `type PluggyStats = { requests: number; retries: number; discarded: number }`; `pluggyConfigured(): boolean`; `createPluggySession(stats: PluggyStats, options?: { sleep?: (ms: number) => Promise<void> }): Promise<PluggySession>` com `PluggySession = { item(itemId: string): Promise<PluggyItem>; accounts(itemId: string): Promise<PluggyAccount[]>; bills(accountId: string): Promise<PluggyBill[]>; transactions(accountId: string, dateFrom: string): Promise<PluggyTransaction[]> }`.

- [ ] **Step 1: Escrever os testes** — 502 e depois 200 → resultado e `retries 1`; 404 → `PluggyError` `NOT_FOUND` sem nova tentativa; 401 → `UNAUTHORIZED`; quatro 503 → `UNAVAILABLE` depois de 4 chamadas; `transactions` segue `next` (duas páginas, a 2ª chamada usa o `next` como query string); `bills` lê `page=2` quando `totalPages 2`; HTML no lugar do JSON → `INVALID_DATA`; o `X-API-KEY` vem do `/auth` e o `/auth` roda uma vez para duas chamadas.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** com `fetch` (`AbortSignal.timeout(30_000)`, `cache: "no-store"`), chave em cache de módulo por 1 h 50, `Retry-After` em segundos quando vier.
- [ ] **Step 4: Rodar e ver passar.**

### Task 7: Coleções, leitura e rota do cron

**Files:**
- Create: `src/features/credit-cards/server/models.ts`, `server/card-repo.ts`, `server/card-sync.ts`, `server/card-data.ts`, `src/features/credit-cards/server.ts`, `src/features/credit-cards/index.ts`, `src/app/api/cron/cards/route.ts`
- Test: `src/features/credit-cards/server/card-sync.test.ts` (cliente, repo e trava dublês)

**Interfaces:**
- Consumes: Tasks 1–6; `withLock` (`@/shared/db/lock`), `withSpan`.
- Produces:
  - `card-repo.ts`: `listAllConnections(): Promise<{ portfolioId: string; itemId: string }[]>`; `findConnection(portfolioId, itemId)`; `markSyncStarted(portfolioId: string, itemId: string, at: Date): Promise<{ syncedFrom: Date | null } | null>` (nulo sem a conexão); `replaceAccountData(input: { portfolioId: string; itemId: string; accountId: string; bills: PluggyBill[]; transactions: PluggyTransaction[]; from: Date }): Promise<{ written: number; deleted: number } | null>` (numa transação; nulo se a conexão sumiu); `saveSyncResult(portfolioId, itemId, result: { at: Date; error: CardSyncErrorCode | null; syncedFrom?: Date; item?: PluggyItem; accounts?: CardAccount[] })`; `listCardData(portfolioId: string, since: Date): Promise<{ connections: CardConnectionRecord[]; bills: CardBill[]; transactions: CardTransaction[]; accounts: CardAccount[] }>`; `insertConnection`, `removeConnection` (Task 8).
  - `card-sync.ts`: `type SyncOutcome = "ok" | "busy" | "error" | "gone"`; `syncCardConnection(portfolioId: string, itemId: string, now?: Date): Promise<SyncOutcome>`; `syncAllCardConnections(now?: Date): Promise<SyncOutcome[]>` (uma conexão por vez).
  - `card-data.ts`: `listCardDataOf(tenant: Tenant, since: Date)` e `cardsEnabled(): boolean`.
  - `CardConnectionRecord = { id: string; label: string; accounts: CardAccount[]; itemStatus: string | null; itemUpdatedAt: Date | null } & ConnectionSync` (em `types.ts`).
  - Rota: `GET` com `cronJob("cards", ...)`, `maxDuration = 300`; responde `{ connections: n }` e roda `syncAllCardConnections` em `after()`.

- [ ] **Step 1: Escrever os testes** — sucesso: `replaceAccountData` uma vez por conta `CREDIT` (a `BANK` fica fora), com `from` da janela e sem parcela futura nas transações, e `saveSyncResult` sem erro com `syncedFrom`; 502 na 2ª página das transações (cliente lança `PluggyError UNAVAILABLE`) → nenhum `replaceAccountData`, `saveSyncResult` com `UNAVAILABLE`, desfecho `error`; trava ocupada → `busy` e nada chamado; `markSyncStarted` nulo → `gone`; `replaceAccountData` nulo (conexão removida no meio) → `gone` sem `saveSyncResult`; erro de uma conexão não impede a seguinte em `syncAllCardConnections`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** os modelos (§7.2: índices únicos `itemId`; `{ portfolioId, billId }`; `{ portfolioId, pluggyId }`; `{ portfolioId, accountId, date }`), o repo, a leitura (§7.3, span `cards.sync` com `koinos.cards.*`), `card-data.ts`, as entradas `server.ts`/`index.ts` e a rota.
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Ponta a ponta com a Pluggy real** — script fora do repo, `MONGODB_URI` com o banco `koinos_cards_test`, `npx tsx --conditions=react-server --env-file=.env.local`: grava uma conexão de teste com o item do Inter, roda `syncCardConnection` duas vezes e imprime contagens (faturas, transações, apagadas) e o gasto das três últimas faturas por `billSpending`. Esperado: 13 faturas; a de 01/12/2026 com 9.192,51; a 2ª execução não apaga nada que voltou. Apagar o banco de teste no fim.

### Task 8: Conectar, ler agora e remover

**Files:**
- Create: `src/features/credit-cards/schemas.ts`, `src/features/credit-cards/actions.ts`
- Modify: `server/card-repo.ts` (`insertConnection`, `removeConnection`)
- Test: `src/features/credit-cards/schemas.test.ts`

**Interfaces:**
- Produces: `connectCardItemSchema = z.object({ itemId: z.uuid() })` (aparado, minúsculas); `cardConnectionSchema = z.object({ id: z.string().regex(/^[0-9a-f]{24}$/) })`; `connectCardItemAction`, `refreshCardItemsAction`, `removeCardItemAction` (§7.4); `insertConnection(portfolioId, itemId): Promise<"created" | "exists">`; `removeConnection(portfolioId, id): Promise<boolean>` (conexão, faturas e transações numa transação).

- [ ] **Step 1: Escrever os testes** — UUID com espaços e maiúsculas aceito e normalizado; texto qualquer, vazio e UUID sem hífens recusados; id de 24 hex aceito, outro recusado.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** Mensagens: "A leitura dos cartões não está configurada no servidor.", "Esse item já está conectado.", "Conexão não encontrada.". `after(() => syncCardConnection(...))` e `refresh()`.
- [ ] **Step 4: Rodar e ver passar.**

### Task 9: A categoria de cada compra

**Files:**
- Create: `src/features/cash-flow/domain/card-categories.ts`
- Test: `src/features/cash-flow/domain/card-categories.test.ts`

**Interfaces:**
- Consumes: `CardTransaction` (`@/features/credit-cards`), `CategoryDef`.
- Produces: `PLUGGY_CATEGORY_MAP: Readonly<Record<string, string>>` (§6.2); `type CardRule = { scope: "TX" | "MERCHANT"; key: string; category: string }`; `isCardCategory(category: CategoryDef | undefined): boolean`; `cardCategoryOf(tx: Pick<CardTransaction, "id" | "merchantKey" | "categoryId">, rules: readonly CardRule[], categories: ReadonlyMap<string, CategoryDef>): string`.

- [ ] **Step 1: Escrever os testes** — cada um dos 130 `categoryId` da árvore de 2026-11-28 (fixture com os ids) resolve para uma chave com `isCardCategory` verdadeiro; `10000000` → `mercado`; `07020004` → `educacao`; `200300000` → `plano-saude`; `19050004` → `impostos-seguros`; `07010003` → `assinaturas`; id desconhecido `77000000` → `outros-gastos`; nulo → `outros-gastos`; a regra `TX` vence a `MERCHANT`, que vence o mapa; regra para `reinvestimento`, `cartao`, categoria arquivada ou inexistente é ignorada.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** a resolução: exato, `XXXX0000`, `XX000000`, `outros-gastos`.
- [ ] **Step 4: Rodar e ver passar.**

### Task 10: Faturas do mês e compras do mês

**Files:**
- Create: `src/features/cash-flow/domain/card-month.ts`
- Test: `src/features/cash-flow/domain/card-month.test.ts`

**Interfaces:**
- Consumes: Task 3 (`billSpending`, `billClosingDay`), Task 9, `monthKeyOfTradeDate`.
- Produces:
  - `type CardLine = { category: string; amount: number }`.
  - `type CardItemView = { id: string; day: Date; description: string; amount: number; category: string; installment: string | null; kind: "CHARGE" | "REFUND"; merchantKey: string }`.
  - `type CardBillView = { id: string; card: string; institution: string | null; closedOn: Date; dueDate: Date; spending: number; totalAmount: number; paidBefore: number; other: number; reconciled: boolean; lines: CardLine[]; items: CardItemView[] }` (`paidBefore` = `spending − totalAmount` quando positivo; `other` = gasto − Σ linhas).
  - `closedBills(input: { startMonth: string; today: Date; accounts: readonly CardAccount[]; bills: readonly CardBill[]; transactions: readonly CardTransaction[]; rules: readonly CardRule[]; categories: ReadonlyMap<string, CategoryDef> }): CardBillView[]` (fechamento ≥ 1º dia de `startMonth` e ≤ `today`, do mais novo ao mais velho).
  - `billLines(bill: CardBillView): CardLine[]` (as linhas e, se diferente de zero, `{ category: "outros-gastos", amount: other }`).
  - `monthPurchases(input: { month: string; transactions: readonly CardTransaction[]; rules: readonly CardRule[]; categories: ReadonlyMap<string, CategoryDef> }): { lines: CardLine[]; amount: number; count: number }`.

- [ ] **Step 1: Escrever os testes** — a fatura de 23/11 fica em novembro com `spending 9192.51`, `paidBefore 498.00`, `other 36.50`; a de 23/10 fica fora com `startMonth 2026-11`; fatura com fechamento depois de hoje fica fora; dois cartões com fatura em novembro → duas; `card` é o nome da conta `CREDIT` e `institution` o da `BANK` do mesmo item (ou nulo); itens só `CHARGE`/`REFUND`, parcela "2/10"; `monthPurchases` de novembro: compra de `2026-11-30` conta, de `2026-12-01` não, estorno abate, pagamento nunca, `count` só das compras.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** Linhas agrupadas por categoria, em centavos, do maior para o menor.
- [ ] **Step 4: Rodar e ver passar.**

### Task 11: A fatura no replay e o consumo pelas compras

**Files:**
- Modify: `src/features/cash-flow/domain/cash-month.ts`, `src/features/cash-flow/domain/test-support.ts`
- Test: `src/features/cash-flow/domain/cash-month.test.ts`

**Interfaces:**
- Consumes: `CardLine` (Task 10).
- Produces: `ReplayInput.cardBills?: readonly { closedOn: Date; lines: readonly CardLine[] }[]`; `CashMonth.cardBills: number` e `CashMonth.cardBillsCount: number`; `spendingOf(input: { entries: readonly CashEntry[]; lines: readonly CardLine[]; categories: ReadonlyMap<string, CategoryDef> }): { consumption: number; essentialNet: number; fixed: number }`.

- [ ] **Step 1: Escrever os testes** — uma fatura de 23/11 com Mercado 1.000 e Escola 289,70 entra em novembro: `outflows`, `consumption`, `essentialNet` e `fixedConsumption` (Escola é fixa) mudam, `totals` tem as duas categorias, `cardBills 1289.70`, `cardBillsCount 1`; uma linha negativa (estorno líquido) abate; a sobra de novembro passa para dezembro; `spendingOf` com um lançamento de Mercado e uma linha de Restaurantes soma os dois, e o reembolso do convênio abate a linha de Farmácia; a invariante das 500 histórias sorteadas com faturas sorteadas (sobra final = Σ entradas − Σ saídas + Σ reserva + Σ coberturas).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** reaproveitando o `addEntry` (uma linha é uma saída daquela categoria); `spendingOf` usa as mesmas somas.
- [ ] **Step 4: Rodar e ver passar** — e a suíte do `cash-flow` inteira: `npx vitest run src/features/cash-flow`.

### Task 12: A tela montada com os cartões

**Files:**
- Modify: `src/features/cash-flow/domain/view.ts`, `src/features/cash-flow/index.ts`
- Test: `src/features/cash-flow/domain/view.test.ts`

**Interfaces:**
- Consumes: Tasks 10–11.
- Produces: `replayCashFlow` e `buildCashFlowView` recebem `cards: { accounts: CardAccount[]; bills: CardBill[]; transactions: CardTransaction[]; rules: CardRule[] }`; `ConfiguredCashFlowView` ganha `spending: { consumption: number; fixed: number }` (pelas compras), `cards: { bills: CardBillView[]; purchases: { amount: number; count: number } | null }` e `cardSetup: { enabled: boolean; connections: CardConnectionView[] }`, com `CardConnectionView = { id: string; label: string; cards: string[]; state: "NEVER" | "READING" | "OK" | "ERROR"; lastSyncAt: Date | null; itemUpdatedAt: Date | null; error: CardSyncErrorCode | null; canRefresh: boolean }`. `cardsSince(startMonth: string): Date` (1º dia do mês anterior ao início).

- [ ] **Step 1: Escrever os testes** — o ritmo de novembro usa as compras de novembro (não a fatura de 23/11): `pacing.spent` = lançamentos + compras; o "% do teto" de outubro (fechado) usa as compras de outubro; `cards.bills` tem a fatura do mês visto; a saída do card do saldo inclui a fatura; sem cartão, o ritmo é o de antes; `cardsSince("2026-11")` → `2026-10-01`; nenhum id da Pluggy no DTO (o `id` da fatura é o `_id`).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** `purchases` só quando há conexão; `budgetUse` pelo `spending`.
- [ ] **Step 4: Rodar e ver passar.**

### Task 13: Regras do dono no servidor e a correção de categoria

**Files:**
- Create: `src/features/cash-flow/server/card-rule.model.ts`
- Modify: `server/cash-flow-repo.ts` (`listCardRules`, `saveCardRule`), `server/cash-flow-state.ts`, `server/cash-flow-view.ts`, `schemas.ts`, `actions.ts`
- Test: `src/features/cash-flow/schemas.test.ts`

**Interfaces:**
- Consumes: `listCardDataOf`, `cardsEnabled` (Task 7), `cardsSince` (Task 12).
- Produces: `cardCategoryInputSchema = z.object({ id: hex24, category: z.string().min(1).max(40), scope: z.enum(["TX", "MERCHANT"]) })`; `setCardCategoryAction`; `CashFlowState.cards`.

- [ ] **Step 1: Escrever os testes** do schema (escopo inválido, id inválido, categoria vazia).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** A action carrega a compra da carteira (`listCardDataOf`), recusa categoria que não passa em `isCardCategory` ("Escolha uma categoria de gasto."), grava a regra; com `MERCHANT`, apaga a `TX` da mesma compra; `merchantKey` vazio com `MERCHANT` grava como `TX`.
- [ ] **Step 4: Rodar e ver passar.**

### Task 14: A tela

**Files:**
- Create: `src/features/cash-flow/components/card-bill-dialog.tsx`, `components/card-category-dialog.tsx`, `components/card-connections.tsx`
- Modify: `components/entries-card.tsx`, `components/summary-cards.tsx`, `components/settings-dialog.tsx`, `components/format.ts`, `src/app/(app)/fluxo-de-caixa/page.tsx`
- Test: `src/features/cash-flow/components/format.test.ts`

**Interfaces:**
- Consumes: `ConfiguredCashFlowView` (Task 12), as actions (Tasks 8 e 13).
- Produces: `billSubtitle(bill: CardBillView): string` ("BANCO INTER · fechou em 23/11 · vence em 01/12"), `paidBeforeText(value: number): string` ("R$ 498,00 já pagos antes do fechamento"), `purchasesNote(purchases: { amount: number; count: number }): string` ("Inclui R$ 6.149,34 de compras no cartão (110). A fatura entra no saldo quando fecha."), `connectionText(conn: CardConnectionView): string` e `syncErrorText(code: CardSyncErrorCode): string`.

- [ ] **Step 1: Escrever os testes** dos textos (singular "1 compra", valores sem `Sensitive` porque o componente põe; cada código de erro tem texto).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** (§8): a linha da fatura no `EntriesCard` (depois dos proventos) abrindo `CardBillDialog`; a troca de categoria com `CategoryPicker` só com `isCardCategory` e o `Switch` "Usar também nas próximas de <estabelecimento>" (ligado; escondido sem `merchantKey`); no `SummaryCards`, "Gasto do dia a dia" e "Contas fixas" pelo `view.spending` e a nota; no `SettingsDialog`, a seção `CardConnections`. Valores sob `Sensitive`.
- [ ] **Step 4: Rodar e ver passar.**

### Task 15: Documentação e verificação final

**Files:**
- Modify: `CLAUDE.md` (feature `credit-cards`, `/fluxo-de-caixa`, testes, cron), `docs/operations/cron-job-org.md` (job `Koinos – Cartões`, `0 8,12,16,20 * * *`)

- [ ] **Step 1:** `npm run format` e `npm run format:check`: sem diferença.
- [ ] **Step 2:** `npm run lint`, `npm run typecheck`, `npm test`: sem erro.
- [ ] **Step 3:** `npm run build` (com o `.env.local`): termina.
- [ ] **Step 4:** Abrir `/fluxo-de-caixa` com o chrome-devtools MCP (desktop e 390 px): a linha da fatura, a folha da fatura e a seção de cartões no Configurar.

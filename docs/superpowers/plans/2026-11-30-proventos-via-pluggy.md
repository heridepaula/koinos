# Proventos via Pluggy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trazer os proventos creditados na corretora pela Pluggy para a coleção `dividends` entre um extrato da B3 e o seguinte, sem duplicar o que a B3 já trouxe e sem inventar quantidade.

**Architecture:** O espelho da Pluggy fica em `credit-cards` (cliente, sync e cron, como os cartões). A conversão de uma transação `INTEREST` em provento é pura, em `transactions/domain/pluggy-dividends.ts`, e usa o que o app já tem (anúncios do Fundamentus e do Yahoo, `quantityBefore` sobre o ledger). A gravação troca só as linhas `PLUGGY` da janela lida; a B3 continua mandando: um extrato substitui as linhas `PLUGGY` do seu período.

**Tech Stack:** Next.js 16, TypeScript, Mongoose, Vitest, API Pluggy (Meu Pluggy).

**Spec:** `docs/superpowers/specs/proventos_via_pluggy_technical_spec.md`, corrigida pela seção "Validação da spec" abaixo. Ler também `2026-11-28-cartoes-pluggy-design.md` (§3 e §4) e as regras `.claude/rules/b3-update.md` e `domain-flow.md` (item 4).

## Validação da spec (2026-11-30)

Conferida contra o código, o banco de produção (só leitura) e a documentação da Pluggy (Context7, `docs.pluggy.ai`). O que muda:

| # | A spec diz | O que vale |
|---|---|---|
| 1 | `src/features/proventos`, coleção `portfolio_proventos`, campos em português, "MongoDB / PostgreSQL" | Os proventos estão em `transactions` (`server/dividend.model.ts`, coleção `dividends`: `ticker`, `paidAt`, `kind`, `amount`, `quantity`, `perShare`, `source`), lidos por `portfolio/server/dividends-view.ts`. Só Mongo. Nada de feature nova. |
| 2 | Tipos `EARNING`, `DIVIDEND`, `INTEREST_ON_EQUITY`, `YIELD` | A Pluggy só tem `INTEREST` (dividendo, rendimento, JCP e cupom juntos) e `AMORTIZATION`. O tipo do Koinos vem da classe do ativo, do anúncio casado e, por último, da descrição. |
| 3 | Tipos `DIVIDENDO`, `JCP`, `RENDIMENTO`, `RESTITUICAO_CAPITAL` | O app usa `RENDIMENTO`, `REEMBOLSO`, `DIVIDENDO`, `JCP` e `ALUGUEL`. Amortização não é provento no app (mexe no custo, que o ledger não sabe): fica fora e vira aviso. `REEMBOLSO` e `ALUGUEL` só a B3 distingue. |
| 4 | Ticker por regex `[A-Z]{4}(3\|4\|5\|6\|11\|11B)` e tabela de apelidos | Numa transação de investimento, o ativo é o investimento (`/investments`: `code`/`name`), não a descrição. Regex só como reserva, com a regra do modelo (`^[A-Z0-9]{4}\d{1,2}$`) e a família `…12`–`…19` → `…11` (`fiiOf`). Sem tabela de apelidos inventada. |
| 5 | Nível 2: posição na data de pagamento | Errado: tem direito quem tinha a cota no fim da data com. A ordem certa é casar o anúncio (data com, valor por cota) e daí `quantityBefore(ledger, ticker, dia seguinte à data com)`. |
| 6 | Nível 4: `Q = 1`, `V = valor total` | Corrompe o YoC, a conferência de JCP do IR (`JCP_FORA_DA_FAIXA`) e os alertas. O modelo já aceita `quantity`/`perShare` nulos: ficam nulos com `needsReview: true`. O critério de aceite "sem nulos" cai. |
| 7 | `dedupHash` = SHA256(ticker, tipo, data, valor) | Frágil: a data da corretora pode diferir da B3 em dias e o valor pode ser de outra corretora. A idempotência é o id da transação Pluggy; a conciliação com a B3 usa a regra que o app já usa para confirmar um "a receber": mesmo ativo, tipo compatível, até 5 dias. |
| 8 | Na colisão com B3, manter a B3 e gravar o `pluggyTransactionId` | "A B3 manda" (`applyB3Update`): o extrato troca os proventos do seu período ativo a ativo. Basta a Pluggy não gravar o que a B3 já tem e o diff da B3 sempre substituir as linhas `PLUGGY` do escopo. |
| 9 | Script `scripts/test-pluggy-proventos-sandbox.ts` | `scripts/` é de operador. A sondagem é um script descartável fora do repositório (CLAUDE.md), só leitura. |
| 10 | Cron `/api/cron/daily` ou `/api/cron/proventos`; botão "Sincronizar via Pluggy" | Mesmo item Pluggy, mesmo lock e mesma janela de chamadas lentas: entra no `/api/cron/cards` e no "Ler agora" de Configurar. Na página de Proventos, só o selo de origem. |
| 11 | "Testes de integração com mocks" | O projeto testa o que é puro e já testa o espelho com cliente falso (`card-sync.test.ts`): seguir esse padrão. |

**O que não se sabe e decide se o plano segue (Task 1):** as conexões de produção são o Inter (conta e cartão) e o cartão Amazon. Não se sabe se o Meu Pluggy do Inter devolve `/investments` com as transações `INTEREST` da corretora, nem em que corretora está a custódia. Sem isso, as Tasks 2 a 6 não começam.

## Global Constraints

- Nenhuma chamada a sistemas da B3. A Pluggy não é B3, mas a B3 continua sendo a fonte de verdade dentro do período de um extrato.
- `MONGODB_URI` aponta para produção: a sondagem e qualquer script só leem.
- Nada de quantidade inventada: sem fonte, `quantity` e `perShare` ficam `null` com `needsReview: true`.
- JCP gravado líquido, como a B3 (o crédito da corretora já é líquido). Ao comparar com o valor bruto por ação do anúncio: 15% de IR até 2025 e 17,5% a partir de 2026.
- Proventos antes de nov/2019 nunca entram (decisão do dono).
- Nenhum dado da Pluggy em spans ou logs, como nos cartões.
- Datas em São Paulo, gravadas à meia-noite UTC (`paidAt`).
- Textos da tela e comentários em pt-BR; commits em inglês (Conventional Commits).

## Review Focus

1. A mesma transação lida duas vezes (cron das 8 h e das 12 h): nenhuma linha a mais. Teste na Task 4.
2. Um extrato da B3 enviado depois dos créditos da Pluggy: as linhas `PLUGGY` do período somem e ficam só as da B3, e o preview conta isso como confirmação, não como "removido". Teste na Task 5.
3. Um crédito da Pluggy de um ativo que a B3 já trouxe com 1 a 5 dias de diferença na data: não grava. Teste na Task 3.
4. JCP de ação comprada entre a data com e o pagamento: a quantidade é a da data com, não a do pagamento. Teste na Task 3.
5. Uma transação `INTEREST` de renda fixa ou fundo que não é FII nem ação (cupom, CDB): ignorada sem erro. Teste na Task 3.

---

### Task 1: Sondagem da Pluggy (gate)

**Files:**
- Create: script descartável fora do repositório, por exemplo `%TEMP%\pluggy-proventos-probe.mts` (nunca commitado)
- Modify: nenhum

- [ ] **Step 1: Pedir o ok do dono** para ler `/investments` e `/investments/{id}/transactions` das conexões de produção (só GET, as mesmas credenciais do cron).
- [ ] **Step 2: Escrever o script**, importando `createPluggyClient`/autenticação de `src/features/credit-cards/server/pluggy-client.ts` por URL `file://`, e rodar com `npx tsx --conditions=react-server --env-file=.env.local <script>`. Ele lista, por item: os investimentos (`type`, `subtype`, `code`, `name`, `quantity`) e, dos últimos 12 meses, as transações `INTEREST` e `AMORTIZATION` (`date`, `tradeDate`, `amount`, `netAmount`, `quantity`, `value`, `description`). Imprime só contagens, padrões de descrição e o casamento com a coleção `dividends` (mesmo ticker, até 5 dias, valor igual ao centavo).
- [ ] **Step 3: Registrar no fim deste plano** ("Resultado da sondagem"): há investimentos de renda variável? O `code` é o ticker? `quantity`/`value` vêm preenchidos? Quantos créditos casam com a B3, com qual diferença de data? O aluguel aparece como `INTEREST`?
- [ ] **Step 4: Decidir com o dono.** Se não houver transações `INTEREST` de FII ou ação, o plano para aqui e a spec vai para "descartada". Se a custódia estiver em outra corretora, o dono conecta o item no Meu Pluggy antes da Task 2.

### Task 2: Cliente e espelho dos investimentos

**Files:**
- Modify: `src/features/credit-cards/server/pluggy-client.ts` (parsers e dois métodos novos)
- Modify: `src/features/credit-cards/server/models.ts` (coleção `investment_transactions`)
- Modify: `src/features/credit-cards/server/card-sync.ts` e `card-repo.ts` (ler e trocar a janela)
- Test: `src/features/credit-cards/server/pluggy-client.test.ts`, `card-sync.test.ts`

**Interfaces:**
- Produces: `PluggyInvestment = { id: string; itemId: string; code: string | null; name: string; type: string; subtype: string | null }`; `PluggyInvestmentTransaction = { id: string; investmentId: string; type: "INTEREST" | "AMORTIZATION" | string; date: Date; amount: number; quantity: number | null; value: number | null; description: string | null }`; cliente: `investments(itemId): Promise<PluggyInvestment[]>`, `investmentTransactions(investmentId, dateFrom: string): Promise<PluggyInvestmentTransaction[]>`; repo: `listInvestmentIncome(portfolioId, since: Date): Promise<InvestmentIncome[]>` com `InvestmentIncome = PluggyInvestmentTransaction & { investmentCode: string | null; investmentName: string; investmentType: string }`.

- [ ] **Step 1: Testes do parser:** `parseInvestmentsPage` descarta itens sem `id` (conta em `stats.discarded`) e `parseInvestmentTransactionsPage` lê `date` em UTC, `quantity: 0` como `null` e pagina por `page`/`totalPages`.
- [ ] **Step 2: Rodar e ver falhar:** `npx vitest run src/features/credit-cards/server/pluggy-client.test.ts`.
- [ ] **Step 3: Implementar** os dois métodos no cliente, no mesmo padrão de `bills` (paginação por `page`).
- [ ] **Step 4: Teste do sync:** com um cliente falso, `syncCards` grava só as transações `INTEREST` e `AMORTIZATION` dos investimentos de renda variável e troca a janela por item na mesma transação do Mongo (`replaceAccountData`): uma transação que a Pluggy deixou de devolver some.
- [ ] **Step 5: Implementar** a leitura no `card-sync.ts`, dentro do lock `cards:<itemId>`, com a mesma janela dos cartões (12 meses na primeira leitura, depois do dia 1º de dois meses atrás).
- [ ] **Step 6: Rodar** `npx vitest run src/features/credit-cards` e `npm run typecheck`. Esperado: PASS.
- [ ] **Step 7: Commit** `feat(credit-cards): mirror the Pluggy investment income transactions`.

### Task 3: Da transação ao provento (puro)

**Files:**
- Create: `src/features/transactions/domain/pluggy-dividends.ts`
- Test: `src/features/transactions/domain/pluggy-dividends.test.ts`

**Interfaces:**
- Consumes: `InvestmentIncome` (Task 2, só o formato: o domínio declara o próprio tipo de entrada, sem importar `server/`); `quantityBefore` (`portfolio/domain/dividends.ts`, mover para `transactions/domain/positions.ts` se o lint de fronteira barrar); `AssetClass` (`market-data`).
- Produces: `pluggyDividends(input: { income: readonly PluggyIncome[]; existing: readonly DividendEntry[]; ledger: readonly LedgerEntry[]; announcements: ReadonlyMap<string, readonly Announcement[]>; classOf: (ticker: string) => AssetClass | null }): { dividends: PluggyDividend[]; skipped: { id: string; reason: PluggySkipReason }[] }`, com `PluggyDividend = DividendEntry & { externalId: string; needsReview: boolean }`, `Announcement = { comDate: Date; payDate: Date | null; perShare: number; kind: "RENDIMENTO" | "DIVIDENDO" | "JCP" }` e `PluggySkipReason = "AMORTIZACAO" | "SEM_ATIVO" | "FORA_DE_RV" | "JA_NA_B3" | "ANTES_DE_2019"`.

- [ ] **Step 1: Testes**, um por regra:
  - `ticker`: do `investmentCode`; sem ele, da descrição pela regex do modelo; `XPML12` vira `XPML11`; nada achado → `SEM_ATIVO`.
  - `kind`: FII → `RENDIMENTO`; ação com anúncio casado → o tipo do anúncio; ação sem anúncio e descrição com "JCP"/"JUROS" → `JCP`, com "DIVID" → `DIVIDENDO`, senão `DIVIDENDO` com `needsReview`.
  - casamento do anúncio: mesmo ativo, `payDate` até 5 dias do crédito, e o valor esperado (`quantityBefore(ledger, ticker, comDate + 1 dia) × perShare`, × 0,85 no JCP pago até 2025 e × 0,825 a partir de 2026) a até R$ 0,05 do crédito → `quantity` e `perShare` do anúncio, `needsReview: false`.
  - JCP de PETR4 comprado 10 cotas depois da data com: a quantidade é a da data com.
  - sem anúncio mas com `quantity`/`value` da Pluggy → usa os dois; sem nada → `quantity: null`, `perShare: null`, `needsReview: true`.
  - `JA_NA_B3`: um provento `existing` de `source` B3 do mesmo ativo, tipo igual (ou `REEMBOLSO`) e `paidAt` até 5 dias.
  - `AMORTIZATION` → `AMORTIZACAO`; investimento que não é FII nem ação → `FORA_DE_RV`; antes de 2019-11-01 → `ANTES_DE_2019`.
- [ ] **Step 2: Rodar e ver falhar:** `npx vitest run src/features/transactions/domain/pluggy-dividends.test.ts`.
- [ ] **Step 3: Implementar** `pluggyDividends`. Um anúncio casa com um crédito só (como em `dividends.ts`).
- [ ] **Step 4: Rodar:** PASS. Acrescentar a linha do arquivo em `.claude/rules/tests.md`.
- [ ] **Step 5: Commit** `feat(transactions): turn Pluggy investment income into dividends`.

### Task 4: Gravar os proventos da Pluggy

**Files:**
- Modify: `src/features/transactions/server/dividend.model.ts` (`source` aceita `"PLUGGY"`; campos `externalId: string | null` e `needsReview: boolean`; índice único parcial `{ portfolioId, externalId }` quando `externalId` existe)
- Modify: `src/features/transactions/domain/types.ts` (`DividendEntry.source?: "B3" | "PLUGGY"`, `needsReview?: boolean`)
- Modify: `src/features/transactions/server/dividend-repo.ts` (`replacePluggyDividends`)
- Create: `src/features/transactions/server/pluggy-dividends-service.ts` (lê espelho, ledger, anúncios e classes; chama Task 3; grava)
- Modify: `src/app/api/cron/cards/route.ts` e a action "Ler agora" de Configurar (chamam o serviço depois do sync)
- Test: `src/features/transactions/server/pluggy-dividends-service.test.ts` (repo e leitores falsos, como `card-sync.test.ts`)

**Interfaces:**
- Consumes: `listInvestmentIncome` (Task 2), `pluggyDividends` (Task 3).
- Produces: `replacePluggyDividends(portfolioId: string, window: { start: Date; end: Date }, dividends: readonly PluggyDividend[]): Promise<{ inserted: number; removed: number }>`; `refreshPluggyDividends(portfolioId: string, now: Date): Promise<{ inserted: number; skipped: number }>`.

- [ ] **Step 1: Teste do serviço:** rodar duas vezes com a mesma leitura grava as mesmas linhas (por `externalId`), sem duplicar; um crédito que a Pluggy deixou de devolver sai; linhas `B3` nunca são tocadas.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** `replacePluggyDividends` numa transação do Mongo: apaga as linhas `source: "PLUGGY"` da janela e insere as novas (o mesmo modo de troca dos cartões), e o serviço, sob o lock `dividends-pluggy:<portfolioId>` (`withLock`).
- [ ] **Step 4: Ligar** o serviço no cron dos cartões (dentro do `after()`, depois do sync) e no "Ler agora". Falha no serviço não derruba o sync dos cartões (log sem dados da Pluggy).
- [ ] **Step 5: Rodar** os testes, `npm run typecheck` e `npm run build` (env de `.github/workflows/ci.yml`).
- [ ] **Step 6: Commit** `feat(transactions): store Pluggy dividends between B3 statements`.

### Task 5: A B3 substitui as linhas da Pluggy

**Files:**
- Modify: `src/features/transactions/import/b3/changes.ts` (`diffDividends`)
- Modify: o preview da atualização B3 (contagem "confirmados pela B3")
- Test: `src/features/transactions/import/b3/changes.test.ts`

**Interfaces:**
- Produces: `Diff` dos proventos com `confirmed: number` (linhas `PLUGGY` do escopo que saem porque a B3 trouxe o seu).

- [ ] **Step 1: Teste:** no escopo do extrato, uma linha `PLUGGY` com a mesma assinatura de uma planejada não fica (sai e a da B3 entra), e conta em `confirmed`, não em removidos; fora do escopo, fica.
- [ ] **Step 2: Rodar e ver falhar:** `npx vitest run src/features/transactions/import/b3/changes.test.ts`.
- [ ] **Step 3: Implementar:** em `diffDividends`, uma existente com `source !== "B3"` nunca casa com uma planejada; `confirmed` conta as `PLUGGY` removidas. O preview mostra "N proventos da Pluggy confirmados pela B3" e reenviar o mesmo extrato continua "Nada novo".
- [ ] **Step 4: Rodar:** PASS, e `npm test` inteiro.
- [ ] **Step 5: Commit** `feat(transactions): let a B3 statement replace the Pluggy dividends`.

### Task 6: Tela e relatório de IR

**Files:**
- Modify: `src/features/portfolio/server/dividends-view.ts` e a linha de recebidos de `/proventos` (selo "Pluggy" e "Conferir cotas" quando `needsReview`)
- Modify: `src/features/tax-report/domain/year-dividends.ts` e `audit.ts` (aviso `PROVENTO_SEM_B3` para linhas `PLUGGY` no ano; `JCP_FORA_DA_FAIXA` pula linhas sem quantidade)
- Modify: `src/features/cash-flow/domain/categories.ts` (o nome "Proventos B3" de `B3_CATEGORY` passa a "Proventos", porque o fluxo de caixa já lê toda a coleção)
- Test: `src/features/tax-report/domain/audit.test.ts`, `src/features/portfolio/domain/dividends.test.ts`

- [ ] **Step 1: Testes:** o relatório de IR lista o aviso `PROVENTO_SEM_B3` com o ativo e o mês e não quebra sem quantidade; a conferência "a receber" confirma um item por um crédito `PLUGGY` como por um da B3 (mesma regra dos 5 dias).
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** O selo segue `DeltaChip`/badge existentes; valores em `Sensitive`.
- [ ] **Step 4: Rodar** `format:check`, `lint`, `typecheck`, `test`, `build`. Abrir `/proventos` e `/imposto-de-renda` no Claude in Chrome, desktop e celular.
- [ ] **Step 5: Atualizar a documentação:** `.claude/rules/domain-flow.md` (item 4), `b3-update.md` (o diff e o preview), `pages-fluxo-de-caixa.md` (a seção de cartões: investimentos no espelho) e a spec (estado e decisões do dono).
- [ ] **Step 6: Commit** `feat(portfolio): show the Pluggy dividends and flag them in the tax report`.

## Resultado da sondagem

Rodada em 2026-11-30, só leitura, no item do Inter (o dono confirmou que a custódia é no Inter).

- O item tem os produtos `INVESTMENTS` e `INVESTMENTS_TRANSACTIONS`: 154 investimentos (28 ações, 22 FIIs, 103 CDBs, 1 Tesouro). O `code` é o ticker para renda variável (`BTLG11`, `PETR4`), e vem também a família de subscrição (`BTLG12`, `BRCO12`).
- Transações de renda variável de 2025-12-05 a 2026-11-26: 472, quase todas `BUY`/`SELL`.
- **Proventos: só 7 transações `INTEREST`, todas JCP de ação** (BBAS3, EGIE3, PETR4), sem `quantity`, sem `value` e sem `description`. As 7 já estão na coleção `dividends` vindas da B3, com a mesma data e o mesmo valor ao centavo.
- **Nenhum rendimento de FII, nenhum dividendo de ação, nenhum reembolso e nenhum aluguel.** No mesmo período a B3 trouxe 249 rendimentos, 21 reembolsos, 79 aluguéis e 7 JCP: a Pluggy cobre 7 de 356 créditos.

**Conclusão:** o objetivo da spec (dispensar o extrato da B3 para os proventos) não é alcançável com o conector do Inter. A Pluggy não devolve o que importa (os rendimentos dos FIIs), e o que devolve a B3 já traz. As Tasks 2 a 6 não seguem. Decisão do dono pendente: marcar a spec como descartada.

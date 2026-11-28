# Fluxo de caixa Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A página `/fluxo-de-caixa`: entradas (salário PJ, proventos B3 automáticos, reembolsos,
eventuais) e saídas (reinvestimento, gastos por categoria), saldo que passa de mês em mês, ritmo
diário, reserva de emergência, virada do mês (acumular ou novo aporte) e índices de liberdade.

**Architecture:** Feature nova `src/features/cash-flow` no padrão do Koinos (`domain/` puro,
`server/` com o repo e a view, `actions.ts`, `components/`, entradas `index.ts`/`ui.ts`/`server.ts`).
Só lançamentos, categorias próprias e uma configuração são gravados; todo número sai de um replay
puro mês a mês a cada leitura (`cashFlowMonths`), como `replayLedger` faz com a B3.

**Tech Stack:** Next 16 (App Router, `cacheComponents`), React 19, TypeScript, Mongoose,
next-safe-action + Zod, nuqs, Base UI (shadcn base-nova), lucide-react 1.59, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-27-fluxo-de-caixa-design.md` (as §§ abaixo são dela).

## Global Constraints

- Branch `feat/fluxo-de-caixa`; commits em inglês, Conventional Commits, escopo `cash-flow`
  (`feat(cash-flow): …`), com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Textos de tela, comentários e docs em português do Brasil.
- Toda consulta filtra por `portfolioId` do `Tenant`; editar e excluir filtram por `_id` e
  `portfolioId`. Operadores do Mongo escritos no código vão em `mongoose.trusted(...)`.
- `domain/` é TypeScript puro (sem Next, React, banco, env ou I/O); `components/` não importa
  `server/`. Imports entre features só pelas entradas públicas (`index.ts`, `ui.ts`, `server.ts`).
- Mês e dia de São Paulo (`currentMonthKey`, `todayTradeDate` de `@/shared/lib/time`); datas de
  lançamento à meia-noite UTC do dia (`parseTradeDate`, `monthKeyOfTradeDate`).
- Dinheiro somado em centavos inteiros no domínio (`toCents`/`fromCents`); gravado em reais no
  centavo.
- Limites: valor de lançamento > 0 e ≤ R$ 10.000.000; descrição ≤ 120; nome de categoria ≤ 40;
  até 60 categorias próprias; tolerância do ritmo 10 p.p.; janela dos índices 12 meses fechados.
- Actions com `authActionClient`, `.metadata({ actionName })`, Zod, `ActionError` para mensagens e
  `refresh()` de `next/cache` depois de gravar. `traceInput: ["month"]` só na virada.
- Valores de R$ na tela sob `Sensitive`; cores só por tokens (`text-gain`, `text-loss`,
  `text-muted-foreground`, `--tile-*`); `cn` de `@/shared/lib/utils`.
- `MONGODB_URI` é o banco de produção: experimentos de repo usam outro nome de banco (Task 7).
- Testes importam de `vitest`; rodar um arquivo: `npx vitest run <caminho>`.

## Review Focus

1. **Virada do mês à noite:** às 23h30 de 30/11 em São Paulo (já 01/12 em UTC) a página ainda é
   novembro, com 1 dia restante no ritmo. Teste em Task 8 (`view.test.ts`).
2. **Centavos de ponto flutuante:** 0,10 + 0,20 de entradas e 0,30 de saída fecham em zero exato,
   sem 0,30000000000000004. Teste em Task 2.
3. **Reserva negativa:** um resgate maior que a reserva deixa a reserva negativa, a cobertura não
   passa de zero e nada vira `NaN`. Teste em Task 2.
4. **Editar a data de um lançamento:** levar para outro mês do controle vale; levar para antes do
   início ou para o futuro é recusado com a mensagem certa. Teste em Task 6 (`validate.test.ts`).
5. **Categoria escondida ou arquivada com lançamentos antigos:** o lançamento continua com nome e
   ícone, e a categoria some só do seletor de lançamento novo. Testes em Task 1
   (`pickableCategories` com `keep`) e Task 8.

---

### Task 1: Domínio base: tipos, constantes, centavos, calendário e catálogo

**Files:**
- Create: `src/features/cash-flow/domain/types.ts`, `constants.ts`, `money.ts`, `calendar.ts`,
  `icon-keys.ts`, `categories.ts`
- Test: `src/features/cash-flow/domain/calendar.test.ts`, `categories.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // types.ts
  export type Direction = "IN" | "OUT";
  export type InGroup = "trabalho" | "passiva" | "reembolso" | "eventual" | "reserva";
  export type OutGroup = "essencial" | "estilo" | "investimento" | "reserva";
  export type CategoryGroup = InGroup | OutGroup;
  export type CategoryDef = {
    key: string; name: string; direction: Direction; group: CategoryGroup; icon: CategoryIconKey;
    fixed: boolean; offsets: string | null; required: boolean; custom: boolean; hidden: boolean;
    archived: boolean; help: string | null;
  };
  export type EntrySource = "MANUAL" | "TURNOVER";
  export type CashEntry = {
    id: string; direction: Direction; category: string; amount: number; date: Date;
    description: string | null; recurring: boolean; source: EntrySource; turnoverOf: string | null;
  };
  export type CashFlowSettings = {
    startMonth: string; monthlyBudget: number | null; reserveStart: number;
    autoCoverDeficit: boolean; hiddenCategories: string[]; reviewedThrough: string | null;
  };
  export type DividendCredit = { paidAt: Date; amount: number };
  // constants.ts
  AMOUNT_MAX = 10_000_000; DESCRIPTION_MAX = 120; CATEGORY_NAME_MAX = 40;
  CUSTOM_CATEGORIES_MAX = 60; PACE_TOLERANCE = 0.1; RATIO_WINDOW = 12; CUSTOM_PREFIX = "c-";
  B3_DIVIDENDS = "proventos-b3"; MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
  REQUIRED_CATEGORIES = ["reinvestimento", "guardar-reserva", "resgate-reserva"] as const;
  // money.ts
  toCents(value: number): number; fromCents(cents: number): number;
  // calendar.ts
  daysInMonth(month: string): number;
  dayInMonth(month: string, day: number): Date;            // dia limitado ao fim do mês, 00:00 UTC
  viewMonth(requested: string | null, startMonth: string, currentMonth: string): string;
  monthOptions(startMonth: string, currentMonth: string): string[];   // do mais novo ao mais velho
  // icon-keys.ts
  CATEGORY_ICON_KEYS (as const, §6.1 + §6.2 + §6.3); type CategoryIconKey;
  // categories.ts
  DEFAULT_CATEGORIES: readonly CategoryDef[];   // §6.1 e §6.2, na ordem das tabelas
  B3_CATEGORY: CategoryDef;                      // key B3_DIVIDENDS, "Proventos B3", IN, passiva, "hand-coins"
  GROUP_LABELS: Record<CategoryGroup, string>;
  GROUPS_BY_DIRECTION: Record<Direction, readonly CategoryGroup[]>;
  CUSTOM_GROUPS: Record<Direction, readonly CategoryGroup[]>;
  buildCategories(custom: readonly CategoryDef[], hidden: readonly string[]): Map<string, CategoryDef>;
  pickableCategories(categories: ReadonlyMap<string, CategoryDef>, direction: Direction, keep?: string): CategoryDef[];
  normalizeName(name: string): string;           // minúsculas, sem acento, espaços colapsados
  ```

- [ ] **Step 1: Criar a branch**

Run: `git switch -c feat/fluxo-de-caixa`
Expected: `Switched to a new branch 'feat/fluxo-de-caixa'`

- [ ] **Step 2: Escrever os testes que falham**

`calendar.test.ts`:
```ts
expect(daysInMonth("2026-02")).toBe(28);
expect(daysInMonth("2028-02")).toBe(29);
expect(daysInMonth("2026-11")).toBe(30);
expect(dayInMonth("2026-11", 31).toISOString()).toBe("2026-11-30T00:00:00.000Z");
expect(viewMonth("2026-10", "2026-09", "2026-11")).toBe("2026-10");
expect(viewMonth("2026-08", "2026-09", "2026-11")).toBe("2026-11"); // antes do início
expect(viewMonth("2026-12", "2026-09", "2026-11")).toBe("2026-11"); // futuro
expect(viewMonth("2026-13", "2026-09", "2026-11")).toBe("2026-11"); // inválido
expect(viewMonth(null, "2026-09", "2026-11")).toBe("2026-11");
expect(monthOptions("2026-09", "2026-11")).toEqual(["2026-11", "2026-10", "2026-09"]);
```
`categories.test.ts`, um `it` por regra:
- "11 entradas e 24 saídas, chaves únicas": contagens por `direction` e `new Set(keys).size`.
- "as obrigatórias existem": cada chave de `REQUIRED_CATEGORIES` tem `required: true`; nenhuma
  outra tem.
- "todo ícone é da lista curada": `DEFAULT_CATEGORIES` e `B3_CATEGORY` com `icon` em
  `CATEGORY_ICON_KEYS`.
- "grupo compatível com o sentido": `GROUPS_BY_DIRECTION[c.direction]` contém `c.group`.
- "as contas fixas": chaves com `fixed` são exatamente `moradia, contas-casa, internet-celular,
  plano-saude, educacao, impostos-seguros, assinaturas`.
- "o reembolso do convênio abate Farmácia e consultas": `offsets === "saude"`, e `saude` é `OUT`
  `essencial`; nenhuma outra tem `offsets`.
- "esconde as pedidas, nunca as obrigatórias": `buildCategories([], ["pets", "reinvestimento"])`
  dá `pets.hidden === true` e `reinvestimento.hidden === false`.
- "o seletor": `pickableCategories(build, "OUT")[0].key === "moradia"`; sem `pets` quando
  escondida; com `pets` quando `keep = "pets"`; uma própria arquivada fica de fora; uma própria do
  grupo `estilo` vem depois de `outros-gastos`.
- "normalizeName": `normalizeName("  Pão  de Queijo ") === "pao de queijo"`.

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx vitest run src/features/cash-flow/domain`
Expected: FAIL (módulos inexistentes)

- [ ] **Step 4: Implementar os seis arquivos**

O catálogo copia as tabelas §6.1 e §6.2 (chave, nome, grupo, ícone, fixa, observação em `help`);
`GROUP_LABELS`: trabalho "Trabalho", passiva "Renda passiva", reembolso "Reembolsos", eventual
"Eventuais", reserva "Reserva", essencial "Essencial", estilo "Estilo de vida", investimento
"Investimento". `GROUPS_BY_DIRECTION`: IN `trabalho, passiva, reembolso, eventual, reserva`; OUT
`essencial, estilo, investimento, reserva`. `CUSTOM_GROUPS`: IN `trabalho, passiva, eventual`; OUT
`essencial, estilo, investimento`. `pickableCategories` ordena pelos grupos de
`GROUPS_BY_DIRECTION`, padrão na ordem do catálogo e próprias depois, por nome.

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run src/features/cash-flow/domain`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/features/cash-flow/domain
git commit -m "feat(cash-flow): add the category catalog, calendar and money helpers"
```

---

### Task 2: O replay mês a mês

**Files:**
- Create: `src/features/cash-flow/domain/cash-month.ts`
- Test: `src/features/cash-flow/domain/cash-month.test.ts`

**Interfaces:**
- Consumes: Task 1 (`CashEntry`, `CategoryDef`, `DividendCredit`, `buildCategories`, `toCents`,
  `fromCents`, `B3_DIVIDENDS`); `monthRange`, `monthKeyOfTradeDate` de `@/shared/lib/time`.
- Produces:
  ```ts
  export type CategoryTotal = { key: string; amount: number };
  export type CashMonth = {
    month: string; closed: boolean; carryIn: number;
    b3Dividends: number; b3Count: number;
    inflows: number;   // entradas fora do grupo reserva, com os proventos B3
    outflows: number;  // saídas fora do grupo reserva
    reserveIn: number; reserveOut: number; covered: number;
    result: number;    // carryIn + inflows − outflows + reserveIn − reserveOut
    carryOut: number;  // result + covered
    reserveBegin: number; reserveEnd: number;
    consumption: number; essentialNet: number; fixedConsumption: number;
    passive: number; invested: number;
    totals: CategoryTotal[];  // por categoria (B3_DIVIDENDS incluída), maior primeiro
  };
  export type ReplayInput = {
    startMonth: string; untilMonth: string; currentMonth: string;
    entries: readonly CashEntry[]; dividends: readonly DividendCredit[];
    categories: ReadonlyMap<string, CategoryDef>; reserveStart: number; autoCoverDeficit: boolean;
  };
  export function cashFlowMonths(input: ReplayInput): CashMonth[]; // startMonth..untilMonth
  ```

- [ ] **Step 1: Escrever os testes que falham**

Helpers no teste: `entry(category, amount, isoDate, patch?)` monta um `CashEntry` com a direção da
categoria; `CATS = buildCategories([], [])`; `run(patch)` chama `cashFlowMonths` com início
`2026-09`, até `2026-11`, atual `2026-11`, reserva 0, cobertura ligada.

- "a sobra passa de mês em mês, inclusive por um mês vazio": set. salario-pj 10.000 e moradia
  3.000 → set. `carryOut` 7.000; out. sem lançamento → `carryIn` 7.000 e `carryOut` 7.000; nov.
  `carryIn` 7.000.
- "proventos antes do início não contam": créditos em 2026-08-15 (100) e 2026-09-10 (50) → set.
  `b3Dividends` 50, `b3Count` 1, `inflows` 50.
- "a reserva cobre o déficit do mês fechado": reserva 5.000, set. moradia 3.000 → `result` −3.000,
  `covered` 3.000, `carryOut` 0, `reserveEnd` 2.000.
- "cobertura parcial: o resto passa negativo": reserva 1.000 → set. `covered` 1.000, `carryOut`
  −2.000; out. `carryIn` −2.000 e `reserveBegin` 0.
- "cobertura desligada": `autoCoverDeficit: false` → `covered` 0, `carryOut` −3.000, `reserveEnd`
  5.000.
- "mês aberto nunca é coberto": atual `2026-09`, até `2026-09`, moradia 3.000, reserva 5.000 →
  `closed` false, `covered` 0, `carryOut` −3.000.
- "guardar e resgatar mexem na reserva, não nas entradas e saídas": salario-pj 10.000,
  guardar-reserva 2.000, resgate-reserva 500, reserva 1.000 → `inflows` 10.000, `outflows` 0,
  `reserveOut` 2.000, `reserveIn` 500, `result` 8.500, `reserveEnd` 2.500.
- "resgate maior que a reserva" (Review Focus 3): reserva 100, resgate-reserva 300, moradia 1.000
  → `result` −700, `covered` 0, `carryOut` −700, `reserveEnd` −200; nenhum campo `NaN`.
- "o reembolso abate a saúde no consumo, não no saldo": saude 500, reembolso-convenio 350, mercado
  1.000 → `inflows` 350, `outflows` 1.500, `consumption` 1.150, `essentialNet` 1.150.
- "investimento e reserva não são consumo": reinvestimento 5.000, guardar-reserva 1.000, lazer 200
  → `consumption` 200, `invested` 5.000.
- "contas fixas à parte": moradia 3.000, mercado 800 → `fixedConsumption` 3.000, `consumption`
  3.800.
- "renda passiva": proventos 400 em set. e aluguel-recebido 1.500 → `passive` 1.900.
- "centavos exatos" (Review Focus 2): outras-entradas 0,1 e 0,2, outros-gastos 0,3 → `inflows`
  `toBe(0.3)`, `result` `toBe(0)`.
- "lançamento atrasado refaz a corrente": com lazer 500 datado 2026-10-20 a mais, nov. `carryIn`
  cai 500.
- "categoria que não existe cai pelo sentido": `{ category: "c-ausente", direction: "OUT" }` 100 →
  `outflows` 100 e `consumption` 100 (vale como estilo de vida); com `IN`, vale como eventual.
- "totais por categoria": `totals` traz `{ key: "proventos-b3", amount }` e as categorias do mês,
  do maior para o menor.
- "invariantes em 500 históricos sorteados": mulberry32 (o de `independence/domain/plan.test.ts`)
  com semente fixa; início sorteado, 1 a 18 meses, atual no último ou depois, lançamentos de
  categorias padrão sorteadas (reserva incluída), proventos sorteados, reserva inicial e cobertura
  sorteadas. Para cada mês: `carryOut === round2(carryIn + inflows − outflows + reserveIn −
  reserveOut + covered)`; `covered >= 0`; `covered === 0` quando aberto;
  `covered <= max(0, reserveBegin + reserveOut − reserveIn)`; `reserveEnd === round2(reserveBegin
  + reserveOut − reserveIn − covered)`; `carryIn` do mês seguinte `===` `carryOut`. No fim:
  `carryOut + reserveEnd === round2(reserveStart + Σ inflows − Σ outflows)`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/features/cash-flow/domain/cash-month.test.ts`
Expected: FAIL (`cashFlowMonths` inexistente)

- [ ] **Step 3: Implementar `cashFlowMonths(input: ReplayInput): CashMonth[]`**

Regras da spec §5.2 e §5.3, tudo em centavos. Lançamento ou provento fora de
`[startMonth, untilMonth]` é ignorado. Categoria ausente: entrada como `eventual`, saída como
`estilo`. O `offsets` de uma entrada desconta do grupo da categoria-alvo no consumo e no essencial
líquido; os dois com piso 0. `closed = month < currentMonth`. Cobertura:
`min(−result, max(0, reserveBegin + reserveOut − reserveIn))`, só fechado, só com a cobertura
ligada e `result < 0`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/features/cash-flow/domain/cash-month.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/features/cash-flow/domain/cash-month.ts src/features/cash-flow/domain/cash-month.test.ts
git commit -m "feat(cash-flow): replay the months with carryover and reserve cover"
```

---

### Task 3: Ritmo diário

**Files:**
- Create: `src/features/cash-flow/domain/pacing.ts`
- Test: `src/features/cash-flow/domain/pacing.test.ts`

**Interfaces:**
- Consumes: Task 1 (`PACE_TOLERANCE`, `toCents`, `fromCents`).
- Produces:
  ```ts
  export type PaceStatus = "HEALTHY" | "WARNING" | "EXCEEDED";
  export type Pacing = {
    available: number; spent: number; fixed: number; remaining: number; daysLeft: number;
    dailyTarget: number; percentSpent: number | null; expected: number | null; status: PaceStatus;
  };
  export function dailyPacing(input: {
    budget: number | null; carryIn: number; consumption: number; fixedConsumption: number;
    day: number; daysInMonth: number;
  }): Pacing | null;
  export function budgetUse(budget: number | null, consumption: number): number | null;
  ```

- [ ] **Step 1: Escrever os testes que falham**

- "início do mês" (spec 1): teto 3.000, sobra 0, consumo 0, dia 1 de 30 → `dailyTarget` 100,
  `remaining` 3.000, `HEALTHY`.
- "a sobra soma ao teto" (spec 2): teto 3.000, sobra 500, consumo 500, dia 16 de 30 → `available`
  3.500, `remaining` 3.000, `daysLeft` 15, `dailyTarget` 200, `HEALTHY`.
- "estourado" (spec 3): teto 2.000, consumo 2.500, dia 10 → `remaining` −500, `dailyTarget` 0,
  `EXCEEDED`.
- "sem teto, sem ritmo": teto `null` → `null`; teto 0 → `null`.
- "restante zero é estourado": teto 1.000, consumo 1.000 → `EXCEEDED`, `dailyTarget` 0.
- "disponível negativo pela sobra": teto 1.000, sobra −1.500 → `available` −500, `EXCEEDED`,
  `percentSpent` `null`.
- "aluguel no dia 1 não acusa Atenção": teto 6.000, consumo 3.000, fixas 3.000, dia 2 de 30 →
  `HEALTHY` (`expected` ≈ 0,5333); o mesmo com fixas 0 → `WARNING`.
- "Atenção no ritmo linear": teto 3.000, consumo 1.500, fixas 0, dia 10 de 30 → `WARNING`.
- "meta diária para baixo no centavo": teto 100, dia 1 de 30 → 3,33; restante 10 com 3 dias → 3,33.
- "budgetUse": `budgetUse(1000, 920) === 0.92`; `budgetUse(null, 5) === null`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/features/cash-flow/domain/pacing.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar `dailyPacing` e `budgetUse`**

Spec §5.5: teto nulo ou ≤ 0 → `null`; `available = budget + carryIn`; `remaining = available −
consumption`; `daysLeft = max(1, D − d + 1)`; `dailyTarget = floor(cents(remaining) / daysLeft)`
em centavos quando `remaining > 0`; `EXCEEDED` com `remaining ≤ 0` ou `available ≤ 0`;
`expected = (fixed + (available − fixed) × d ÷ D) ÷ available`; `WARNING` quando
`consumption ÷ available > expected + PACE_TOLERANCE`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/features/cash-flow/domain/pacing.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/features/cash-flow/domain/pacing.ts src/features/cash-flow/domain/pacing.test.ts
git commit -m "feat(cash-flow): add the daily pacing with fixed bills"
```

---

### Task 4: Índices de liberdade, poupança e custo de oportunidade

**Files:**
- Create: `src/features/cash-flow/domain/ratios.ts`
- Test: `src/features/cash-flow/domain/ratios.test.ts`

**Interfaces:**
- Consumes: Task 2 (`CashMonth`), Task 1 (`RATIO_WINDOW`).
- Produces:
  ```ts
  export type FreedomSummary = {
    windowMonths: number; usesMonth: boolean;
    freedom: number | null; essentialCovered: number | null; savingsRate: number | null;
    monthFreedom: number | null; monthCapacity: number; reserveMonths: number | null;
  };
  export function freedomSummary(months: readonly CashMonth[], viewed: CashMonth): FreedomSummary;
  export function opportunityCost(amount: number, monthlyYield: number): number;
  ```

- [ ] **Step 1: Escrever os testes que falham**

Helper `monthOf(patch)` com todos os campos de `CashMonth` zerados.
- "nulo sem consumo": passiva 100, consumo 0 → `freedom` `null`, `monthFreedom` `null`.
- "somas de 12 meses, não média de razões": fechados (100/1.000) e (900/1.000) e o atual aberto →
  `freedom` 0,5, `windowMonths` 2, `usesMonth` false.
- "a janela para em 12": 14 fechados, os 2 mais velhos com passiva 10.000 → `windowMonths` 12 e
  eles fora da soma.
- "mês passado visto inclui ele mesmo": vendo um mês fechado, a janela termina nele.
- "sem mês fechado usa o mês": só o atual → `usesMonth` true, `freedom` = a do mês.
- "essencial coberto e taxa de poupança": passiva 2.000, essencial líquido 4.000, entradas 10.000,
  consumo 6.000 → `essentialCovered` 0,5, `savingsRate` 0,4, `monthCapacity` 4.000.
- "meses de reserva": `reserveEnd` 12.000 e essencial médio 4.000 → 3; reserva negativa → 0; sem
  essencial → `null`.
- "custo de oportunidade": `opportunityCost(3450, 0.0118) === 40.71`; `(−100, 0.01) === 0`;
  `(0, 0.01) === 0`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/features/cash-flow/domain/ratios.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar `freedomSummary` e `opportunityCost`**

Spec §5.6. Janela: os até 12 meses `closed` com `month ≤ viewed.month`, os mais novos; vazia →
usa `viewed`. Razões com denominador ≤ 0 são `null`. `savingsRate = Σ(inflows − consumption) ÷
Σ inflows`. `reserveMonths = max(0, viewed.reserveEnd) ÷ média do essencial líquido`.
`opportunityCost` no centavo, 0 para valor ≤ 0.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/features/cash-flow/domain/ratios.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/features/cash-flow/domain/ratios.ts src/features/cash-flow/domain/ratios.test.ts
git commit -m "feat(cash-flow): add the freedom ratios, savings rate and opportunity cost"
```

---

### Task 5: Virada e fixos do mês passado

**Files:**
- Create: `src/features/cash-flow/domain/turnover.ts`, `recurring.ts`
- Test: `src/features/cash-flow/domain/turnover.test.ts`, `recurring.test.ts`

**Interfaces:**
- Consumes: Task 2 (`CashMonth`), Task 1 (`CashEntry`, `Direction`, `dayInMonth`,
  `normalizeName`); `addMonths`, `monthKeyOfTradeDate` de `@/shared/lib/time`.
- Produces:
  ```ts
  export type PendingTurnover = {
    month: string; kind: "SURPLUS" | "DEFICIT";
    result: number; covered: number; carryOut: number; uncovered: number;
  };
  export function pendingTurnover(input: {
    months: readonly CashMonth[]; currentMonth: string; startMonth: string;
    reviewedThrough: string | null;
  }): PendingTurnover | null;
  export function maxTurnoverAporte(pending: PendingTurnover): number;
  export type RecurringSuggestion = {
    category: string; direction: Direction; amount: number; description: string | null; date: Date;
  };
  export function recurringSuggestions(input: {
    previous: readonly CashEntry[]; current: readonly CashEntry[]; month: string; today: Date;
  }): RecurringSuggestion[];
  ```

- [ ] **Step 1: Escrever os testes que falham**

`turnover.test.ts`:
- "sobra do mês anterior pede virada": set. fechado com `carryOut` 3.450, atual out. →
  `{ month: "2026-09", kind: "SURPLUS", carryOut: 3450 }`.
- "revisado não pede": `reviewedThrough: "2026-09"` → `null`.
- "antes do início não pede": início e atual `2026-10` → `null`.
- "déficit coberto": `result` −800, `covered` 800, `carryOut` 0 → `DEFICIT`, `uncovered` 0.
- "déficit parcial": `result` −800, `covered` 300, `carryOut` −500 → `uncovered` 500.
- "zero não pede": `result` 0, `covered` 0, `carryOut` 0 → `null`.
- "só o mês anterior": `reviewedThrough: "2026-08"`, atual nov. → `month` `"2026-10"`.
- "valor máximo do novo aporte": `maxTurnoverAporte` da sobra 3.450 → 3.450; de um déficit → 0.

`recurring.test.ts` (hoje em São Paulo como data de negócio):
- "o dia 31 vira 30 em novembro": moradia recorrente em 2026-10-31, hoje 2026-11-30 → data
  `2026-11-30`.
- "o dia que ainda não chegou espera": salario-pj recorrente em 2026-10-10; hoje 2026-11-05 → `[]`;
  hoje 2026-11-10 → uma sugestão.
- "já lançado não repete, mesmo com outro valor": anterior salario-pj 10.000 "Cliente X"; atual
  salario-pj 11.000 "cliente x " → `[]`.
- "descrições vazias contam como iguais": anterior moradia sem descrição; atual moradia com `""`
  → `[]`.
- "não recorrente não sugere": `recurring: false` → `[]`.
- "copia categoria, sentido, valor e descrição": salario-pj 10.000 "Cliente X" → sugestão com os
  mesmos campos.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/features/cash-flow/domain/turnover.test.ts src/features/cash-flow/domain/recurring.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar**

`pendingTurnover`: spec §5.4 e as decisões 3 da §12 (zero não pede). `recurringSuggestions`: spec
§5.8 e decisão 4 da §12 (iguais = mesma categoria e `normalizeName` da descrição, vazia = vazia;
data = `dayInMonth(month, dia do anterior)`, sugerida só se `≤ today`).

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/features/cash-flow/domain/turnover.test.ts src/features/cash-flow/domain/recurring.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/features/cash-flow/domain/turnover.* src/features/cash-flow/domain/recurring.*
git commit -m "feat(cash-flow): add the month turnover and the recurring suggestions"
```

---

### Task 6: Schemas e validações

**Files:**
- Create: `src/features/cash-flow/schemas.ts`, `src/features/cash-flow/domain/validate.ts`
- Test: `src/features/cash-flow/schemas.test.ts`, `src/features/cash-flow/domain/validate.test.ts`

**Interfaces:**
- Consumes: Task 1 (constantes, `CATEGORY_ICON_KEYS`, `CUSTOM_GROUPS`, `normalizeName`,
  `CategoryDef`); `formatMonth` de `@/shared/lib/format`.
- Produces:
  ```ts
  // schemas.ts (Zod)
  entryInputSchema: { id?: string(24 hex); category: string; amount: number; date: "AAAA-MM-DD";
    description: string | null; recurring: boolean }
  deleteEntrySchema: { id: string(24 hex) }
  settingsInputSchema: { startMonth: string; monthlyBudget: number | null; reserveStart: number;
    autoCoverDeficit: boolean; hiddenCategories: string[] }
  categoryInputSchema: { id?: string("c-" + 24 hex); name: string; direction: Direction;
    group: CategoryGroup; icon: CategoryIconKey; fixed: boolean; archived: boolean }
  turnoverInputSchema: { month: string; choice: "ACUMULAR" | "NOVO_APORTE" | "ENTENDI"; amount?: number }
  launchRecurringSchema: { month: string }
  // domain/validate.ts — devolvem a mensagem para o dono ou null
  entryProblem(input: { category: CategoryDef | undefined; keepCategory: string | null;
    date: Date; startMonth: string; today: Date }): string | null;
  startMonthProblem(startMonth: string, earliestEntryMonth: string | null, currentMonth: string): string | null;
  categoryProblem(input: { id: string | null; name: string; direction: Direction;
    categories: ReadonlyMap<string, CategoryDef>; customCount: number;
    entriesOfCategory: number }): string | null;
  ```

- [ ] **Step 1: Escrever os testes que falham**

`schemas.test.ts`:
- valor: 0, −1 e 0,004 recusados ("O valor precisa ser maior que zero"); 12,3456 vira 12,35;
  10.000.001 recusado ("Valor alto demais").
- descrição: 121 caracteres recusada; `"   "` vira `null`.
- data: `"2026-02-30"` recusada; `"2026-11-27"` aceita.
- configuração: teto 0 vira `null`; reserva −1 recusada; `startMonth "2026-13"` recusado.
- categoria própria: grupo `reembolso` com `IN` recusado; `fixed: true` com `IN` recusado; ícone
  `"x"` recusado; nome vazio recusado.
- virada: `NOVO_APORTE` sem `amount` recusado; `ACUMULAR` sem `amount` aceito.

`validate.test.ts` (hoje 2026-11-27, início `2026-11`):
- "data futura" → "A data não pode ser depois de hoje."
- "antes do início" (Review Focus 4): 2026-10-31 → mensagem com "O controle começa em" e
  `formatMonth("2026-11")`.
- "outro mês dentro do controle vale": início `2026-09`, 2026-10-15 → `null`.
- "categoria arquivada": nova → "Categoria arquivada."; a mesma em `keepCategory` → `null`;
  `undefined` → "Categoria não encontrada."
- `startMonthProblem("2026-12", null, "2026-11")` → "O início não pode ser depois do mês atual.";
  `("2026-10", "2026-09", "2026-11")` → mensagem com `formatMonth("2026-09")`;
  `("2026-09", "2026-10", "2026-11")` → `null`.
- `categoryProblem`: "Mercado " contra a padrão → "Já existe uma categoria com esse nome."; "Pao"
  contra uma própria "Pão" → a mesma; a 61ª → "Limite de 60 categorias próprias."; mudar o sentido
  com lançamentos → "Essa categoria tem lançamentos: o sentido não pode mudar."

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/features/cash-flow/schemas.test.ts src/features/cash-flow/domain/validate.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar os schemas e as validações**

Valor no centavo (`toCents`/`fromCents`) e recusado se ficar 0. `hiddenCategories` até 40 itens.
`categoryInputSchema` com `refine` para `CUSTOM_GROUPS[direction]` e `fixed` só em `OUT`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/features/cash-flow/schemas.test.ts src/features/cash-flow/domain/validate.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/features/cash-flow/schemas.* src/features/cash-flow/domain/validate.*
git commit -m "feat(cash-flow): validate entries, settings, categories and the turnover"
```

---

### Task 7: Coleções e repositório

**Files:**
- Create: `src/features/cash-flow/server/settings.model.ts` (`cash_flow_settings`),
  `entry.model.ts` (`cash_flow_entries`), `category.model.ts` (`cash_flow_categories`),
  `cash-flow-repo.ts`

**Interfaces:**
- Consumes: Task 1 (tipos); `connectMongo` de `@/shared/db/mongo`.
- Produces (`cash-flow-repo.ts`; toda função recebe `portfolioId: string`):
  ```ts
  export type NewEntry = Omit<CashEntry, "id" | "source" | "turnoverOf">;
  findCashFlowSettings(portfolioId): Promise<CashFlowSettings | null>;
  saveCashFlowSettings(portfolioId, input: Omit<CashFlowSettings, "reviewedThrough">): Promise<void>;
  listCashFlowEntries(portfolioId): Promise<CashEntry[]>;          // data desc, createdAt desc
  insertCashFlowEntries(portfolioId, entries: NewEntry[]): Promise<void>;
  updateCashFlowEntry(portfolioId, id: string, entry: NewEntry): Promise<boolean>;
  deleteCashFlowEntry(portfolioId, id: string): Promise<boolean>;
  listCustomCategories(portfolioId): Promise<CategoryDef[]>;       // key "c-<hex>", custom: true
  insertCustomCategory(portfolioId, input: CustomCategoryInput): Promise<string>;
  updateCustomCategory(portfolioId, key: string, input: CustomCategoryInput): Promise<boolean>;
  countEntriesOfCategory(portfolioId, key: string): Promise<number>;
  markTurnoverReviewed(portfolioId, month: string): Promise<boolean>;  // false se já revisado
  applyTurnoverAporte(portfolioId, month: string, entry: NewEntry): Promise<boolean>;
  ```
  `CustomCategoryInput = { name; direction; group; icon; fixed; archived }`.

- [ ] **Step 1: Os três modelos**

No padrão de `independence/server/plan.model.ts` (`Model<…Doc>` reaproveitado de
`mongoose.models`, coleção nomeada, `timestamps`). Índices: settings `{ portfolioId: 1 }` único;
entries `{ portfolioId: 1, date: -1 }` e `{ portfolioId: 1, turnoverOf: 1 }` único com
`partialFilterExpression: { source: "TURNOVER" }`; categories `{ portfolioId: 1 }`.

- [ ] **Step 2: O repositório**

`markTurnoverReviewed`: `updateOne({ portfolioId, reviewedThrough: mongoose.trusted({ $not: {
$gte: month } }) }, { $set: { reviewedThrough: month } })` e `modifiedCount === 1`.
`applyTurnoverAporte`: `mongoose.startSession()` + `withTransaction` (como
`transactions/server/transaction-repo.ts:148`) com a mesma atualização condicional e o insert com
`source: "TURNOVER"` e `turnoverOf: month`; `false` se a condição não pegou nada.
`saveCashFlowSettings` faz upsert sem tocar em `reviewedThrough`.

- [ ] **Step 3: Conferir no Mongo com um banco descartável**

Script fora do repositório, no scratchpad, rodado com
`npx tsx --conditions=react-server --env-file=.env.local <script>`. Antes de importar o repo
(`file://` absoluto para `src/features/cash-flow/server/cash-flow-repo.ts`), troca o nome do banco
de `process.env.MONGODB_URI` para `koinos_cashflow_scratch` com `new URL` (sem imprimir a URI). Com
um `portfolioId` novo (`new Types.ObjectId().toHexString()`): salva a configuração; insere 3
lançamentos e confere a ordem; edita e exclui um (o segundo `delete` devolve `false`);
`markTurnoverReviewed("2026-10")` → `true`, de novo → `false`; `applyTurnoverAporte("2026-11",
…)` → `true`, de novo → `false` e só um lançamento `TURNOVER`. No fim, `dropDatabase()` do banco
descartável.
Expected: todas as conferências `true` impressas, e o banco descartável apagado.

- [ ] **Step 4: Typecheck e lint**

Run: `npm run typecheck && npx eslint src/features/cash-flow`
Expected: sem erros

- [ ] **Step 5: Commit**

```bash
git add src/features/cash-flow/server
git commit -m "feat(cash-flow): add the collections and the repository"
```

---

### Task 8: A tela em dados: montagem pura e a view

**Files:**
- Create: `src/features/cash-flow/domain/view.ts`, `domain/breakdown.ts`,
  `server/cash-flow-state.ts`, `server/cash-flow-view.ts`, `server.ts`, `index.ts`
- Test: `src/features/cash-flow/domain/view.test.ts`, `domain/breakdown.test.ts`

**Interfaces:**
- Consumes: Tasks 1 a 5; `monthPurchases` (`@/features/portfolio`), `cashSales` e
  `monthlyYieldOf`, `type YieldSource` (`@/features/independence`), `type LedgerEntry`
  (`@/features/transactions`); no servidor, `listDividendsOf`, `listTransactionsOf`
  (`@/features/transactions/server`), `getPortfolioSnapshot` (`@/features/portfolio/server`) e o
  repo da Task 7.
- Produces:
  ```ts
  // domain/breakdown.ts
  export type BreakdownGroup = { group: CategoryGroup; label: string; total: number;
    rows: { category: CategoryDef; amount: number; share: number }[] };
  export function breakdownGroups(totals: readonly CategoryTotal[],
    categories: ReadonlyMap<string, CategoryDef>, direction: Direction): BreakdownGroup[];
  // domain/view.ts
  export type ConfiguredCashFlowView = {
    configured: true; month: string; currentMonth: string; isCurrent: boolean; months: string[];
    settings: CashFlowSettings; categories: CategoryDef[]; cashMonth: CashMonth;
    pacing: Pacing | null; budgetUse: number | null; freedom: FreedomSummary;
    turnover: (PendingTurnover & { opportunity: number | null }) | null;
    opportunity: number | null; entries: CashEntry[];
    b3: { amount: number; count: number; asOf: Date | null };
    ledgerCheck: { purchases: number; sales: number; reinvested: number };
    suggestions: RecurringSuggestion[]; earliestEntryMonth: string | null; needsYield: boolean;
  };
  export type CashFlowView = { configured: false; currentMonth: string } | ConfiguredCashFlowView;
  export function buildCashFlowView(input: {
    now: Date; requestedMonth: string | null; settings: CashFlowSettings;
    entries: readonly CashEntry[]; customCategories: readonly CategoryDef[];
    dividends: readonly DividendCredit[]; ledger: readonly LedgerEntry[];
    forecastAsOf: Date | null; monthlyYield: number | null;
  }): ConfiguredCashFlowView;
  // server
  loadCashFlowState(tenant: Tenant): Promise<{ settings: CashFlowSettings | null;
    entries: CashEntry[]; customCategories: CategoryDef[]; dividends: DividendCredit[];
    ledger: LedgerEntry[]; forecastAsOf: Date | null }>;
  getCashFlowView(requestedMonth: string | null): Promise<CashFlowView>;  // traced "view.cash-flow", React cache
  ```

- [ ] **Step 1: Escrever os testes que falham**

`view.test.ts` (um estado de fixture: início `2026-09`, teto 6.000, reserva 5.000, lançamentos em
set., out. e nov.):
- "o mês pedido fica entre o início e o atual": `requestedMonth "2026-08"` → `month` atual;
  `"2026-10"` → `"2026-10"`, `isCurrent` false.
- "às 23h30 do último dia ainda é o mês de São Paulo" (Review Focus 1): `now =
  2026-12-01T02:30:00Z` → `currentMonth "2026-11"`, `pacing.daysLeft` 1.
- "meses do seletor": `months` `["2026-11", "2026-10", "2026-09"]`.
- "virada, sugestões e ritmo só no mês atual": vendo out. → `turnover` `null`, `suggestions` `[]`,
  `pacing` `null` e `budgetUse` um número.
- "custo de oportunidade só com sobra acumulada": `carryIn` 0 → `opportunity` `null` e `needsYield`
  false; `carryIn` 1.000 com `monthlyYield` 0,01 → `opportunity` 10; com `monthlyYield` `null` →
  `needsYield` true.
- "a linha dos proventos": dois créditos no mês → `b3.count` 2, a soma em `b3.amount`, `asOf`
  repassado.
- "categoria escondida segue no lançamento antigo" (Review Focus 5): `pets` em
  `hiddenCategories` e um lançamento de pets no mês → `entries` o traz e `categories` tem `pets`
  com `hidden` true.
- "a conferência com a carteira": BUY 10 × 100 + 1 de taxa e SELL 5 × 50 no mês, reinvestimento
  lançado 1.000 → `ledgerCheck` `{ purchases: 1001, sales: 250, reinvested: 1000 }`.

`breakdown.test.ts`: entradas com proventos e salário formam os grupos na ordem de
`GROUPS_BY_DIRECTION`, cada um com o subtotal e `share` da linha sobre o total do lado; grupo sem
valor não aparece.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/features/cash-flow/domain/view.test.ts src/features/cash-flow/domain/breakdown.test.ts`
Expected: FAIL

- [ ] **Step 3: Implementar `breakdownGroups` e `buildCashFlowView`**

`buildCashFlowView` roda `cashFlowMonths` até o mês visto (as virada e as sugestões, com o atual),
`dailyPacing` com o dia de `todayTradeDate(now)`, `freedomSummary`, `pendingTurnover` e
`recurringSuggestions`; `ledgerCheck` com `monthPurchases(ledger, month)` (soma de `total`) e
`cashSales(ledger, month)`; `entries` do mês na ordem do repo.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/features/cash-flow/domain`
Expected: PASS

- [ ] **Step 5: O servidor**

`loadCashFlowState(tenant)` lê em paralelo (`Promise.all`) a configuração, os lançamentos, as
categorias próprias, `listDividendsOf(tenant)` e `listTransactionsOf(tenant)`; as actions usam só
ele. `getCashFlowView`: `getTenant()` (já chama `connection()`), `new Date()` depois dele, e em
paralelo `loadCashFlowState` e `getMyDividendForecast()` (só para o `asOf`); sem configuração →
`{ configured: false, currentMonth }`; senão `buildCashFlowView`, e se `needsYield`,
`getPortfolioSnapshot("TODOS")` → `monthlyYieldOf(summary.dy12m).rate` e monta de novo. Span: `koinos.view.entries`,
`koinos.view.months`, `koinos.cash_flow.turnover_pending`. `server.ts` exporta `getCashFlowView`;
`index.ts` exporta o domínio público (tipos, catálogo, schemas não: ficam em `schemas.ts`).

- [ ] **Step 6: Typecheck, lint e commit**

Run: `npm run typecheck && npx eslint src/features/cash-flow`
Expected: sem erros

```bash
git add src/features/cash-flow
git commit -m "feat(cash-flow): assemble the page view from the replay"
```

---

### Task 9: Actions

**Files:**
- Create: `src/features/cash-flow/actions.ts`

**Interfaces:**
- Consumes: Tasks 6, 7 e 8 (`loadCashFlowState`, repo, schemas, validações, `buildCategories`,
  `cashFlowMonths`, `pendingTurnover`, `maxTurnoverAporte`, `recurringSuggestions`).
- Produces (todas `authActionClient`, com `actionName` igual ao nome sem `Action`):
  ```ts
  saveCashFlowSettingsAction(settingsInputSchema) → { ok: true }
  saveCashFlowEntryAction(entryInputSchema) → { ok: true }
  deleteCashFlowEntryAction(deleteEntrySchema) → { ok: true }
  launchRecurringAction(launchRecurringSchema) → { count: number }
  saveCashFlowCategoryAction(categoryInputSchema) → { key: string }
  resolveTurnoverAction(turnoverInputSchema) → { amount: number | null }   // traceInput ["month"]
  ```

- [ ] **Step 1: Implementar as seis actions**

Mensagens (`ActionError`): "Configure o fluxo de caixa primeiro." (sem configuração);
"Lançamento não encontrado."; "Esse mês já foi fechado." (sem pendência, mês diferente ou
condição perdida); "O valor passa da sobra de {formatMonth(mês)}." e "Só lançamentos do mês atual."
(fixos fora do mês atual); as de `validate.ts`. `saveCashFlowSettingsAction` descarta de
`hiddenCategories` o que não for chave padrão não obrigatória. `resolveTurnoverAction` refaz o
replay com o estado lido na hora; `NOVO_APORTE` exige `kind: "SURPLUS"` e
`amount ≤ maxTurnoverAporte`, grava com `applyTurnoverAporte` (data de hoje em São Paulo,
categoria `reinvestimento`, descrição `Sobra de ${formatMonth(mês)}`) e devolve `{ amount }`;
`ACUMULAR` (sobra) e `ENTENDI` (déficit) chamam `markTurnoverReviewed`. Todas terminam em
`refresh()`.

- [ ] **Step 2: Typecheck e lint**

Run: `npm run typecheck && npx eslint src/features/cash-flow`
Expected: sem erros

- [ ] **Step 3: Commit**

```bash
git add src/features/cash-flow/actions.ts
git commit -m "feat(cash-flow): add the server actions"
```

---

### Task 10: Ícones, azulejos e textos da tela

**Files:**
- Create: `src/features/cash-flow/components/category-icons.ts`, `category-tile.tsx`, `format.ts`
- Test: `src/features/cash-flow/components/category-icons.test.ts`, `format.test.ts`

**Interfaces:**
- Consumes: Task 1 (`CATEGORY_ICON_KEYS`, `CategoryGroup`), Task 3 (`PaceStatus`).
- Produces:
  ```ts
  CATEGORY_ICONS: Record<CategoryIconKey, LucideIcon>;
  GROUP_TILE: Record<CategoryGroup, string>;   // classes "[--tile:var(--tile-…)]"
  B3_TILE: string;
  CategoryTile(props: { icon: CategoryIconKey; group: CategoryGroup; b3?: boolean; size?: "sm" | "md" }): JSX.Element;
  PACE_LABELS: Record<PaceStatus, string>;     // "No ritmo", "Atenção ao ritmo", "Teto estourado"
  paceTone(status: PaceStatus): "gain" | "warn" | "loss";
  ratioText(value: number | null): string;     // "—" ou "43%"
  reserveMonthsText(months: number | null): string; // "—", "1,5 mês", "3 meses"
  ```

- [ ] **Step 1: Escrever os testes que falham**

- "toda chave curada tem componente": para cada `CATEGORY_ICON_KEYS`, `CATEGORY_ICONS[key]` é
  definido.
- "todo grupo tem azulejo": `GROUP_TILE` cobre os 8 grupos; entradas `--tile-green`, reserva
  `--tile-orange`, essencial `--tile-blue`, estilo `--tile-purple`, investimento `--tile-indigo`;
  `B3_TILE` `--tile-teal`.
- `ratioText(null) === "—"`, `ratioText(0.425) === "43%"`; `reserveMonthsText(3) === "3 meses"`,
  `(1.5) === "1,5 mês"`, `(null) === "—"`; `paceTone("WARNING") === "warn"`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/features/cash-flow/components`
Expected: FAIL

- [ ] **Step 3: Implementar**

Ícones do `lucide-react` pelo nome em PascalCase (`"heart-pulse"` → `HeartPulseIcon`).
`CategoryTile` usa a classe `tile` como o `MetricCard` (`size-6 rounded-sm` no `sm`, `size-9
rounded-md` no `md`), ícone com `aria-hidden`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/features/cash-flow/components`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/features/cash-flow/components
git commit -m "feat(cash-flow): map the category icons and the screen texts"
```

---

### Task 11: A página, o menu e os cards de número

**Files:**
- Create: `src/app/(app)/fluxo-de-caixa/page.tsx`, `src/features/cash-flow/components/cash-flow-setup.tsx`,
  `summary-cards.tsx`, `src/features/cash-flow/ui.ts`
- Modify: `src/shared/components/nav-items.ts`, `src/shared/components/nav-items.test.ts`,
  `src/proxy.ts`

**Interfaces:**
- Consumes: Task 8 (`getCashFlowView`, `CashFlowView`), Task 9 (`saveCashFlowSettingsAction`),
  Task 10; `MonthPicker` (`@/features/portfolio/ui`), `MetricCard`/`StatList`/`StatRow`,
  `Sensitive`, `MoneyInput`, `Switch`, `NativeSelect`.
- Produces: `CashFlowSetup({ currentMonth })`, `CashFlowSummaryCards({ view })` e a página com o
  espaço das Tasks 12 a 15.

- [ ] **Step 1: Atualizar o teste do menu (falhando)**

Em `nav-items.test.ts`, o grupo Carteira passa a
`["/dashboard", "/ativos", "/proventos", "/independencia", "/fluxo-de-caixa"]`, e o do "Mais"
(sem abas) a `["/ativos", "/independencia", "/fluxo-de-caixa"]`.

Run: `npx vitest run src/shared/components/nav-items.test.ts`
Expected: FAIL

- [ ] **Step 2: Menu e proxy**

Item `{ href: "/fluxo-de-caixa", group: "carteira", label: "Fluxo de caixa", icon: WalletIcon,
tile: "[--tile:var(--tile-teal)]" }` depois de Independência; `"/fluxo-de-caixa/:path*"` no
`matcher` do `proxy.ts`.

Run: `npx vitest run src/shared/components/nav-items.test.ts`
Expected: PASS

- [ ] **Step 3: Página, início e cards**

Página no padrão de `independencia/page.tsx`: `PageHeader` "Fluxo de caixa" / "Entradas, saídas e
o que sobra para aportar." sem ações; `<Suspense fallback={<CardSkeleton height="h-96" />}>` com o
conteúdo que lê `searchParams.mes`. Sem configuração: `CashFlowSetup` (§9.1). Com ela: uma barra
com `MonthPicker` (os `months` da view) e o espaço das ações (Task 12 e 15), e
`CashFlowSummaryCards` (§9.2, item 3: quatro `MetricCard` com quatro linhas cada, ícones `Wallet`,
`Gauge`, `Flag`, `Umbrella`; o selo do ritmo com `PACE_LABELS`/`paceTone`). A linha "Reserva" do
saldo é `reserveIn − reserveOut + covered` (decisão 1 da §12), para o valor do card fechar a conta;
com `reserveEnd < 0`, o card da reserva diz "Reserva negativa: confira o saldo inicial na
configuração." (§5.3).

- [ ] **Step 4: Verificar**

Run: `npm run typecheck && npx eslint src/features/cash-flow src/app src/shared/components && npm run build`
Expected: sem erros; `/fluxo-de-caixa` listada como `◐` (prerender parcial)

- [ ] **Step 5: Commit**

```bash
git add src/app src/features/cash-flow src/shared/components/nav-items.* src/proxy.ts
git commit -m "feat(cash-flow): add the page, the menu item and the number cards"
```

---

### Task 12: Lançamentos: lista, formulário e fixos

**Files:**
- Create: `src/features/cash-flow/components/category-picker.tsx`, `entry-dialog.tsx`,
  `delete-entry-button.tsx`, `entries-card.tsx`
- Modify: `src/app/(app)/fluxo-de-caixa/page.tsx`, `src/features/cash-flow/ui.ts`

**Interfaces:**
- Consumes: Task 9 (`saveCashFlowEntryAction`, `deleteCashFlowEntryAction`,
  `launchRecurringAction`), Task 10, Task 1 (`pickableCategories`, `GROUP_LABELS`).
- Produces: `EntriesCard({ view })` (inclui o botão "Novo lançamento" e registra a ação da tab bar
  com `useTabBarAction`), `EntryDialog({ categories, entry?, trigger, tabBarAction? })`,
  `CategoryPicker({ categories, direction, value, onChange })`.

- [ ] **Step 1: Implementar**

§9.2 item 4 e §9.3 (Lançamento), no padrão de `transactions/components/transaction-dialog.tsx`
(`ResponsiveDialog`, `useAction`, erros por campo pelo `entryInputSchema`, toast). `CategoryPicker`:
um `fieldset` por grupo com `input type="radio"` de mesmo `name` (setas nativas) e o rótulo em
azulejo + nome. Data padrão `toIsoDate(todayTradeDate(new Date()))` calculada no evento que abre;
`max` = hoje. Excluir dentro do formulário com `AlertDialog`. A linha "Proventos B3" leva a
`/proventos` e diz "extrato da B3 de {formatTradeDate(asOf)}". "Lançar fixos (N)" chama
`launchRecurringAction({ month })`.

- [ ] **Step 2: Verificar**

Run: `npm run typecheck && npx eslint src/features/cash-flow src/app`
Expected: sem erros

- [ ] **Step 3: Commit**

```bash
git add src/features/cash-flow src/app
git commit -m "feat(cash-flow): list, add, edit and delete entries"
```

---

### Task 13: Para onde foi

**Files:**
- Create: `src/features/cash-flow/components/breakdown-card.tsx`
- Modify: `src/app/(app)/fluxo-de-caixa/page.tsx`, `src/features/cash-flow/ui.ts`

**Interfaces:**
- Consumes: Task 8 (`breakdownGroups`, `ledgerCheck`), Task 10.
- Produces: `BreakdownCard({ view })`.

- [ ] **Step 1: Implementar**

§9.2 item 5: duas colunas por container query (`@min-[720px]`), grupos com subtotal, linhas com
`CategoryTile`, valor e % do lado; sob Reinvestimento, "Na carteira: compras R$ X − vendas R$ Y"
(§5.7).

- [ ] **Step 2: Verificar e commit**

Run: `npm run typecheck && npx eslint src/features/cash-flow src/app`
Expected: sem erros

```bash
git add src/features/cash-flow src/app
git commit -m "feat(cash-flow): show where the money went, by category"
```

---

### Task 14: A virada

**Files:**
- Create: `src/features/cash-flow/components/turnover-card.tsx`
- Modify: `src/app/(app)/fluxo-de-caixa/page.tsx`, `src/features/cash-flow/ui.ts`

**Interfaces:**
- Consumes: Task 9 (`resolveTurnoverAction`), Task 8 (`view.turnover`).
- Produces: `TurnoverCard({ turnover })`.

- [ ] **Step 1: Implementar**

§5.4 e §9.3 (Novo aporte). Sobra: "{Mês} fechou com R$ X de sobra.", o custo de oportunidade
("Aportada, renderia ≈ R$ Y por mês"), "Acumular" e "Usar para novo aporte" (folha com
`MoneyInput` padrão e máximo a sobra; ao confirmar, `router.push(\`/recomendacoes?valor=${amount}\`)`).
Déficit: quanto a reserva cobriu (com "transfira da reserva para a conta"), quanto passou negativo
e "Entendi". Botões desabilitados enquanto a action roda; erro em toast.

- [ ] **Step 2: Verificar e commit**

Run: `npm run typecheck && npx eslint src/features/cash-flow src/app`
Expected: sem erros

```bash
git add src/features/cash-flow src/app
git commit -m "feat(cash-flow): add the month turnover card"
```

---

### Task 15: Configuração e categorias próprias

**Files:**
- Create: `src/features/cash-flow/components/settings-dialog.tsx`, `category-dialog.tsx`,
  `icon-picker.tsx`
- Modify: `src/app/(app)/fluxo-de-caixa/page.tsx`, `src/features/cash-flow/ui.ts`,
  `src/features/cash-flow/components/cash-flow-setup.tsx` (reusa os campos)

**Interfaces:**
- Consumes: Task 9 (`saveCashFlowSettingsAction`, `saveCashFlowCategoryAction`), Task 10.
- Produces: `SettingsDialog({ view })`, `CategoryDialog({ category?, trigger })`,
  `IconPicker({ value, onChange })`.

- [ ] **Step 1: Implementar**

§9.3 (Configurar): os campos do início, a lista das padrão com `Switch` de mostrar (obrigatórias
sem ele), as próprias com editar e arquivar, e "Nova categoria" (nome, sentido, grupo de
`CUSTOM_GROUPS`, `IconPicker` em grade de radios como o `CategoryPicker`, conta fixa só em saída).
O botão "Configurar" fica na barra do mês no desktop e no fim da página no iPhone.

- [ ] **Step 2: Verificar e commit**

Run: `npm run typecheck && npx eslint src/features/cash-flow src/app`
Expected: sem erros

```bash
git add src/features/cash-flow src/app
git commit -m "feat(cash-flow): configure the budget, the reserve and the categories"
```

---

### Task 16: Documentação e verificação final

**Files:**
- Modify: `CLAUDE.md` (Pages: a rota nova; Tests: a lista do `cash-flow`; Architecture: a feature
  em `src/features/{…}`), `docs/superpowers/specs/2026-11-27-fluxo-de-caixa-design.md` (Estado:
  implementada na branch)

- [ ] **Step 1: Documentar**

No CLAUDE.md, um item `/fluxo-de-caixa` em Pages com o essencial das §5 e §9 e a lista de testes
em Tests, no estilo dos vizinhos.

- [ ] **Step 2: Verificação completa**

Run: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`
Expected: tudo verde

- [ ] **Step 3: Conferir na tela**

Pedir ao dono antes: a configuração e os lançamentos de teste vão para o banco de produção. Com o
ok, abrir `/fluxo-de-caixa` no Chrome dele (extensão Claude in Chrome), no desktop e com 393 px:
início, um lançamento de cada sentido, editar, excluir, fixos, a virada (se houver mês anterior) e
o modo privacidade.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md docs/superpowers/specs/2026-11-27-fluxo-de-caixa-design.md
git commit -m "docs(cash-flow): document the cash flow page"
```

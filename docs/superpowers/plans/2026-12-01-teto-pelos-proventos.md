# Teto do fluxo de caixa pelos proventos: plano de implementação

**Objetivo:** o teto do mês no `/fluxo-de-caixa` deixa de ser a soma das entradas e passa a ser os
proventos da B3. No mês aberto, a média dos 12 meses fechados antes dele; no mês fechado, o que a B3
pagou no mês. Muda só a leitura (topo, ritmo diário, uso do teto, semáforo). O replay, a reserva, a
sobra levada adiante, a virada e "Sobrou para investir" ficam como estão.

**Design (fonte da verdade):** `docs/superpowers/specs/2026-12-01-teto-pelos-proventos-design.md`
(opção A). Ele substitui a regra de 2026-11-29 ("o teto é a soma das entradas do mês").

**Fora do escopo:** o replay (`cash-month.ts`), a reserva, a virada, os meses de previsão
(`forecast.ts`: `buildForecastMonth`/`ForecastMonth` não mudam), o `monthlyBudget` gravado e a tela
Configurar.

## Restrições

- `domain/` continua puro. `components/` só importa `domain/` (sem `server/`).
- Dinheiro em centavos inteiros (`toCents`/`fromCents` de `src/features/cash-flow/domain/money.ts`).
- Textos de tela, comentários e testes em português do Brasil. Testes importam de `vitest`.
- Não faça commit sem o dono pedir. Mensagem sugerida, em inglês:
  `feat(cash-flow): measure the month against the dividends instead of the inflows`.
- Siga a ordem dos passos: em cada um, escreva os testes primeiro, veja-os falhar e só então mude o
  código.

## Mapa do que muda

| Arquivo | O que muda |
| --- | --- |
| `src/features/cash-flow/domain/pacing.ts` | nova `dividendCeiling`; `dailyPacing` perde o `carryIn` |
| `src/features/cash-flow/domain/pacing.test.ts` | testes de `dividendCeiling`; o `carryIn` sai |
| `src/features/cash-flow/domain/test-support.ts` | novo helper de teste `monthlyDividends` |
| `src/features/cash-flow/domain/view.ts` | `budget` por `dividendCeiling`; `dailyPacing` sem `carryIn`; comentários |
| `src/features/cash-flow/domain/view.test.ts` | testes do teto novo; os testes que dependiam do ritmo ganham proventos |
| `src/features/cash-flow/domain/insights.ts` | rótulo "Passou dos proventos" |
| `src/features/cash-flow/domain/insights.test.ts` | o rótulo novo |
| `src/features/cash-flow/domain/types.ts` | comentário de `monthlyBudget` |
| `src/features/cash-flow/components/hero-card.tsx` | as frases do topo (`headline`) |
| `src/features/cash-flow/components/settings-dialog.tsx` | dois comentários |
| `.claude/rules/pages-fluxo-de-caixa.md` | a regra nova do teto e as frases do topo |
| `.claude/rules/tests.md` | o que `pacing.test.ts` e `view.test.ts` cobrem |

---

## Passo 1: `dividendCeiling` e o ritmo sem a sobra (`pacing.ts`)

### Situação atual (confirmada no código)

- `src/features/cash-flow/domain/pacing.ts:26-36`: `dailyPacing` recebe
  `{ budget, carryIn, consumption, fixedConsumption, day, daysInMonth }`. Devolve `null` quando
  `budget` é nulo ou ≤ 0. Faz `available = toCents(budget) + toCents(carryIn)`.
- `pacing.ts:10-11`: o comentário de `Pacing.available` diz "O teto mais a sobra do mês anterior
  (negativa diminui)".
- `pacing.ts:66-69`: `budgetUse(budget, consumption)` não muda.
- `src/features/cash-flow/domain/forecast.ts:57-71`: `averageMonthlyDividends(dividends,
  currentMonth, months = 12)` soma os créditos com `paidAt` em `[currentMonth − 12, currentMonth)`,
  divide **sempre por 12** e arredonda para o centavo (`Math.round`). Reutilize-a sem mudar nada.

### Mudanças

1. **Nova função exportada** em `pacing.ts`, logo depois de `dailyPacing`:

   ```ts
   export function dividendCeiling(input: {
     /** O mês visto (AAAA-MM). */
     month: string;
     /** O mês fechado usa o provento do mês; o aberto, a média dos 12 meses fechados antes dele. */
     closed: boolean;
     /** Os proventos da B3 pagos no mês (`CashMonth.b3Dividends`). */
     monthDividends: number;
     /** Todos os proventos guardados, também os de antes do início do controle. */
     dividends: readonly DividendCredit[];
   }): number | null;
   ```

   Regra:
   - se `closed`, o teto é `monthDividends`;
   - se não, é `averageMonthlyDividends(input.dividends, input.month)`;
   - se o valor for ≤ 0, devolve `null`.

   Imports novos em `pacing.ts`: `averageMonthlyDividends` de `./forecast` e
   `type DividendCredit` de `./types`. Não há ciclo: `forecast.ts` não importa `pacing.ts`.
   O JSDoc em pt-BR cita a spec `2026-12-01-teto-pelos-proventos-design.md` e diz que o teto só
   serve de régua (o replay não o usa).

2. **`dailyPacing` sem `carryIn`:**
   - tire `carryIn` do tipo do input;
   - `available = toCents(input.budget)`;
   - o comentário de `Pacing.available` passa a dizer "O teto do mês (os proventos): a sobra do mês
     anterior não soma".

   O resto da função fica igual. `percentSpent` e `expected` continuam `number | null`, com as
   guardas atuais, mesmo que agora `available > 0` sempre. Assim o tipo `Pacing` e os consumidores
   (`insights.test.ts:22-32`) não mudam.

3. **Comentário do topo** (`pacing.ts:4-5`): diga que o teto é o dos proventos
   (`dividendCeiling`).

### Helper de teste (`test-support.ts`)

Acrescente a `src/features/cash-flow/domain/test-support.ts` (arquivo só de testes):

```ts
/** Um provento de `amount` no dia 15 de cada mês, de `first` em diante, por `count` meses. */
export const monthlyDividends = (first: string, count: number, amount: number): DividendCredit[]
```

- Cada crédito é `{ paidAt: new Date(\`${addMonths(first, i)}-15T00:00:00.000Z\`), amount }`, com
  `i` de 0 a `count − 1`.
- Imports: `addMonths` de `@/shared/lib/time` e `type DividendCredit` de `./types`.

### Testes (`pacing.test.ts`)

**Ajuste o que existe:**

- Helper `pace` (`pacing.test.ts:4-13`): tire `carryIn: 0`. Com `carryIn` no objeto, o typecheck
  acusa.
- Troque o teste "a sobra acumulada soma ao teto" (`:20-28`) por
  **"o disponível é só o teto: a sobra do mês anterior não soma"**:
  - entrada: `pace({ consumption: 500, day: 16 })`;
  - esperado (`toMatchObject`): `{ available: 3_000, remaining: 2_500, daysLeft: 15,
    dailyTarget: 166.66, status: "HEALTHY" }`;
  - conta: 250.000 centavos ÷ 15 = 16.666,67, para baixo 16.666.
- Apague "um déficit que passou de mês pode zerar o disponível" (`:50-56`). Sem a sobra, o
  disponível nunca fica ≤ 0.
- Os demais testes ficam como estão.

**Novo `describe("dividendCeiling")`.** Use `const day = (iso: string) => new Date(\`${iso}T00:00:00.000Z\`)`
e `monthlyDividends` de `./test-support`.

Cenário compartilhado `YEAR = monthlyDividends("2025-11", 12, 7_812)`: 15/11/2025 a 15/10/2026,
total R$ 93.744,00.

| # | Caso | Entrada | Esperado |
| --- | --- | --- | --- |
| 1 | aberto: a média dos 12 meses fechados, sem o mês atual e sem o mais velho | `month: "2026-11"`, `closed: false`, `monthDividends: 400`; `dividends: [...YEAR, { paidAt: day("2025-10-15"), amount: 9_999 }, { paidAt: day("2026-11-10"), amount: 400 }]` | `7_812` |
| 2 | aberto sem histórico | `closed: false`, `month: "2026-11"`, `monthDividends: 0`, `dividends: []` | `null` |
| 3 | aberto só com o provento do próprio mês | `closed: false`, `month: "2026-11"`, `monthDividends: 400`, `dividends: [{ paidAt: day("2026-11-10"), amount: 400 }]` | `null` |
| 4 | aberto com histórico curto: divide por 12 | `closed: false`, `month: "2026-11"`, `dividends: [{ paidAt: day("2026-10-15"), amount: 1_200 }]` | `100` |
| 5 | aberto, arredondado no centavo | `closed: false`, `month: "2026-11"`, `dividends: [{ paidAt: day("2026-10-15"), amount: 1_000.01 }]` | `83.33` (100.001 ÷ 12 = 8.333,4, arredondado 8.333) |
| 6 | fechado: só o provento do mês, sem a média | `closed: true`, `month: "2026-10"`, `monthDividends: 1_234.56`, `dividends: YEAR` | `1_234.56` |
| 7 | fechado sem provento | `closed: true`, `month: "2026-10"`, `monthDividends: 0`, `dividends: YEAR` | `null` |

Comando: `npx vitest run src/features/cash-flow/domain/pacing.test.ts`.

---

## Passo 2: o teto na view (`view.ts`)

### Situação atual (confirmada no código)

- `src/features/cash-flow/domain/view.ts:277-278`:
  `const budget = cashMonth.inflows > 0 ? cashMonth.inflows : null;`
- `view.ts:384-393`: `dailyPacing({ budget, carryIn: cashMonth.carryIn, consumption:
  spent.consumption, fixedConsumption: spent.fixed, day, daysInMonth })`, só com `isCurrent`.
- `view.ts:394-395`: `budget` e `budgetUse: budgetUse(budget, spent.consumption)`.
- `view.ts:123-129`: os comentários de `budget` e de `pacing` em `ConfiguredCashFlowView`.
- O input já tem `dividends: readonly DividendCredit[]` (`view.ts:260`). O DAL passa todos os
  proventos da carteira, sem filtrar pelo início:
  `src/features/cash-flow/server/cash-flow-state.ts:43`.
- `replayCashFlow` (`view.ts:185-252`) **não muda**.

### Mudanças

1. Substitua `view.ts:277-278` por:

   ```ts
   dividendCeiling({ month, closed: cashMonth.closed, monthDividends: cashMonth.b3Dividends, dividends: input.dividends })
   ```

   Comentário em pt-BR: o teto é a régua dos proventos (spec 2026-12-01). No mês aberto, a média dos
   12 meses fechados; no fechado, o que a B3 pagou. O caixa não o usa.

   `cashMonth.closed` é `month < currentMonth` (`cash-month.ts:249`). Como `viewMonth` nunca passa do
   mês atual, isso equivale a `!isCurrent`.
2. Em `dailyPacing` (`view.ts:385-392`), tire a linha `carryIn: cashMonth.carryIn`.
3. Import: troque `import { budgetUse, dailyPacing, type Pacing } from "./pacing";`
   (`view.ts:37`) para incluir `dividendCeiling`.
4. Comentários de `ConfiguredCashFlowView`:
   - `budget` (`:123-127`): "O teto do mês pelos proventos da B3 (spec 2026-12-01): no mês aberto, a
     média mensal dos 12 meses fechados antes dele; no fechado, o que a B3 pagou no mês. Nulo sem
     proventos. Só a leitura (o topo, o ritmo, o uso do teto); o replay soma todas as entradas."
   - `pacing` (`:128`): "Só no mês atual e com teto (média de proventos acima de zero)."
   - `budgetUse` (`:137`, hoje sem comentário): "Consumo pelas compras ÷ teto; nulo sem teto."

### Testes (`view.test.ts`)

Imports novos:

- `replayCashFlow`, ao lado de `buildCashFlowView` e `cardsSince`, de `./view`;
- `cashFlowHistory` de `./insights`;
- `monthlyDividends` de `./test-support`.

Constante: `const YEAR = monthlyDividends("2025-11", 12, 7_812);`.

Valem para todos os testes:

- `NOW` é 27/11/2026, 12h em São Paulo: dia 27 de um mês de 30 dias;
- `SETTINGS.startMonth` é `"2026-09"` e `reserveStart` é 5.000;
- `ENTRIES` tem, em setembro, salário de 10.000 (05/09) e moradia de 3.000 (10/09, conta fixa); em
  outubro, salário de 10.000 (05/10) e lazer de 500 (20/10); em novembro, moradia de 3.000 (01/11)
  e salário de 10.000 (05/11).

**Ajuste o que existe:**

- Apague `"o teto é a soma das entradas do mês; sem entrada, sem ritmo"` (`view.test.ts:73-82`):
  os casos novos abaixo o substituem.
- `"às 23h30 do último dia ainda é o mês de São Paulo"` (`:84-88`): chame
  `view({ now: ..., dividends: YEAR })`. Sem proventos não há ritmo, e `late.pacing?.daysLeft`
  daria `undefined`.
- `"virada, sugestões e ritmo só no mês atual"` (`:98-107`): apague o comentário e as duas linhas
  de `october.budget` e `october.budgetUse` (`:103-105`). O teto do mês fechado ganha testes
  próprios.
- `"o ritmo de novembro usa as compras de novembro, não a fatura de 23/11"` (`:239-249`): use
  `view({ cards, dividends: YEAR })`. As outras asserções continuam valendo: os proventos não mexem
  em `outflows`, `cardBills` nem `spending`.
- `"o % do teto de outubro (fechado) usa as compras de outubro"` (`:266-271`):
  - novo título: "o uso do teto de outubro (fechado) usa as compras de outubro";
  - chame `view({ cards, requestedMonth: "2026-10", dividends: [{ paidAt: day("2026-10-15"),
    amount: 4_500 }] })`;
  - esperado: `oct.spending.consumption` igual a `2_250` (sem mudança) e `oct.budgetUse` igual a
    `2_250 / 4_500`, ou seja `0.5`.

**Novo `describe("o teto pelos proventos (spec 2026-12-01)")`:**

1. **"mês aberto: o teto é a média dos 12 meses fechados, e o salário não entra"**
   - Entrada:
     - `view({ settings: { ...SETTINGS, startMonth: "2026-11" }, dividends: [...YEAR, { paidAt: day("2025-10-15"), amount: 9_999 }, { paidAt: day("2026-11-10"), amount: 400 }] })`;
     - os 12 meses de `YEAR` são de antes do início: a média os usa mesmo assim.
   - Esperado:
     - `budget` igual a `7_812`;
     - `pacing` `toMatchObject` `{ available: 7_812, spent: 3_000, fixed: 3_000, remaining: 4_812,
       daysLeft: 4, dailyTarget: 1_203, status: "HEALTHY" }`. A conta: 481.200 ÷ 4 = 120.300
       centavos;
     - `budgetUse` `toBeCloseTo(3_000 / 7_812, 10)`;
     - `cashMonth` `toMatchObject` `{ carryIn: 0, b3Dividends: 400, inflows: 10_400 }`. O replay
       continua somando o salário e o provento do mês.
2. **"a sobra do mês anterior não soma ao teto"**
   - Entrada: `view({ dividends: YEAR })`, com o início em 2026-09. Os proventos de 15/09 e 15/10
     entram no replay.
   - Esperado:
     - `cashMonth.carryIn` igual a `32_124`. A conta: setembro, 10.000 + 7.812 − 3.000 = 14.812;
       outubro, 14.812 + 10.000 + 7.812 − 500 = 32.124;
     - `budget` igual a `7_812`;
     - `pacing?.available` igual a `7_812` (não 39.936);
     - `turnover` `toMatchObject` `{ month: "2026-10", kind: "SURPLUS", carryOut: 32_124 }`.
3. **"mês aberto sem histórico de proventos: sem teto e sem ritmo"**
   - `view()` (sem proventos): `budget`, `pacing` e `budgetUse` nulos; `cashMonth.inflows` igual a
     `10_000`.
   - `view({ dividends: [{ paidAt: day("2026-11-10"), amount: 400 }] })`: `budget` e `pacing`
     nulos; `cashMonth` `toMatchObject` `{ b3Dividends: 400, inflows: 10_400 }`. O provento do
     próprio mês não forma a média.
4. **"histórico curto: a média divide por 12, como na previsão"**
   - Entrada: `view({ dividends: [{ paidAt: day("2026-10-15"), amount: 1_200 }] })`.
   - Esperado: `budget` igual a `100`; `pacing` `toMatchObject` `{ available: 100, remaining:
     -2_900, dailyTarget: 0, status: "EXCEEDED" }`.
5. **"mês fechado com lucro: o teto é só o provento da B3 do mês"**
   - Entrada: `view({ requestedMonth: "2026-10", entries: [...ENTRIES, entry("rendimentos", 200,
     "2026-10-08", "IN")], dividends: [{ paidAt: day("2026-10-15"), amount: 1_000 }, { paidAt:
     day("2026-10-25"), amount: 234.56 }] })`.
   - Esperado:
     - `budget` igual a `1_234.56`. O salário e os rendimentos fora da B3 não entram;
     - `pacing` nulo;
     - `spending.consumption` igual a `500`;
     - `budgetUse` `toBeCloseTo(500 / 1_234.56, 10)`;
     - `cashMonth` `toMatchObject` `{ b3Dividends: 1_234.56, inflows: 11_434.56, result: 17_934.56,
       covered: 0, carryOut: 17_934.56 }`.
   - O topo, que este teste não cobre, mostra "Os proventos pagaram os gastos e sobraram
     R$ 734,56.".
6. **"mês fechado com prejuízo: o reembolso não entra no teto e a reserva não paga"**
   - Entrada: `view({ requestedMonth: "2026-09", entries: [...ENTRIES, entry("reembolso-convenio",
     500, "2026-09-20", "IN")], dividends: [{ paidAt: day("2026-09-15"), amount: 1_000 }] })`.
   - Esperado:
     - `budget` igual a `1_000`;
     - `budgetUse` igual a `3`;
     - `spending.consumption` igual a `3_000`;
     - `cashMonth` `toMatchObject` `{ inflows: 11_500, consumption: 3_000, result: 8_500, covered:
       0, carryOut: 8_500, reserveEnd: 5_000 }`.
   - O topo mostra "Gastou R$ 2.000,00 a mais do que os proventos.".
7. **"mês fechado sem proventos: sem teto"**
   - `view({ requestedMonth: "2026-10" })`: `budget` e `budgetUse` nulos.
8. **"o teto não mexe no caixa: a cobertura pela reserva segue o replay"**
   - Entrada: `view({ requestedMonth: "2026-09", entries: [entry("moradia", 3_000,
     "2026-09-10")], dividends: [{ paidAt: day("2026-09-15"), amount: 1_000 }] })`.
   - Esperado:
     - `budget` igual a `1_000`;
     - `budgetUse` igual a `3`;
     - `cashMonth` `toMatchObject` `{ inflows: 1_000, result: -2_000, covered: 2_000, carryOut: 0,
       reserveEnd: 3_000 }`.
9. **"o mês da view é o do replay"**
   - Para cada `m` de `["2026-09", "2026-10", "2026-11"]`:
     - `const replay = replayCashFlow({ now: NOW, settings: SETTINGS, entries: ENTRIES,
       customCategories: [], dividends: YEAR })`;
     - `const seen = view({ requestedMonth: m, dividends: YEAR })`.
   - Esperado:
     - `seen.cashMonth` `toEqual` `replay.months.find((item) => item.month === m)`;
     - `seen.history` `toEqual` `cashFlowHistory(replay.months, m)`.

Comando: `npx vitest run src/features/cash-flow/domain/view.test.ts`.

---

## Passo 3: o rótulo do semáforo (`insights.ts`)

`monthHealth` está em `src/features/cash-flow/domain/insights.ts:139-162`. Hoje nenhum componente o
chama (só o teste), mas ele faz parte da leitura.

- Em `insights.ts:158`, `"Passou do teto"` passa a ser `"Passou dos proventos"`.
- O comentário (`:139-142`) passa a dizer que o teto é o dos proventos.
- Os outros rótulos não mudam. "Gastou mais do que entrou" continua, porque mede a capacidade do
  replay.

Teste em `insights.test.ts:198-203`:

- novo título: "mês fechado acima dos proventos, com capacidade positiva, é atenção";
- entrada: `{ capacity: 100, closed: true, pacing: null, budgetUse: 1.1 }`;
- esperado: `{ tone: "warn", label: "Passou dos proventos" }`.

Comando: `npx vitest run src/features/cash-flow/domain/insights.test.ts`.

---

## Passo 4: comentários soltos

- `src/features/cash-flow/domain/types.ts:63` passa a dizer: "Sem uso desde 2026-11-29: o teto
  vem dos proventos da B3 (`view.budget`, spec 2026-12-01)."
- `src/features/cash-flow/components/settings-dialog.tsx:39` passa a dizer: "O teto saiu da
  configuração (2026-11-29): vem dos proventos (spec 2026-12-01)."
- `src/features/cash-flow/components/settings-dialog.tsx:46`: troque "(o teto é a soma das entradas
  do mês)" por "(o teto vem dos proventos)".

---

## Passo 5: as frases do topo (`hero-card.tsx`)

A função `headline` está em `src/features/cash-flow/components/hero-card.tsx:57-134`. Faça assim:

- Apague a variável `base` e o comentário dela (`:63-64`). `headline` deixa de ler `cashMonth`.
  `HeroView` (`:35-51`) não muda, porque o resto do card usa `cashMonth`.
- Importe `fromCents` e `toCents` de `../domain/money` para a diferença do mês fechado.
- O JSDoc de `headline` passa a dizer: "quanto ainda dá para gastar vivendo dos proventos
  (spec 2026-12-01). No mês aberto, o ritmo contra a média; num mês fechado, os proventos do mês
  menos o consumo."

Os ramos, na ordem do código:

| Situação | `tone` | Título | Detalhe |
| --- | --- | --- | --- |
| `pacing` com `remaining <= 0` | `loss` | `Passou <span class="text-loss">{money(-remaining)}</span> da média dos proventos.` | `Faltam {days(daysLeft)} · gastou {money(spent)} de {money(available)}` |
| `pacing` no ritmo (`HEALTHY`) ou acima dele (`WARNING`) | `gain` ou `warn` | igual ao de hoje: `Pode gastar {money(dailyTarget)} por dia.` (o span `text-gain` ou `text-warn`) | `Faltam {days(daysLeft)} · {money(remaining)} livres de {money(available)}, a média dos proventos` mais ` · acima do ritmo` quando `warn` |
| `budget === null` (aberto sem média, ou fechado sem provento) | `neutral` | `Sem proventos para servir de teto.` (o mesmo texto nos dois casos) | `Gastou {money(spending.consumption)}` |
| fechado, `left = fromCents(toCents(budget) − toCents(spending.consumption)) >= 0` | `gain` | `Os proventos pagaram os gastos e sobraram <span class="text-gain">{money(left)}</span>.` | `Gastou {money(spending.consumption)} de {money(budget)} em proventos` |
| fechado, `left < 0` | `loss` | `Gastou <span class="text-loss">{money(-left)}</span> a mais do que os proventos.` | o mesmo detalhe do lucro |

Notas:

- No mês aberto, `budget` não nulo implica `pacing` não nulo, porque a view calcula o ritmo sempre
  que há teto em `isCurrent`. Por isso o ramo do mês fechado só roda em mês fechado.
- Com os números dos testes do passo 2:
  - aberto (caso 1): "Pode gastar R$ 1.203,00 por dia." / "Faltam 4 dias · R$ 4.812,00 livres de
    R$ 7.812,00, a média dos proventos";
  - fechado com lucro (caso 5): "Os proventos pagaram os gastos e sobraram R$ 734,56." / "Gastou
    R$ 500,00 de R$ 1.234,56 em proventos";
  - fechado com prejuízo (caso 6): "Gastou R$ 2.000,00 a mais do que os proventos." / "Gastou
    R$ 3.000,00 de R$ 1.000,00 em proventos".
- `formatPercent` continua importado, porque o `HistoryDialog` o usa.
- Não mexa no resto do card: "Sobrou para investir", o saldo, "Proventos cobrem", a reserva, o
  histórico, "Aportar a sobra" e o calendário. O `futureLabel` do `DayPanel` (`:154-155`) continua
  usando `pacing.dailyTarget`.

Este passo não tem teste unitário: componentes de UI só têm testes de módulos puros. A verificação
é visual (passo 7).

---

## Passo 6: as regras do projeto

### `.claude/rules/pages-fluxo-de-caixa.md`

Na linha 15 (Rules), troque o trecho de "The budget is not configured since 2026-11-29 …" até
"…the carried balance adds to the budget, as the external spec asked." por:

> The budget (the ceiling) comes from the B3 dividends since 2026-12-01 (spec
> `2026-12-01-teto-pelos-proventos-design.md`, the owner's choice). It replaced the rule of
> 2026-11-29, "the month's inflows".
>
> - In the open month, it is the monthly average of the 12 closed months before it
>   (`averageMonthlyDividends`, the same as the forecast). That average covers every stored
>   dividend, also those before `startMonth`, and always divides by 12.
> - In a closed month, it is the B3 dividends paid in it (`cashMonth.b3Dividends`). Salary,
>   reimbursements and non-B3 income stay out.
> - `dividendCeiling` (`domain/pacing.ts`) gives `view.budget`. It is null when zero; then there is
>   no pacing and the top says "Sem proventos para servir de teto.".
> - It only drives the reading (option A): the top sentence, the daily pacing, `budgetUse` and
>   `monthHealth`.
> - The replay still sums every inflow, so the reserve cover, the carried balance, the turnover and
>   "Sobrou para investir" don't change.
> - Configurar doesn't ask for it (`monthlyBudget` stays in the document, unused).
> - The pacing has the fixed bills in the expected curve, so rent on day 1 doesn't trigger Atenção.
> - The carried balance no longer adds to the available amount: it would bring the salary back
>   into the ceiling.

Na linha 17 (Layout since the committee), troque `the pacing sentence ("Pode gastar R$ X por dia."
or "Passou R$ X do que entrou.", a closed month "Gastou …")` por:

> the pacing sentence against the dividends ("Pode gastar R$ X por dia." with "… livres de R$ T, a
> média dos proventos", or "Passou R$ X da média dos proventos."; a closed month "Os proventos
> pagaram os gastos e sobraram R$ X." or "Gastou R$ X a mais do que os proventos."; without
> dividends "Sem proventos para servir de teto.")

### `.claude/rules/tests.md`

No item do fluxo de caixa (linha 50):

- `pacing.test.ts (the spec's cases, no budget, …)` passa a ser `pacing.test.ts` (the spec's cases,
  no budget, rent on day 1 without Atenção, ≤ 0 exceeded, the daily target rounded down, the
  available amount without the carried balance, and `dividendCeiling`: the 12 closed months'
  average in the open month without the current or older months, ÷ 12 with a short history, the
  cent, the month's own dividends in a closed month, null without dividends).
- `view.test.ts (the budget as the month's inflows and no pacing without them, …)` passa a ser
  `view.test.ts` (the dividend ceiling, spec `2026-12-01-teto-pelos-proventos-design.md`: the
  open month's average without the salary, the carried balance not added, no history and no
  pacing, a closed month with profit and loss by its B3 dividends only (non-B3 income and the
  reimbursement out), the reserve cover and the view's month equal to the replay's; 23h30 on the
  last day still the São Paulo month, …). Mantenha o resto da frase.
- No trecho dos cartões, `view.test.ts (pacing and the closed month's budget use by purchases, …)`
  fica como está.

---

## Passo 7: verificação

Rode na raiz `C:\workspace\koinos`, nesta ordem, e corrija até tudo passar:

```bash
npm run format:check   # se acusar, npm run format e conferir o diff
npm run lint
npm run typecheck
npm test
npm run build          # sem .env.local, use os valores fictícios de .github/workflows/ci.yml
```

Conferência visual, com as ferramentas do Claude in Chrome (nunca o chrome-devtools):

- `npm run dev` e abra `/fluxo-de-caixa`. Hoje (2026-12-01) é o mês aberto de dezembro: o topo deve
  mostrar "Pode gastar R$ … por dia." e "… livres de R$ 7.8…, a média dos proventos" (o design
  estima cerca de R$ 7.812).
- Abra `/fluxo-de-caixa?mes=2026-11`, um mês fechado: o topo deve mostrar "Os proventos pagaram os
  gastos e sobraram R$ …" ou "Gastou R$ … a mais do que os proventos.", com o detalhe "Gastou R$ A
  de R$ P em proventos".
- "Sobrou para investir", o saldo e a reserva devem ter os mesmos valores de antes.
- O dev server lê o banco de produção. Só abra as páginas: não grave nada nem clique em
  virada, fixos ou configuração.

## Critérios de aceite

- `budget` vem de `dividendCeiling`. O replay (`replayCashFlow`/`cashFlowMonths`) não foi alterado:
  o caso 9 do passo 2 passa.
- `dailyPacing` não tem mais `carryIn` no tipo nem na soma.
- As frases do topo são exatamente as da tabela do passo 5.
- O rótulo "Passou dos proventos" está em `monthHealth`.
- `forecast.ts` e `cash-month.ts` estão sem mudanças.
- As regras `pages-fluxo-de-caixa.md` e `tests.md` descrevem a regra nova.
- `format:check`, `lint`, `typecheck`, `test` e `build` passam.

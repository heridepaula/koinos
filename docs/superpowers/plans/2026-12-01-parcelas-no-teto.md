# Parcelas no teto pelos proventos: plano de implementação

> **Para quem executa:** use `superpowers:executing-plans`. Os passos dependem uns dos outros; siga a
> ordem das tarefas. Cada passo usa `- [ ]`. Não faça commit sem perguntar ao dono: o push no `main`
> vai para produção.

**Pedido do dono (2026-12-01), literal:**

- "dezembro não está contemplando as parcelas da fatura?"
- "Não esqueça que fatura fechada vale mais que parcelas e gastos no mês."
- "Mesmo assim, precisamos evidenciar na fatura quanto veio de gasto novo e quanto veio de parcelas já
  feitas."

**Base:** `docs/superpowers/specs/2026-12-01-teto-pelos-proventos-design.md`, opção A: só a leitura
muda. O replay (`cashFlowMonths`), a cobertura pela reserva, o saldo levado, a virada e o "Sobrou para
investir" ficam como estão. Também não mudam a página Gastos, o calendário do mês, a previsão dos
meses futuros e a saída de `installmentOutlook`.

**Objetivo:** criar uma regra única para o consumo que é medido contra o teto dos proventos. Ela
alimenta o ritmo diário, o `budgetUse`, o `monthHealth` e a frase do topo. A regra tem de cumprir três
exigências:

1. A fatura fechada vale mais que a projeção e que o gasto do mês por data.
2. O mês aberto inclui as parcelas que ainda vão cair.
3. A fatura mostra quanto é gasto novo e quanto é parcela já feita.

Nada pode ser contado duas vezes de um mês para o outro.

---

## 1. A premissa conferida

O dono está certo: dezembro não conta as parcelas. Hoje o consumo do teto vem de
`spendingOf({ entries, lines: [...cardPurchases.lines, ...monthBank] })` (`domain/view.ts:313-317`).
Esse cálculo pega só as compras do cartão com `tx.date` no mês (`monthPurchases`,
`domain/card-month.ts:162-177`). As parcelas que ainda vão cair não existem como transação, porque a
Pluggy não guarda as futuras (PENDING, número > 1). Por isso nunca entram no teto. A projeção delas
existe (`installmentOutlook`, `view.installments`), mas só abastece os meses de previsão.

Três fatos medidos tornam impossível somar as parcelas por data sem errar:

- **As datas das parcelas 2+ não servem.** Na fatura BLACK de 23/11, 21 das 39 parcelas têm data fora
  de novembro. Com a regra por data, essas parcelas caíram em meses antigos, ou em nenhum mês: o
  setembro do exemplo do §3.2 ganha uma parcela de novembro.
- **Os cartões fecham em dias diferentes.** O BLACK fecha por volta do dia 23 e o Amazon por volta dos
  dias 16 a 18. As compras feitas entre o fechamento e o fim do mês ficam na fatura do mês seguinte.
- **Uma parcela pode ser relançada no ciclo aberto** com status POSTED. É o caso do teste de
  `installments.test.ts` em que a parcela 3/4 vem datada de 25/11 na fatura "dez". A projeção já evita
  contá-la duas vezes (`purchaseKey#number`, `domain/installments.ts:104-115`).

## 2. As alternativas

### (a) Gasto por data + projeção 2+ nos cartões abertos + a fatura real no lugar das compras do ciclo nos cartões fechados

**Rejeitada: conta duas vezes de um mês para o outro.** A fatura que fecha em 23/11 cobre de 24/10 a
23/11. Novembro troca as compras desse ciclo pela fatura. Mas as compras de 24/11 a 30/11 continuam
contando em novembro pela data, e voltam a contar em dezembro, dentro da fatura de 23/12. O mesmo
acontece com 24/10 a 31/10: contam em outubro pela data e de novo na fatura de novembro.

No exemplo do §3.2, a parte do cartão daria R$ 650 em novembro e R$ 350 em dezembro, depois que a
fatura de dezembro fechar. São R$ 1.000 contra R$ 700 de cobranças reais.

### (b) Somar a projeção só quando a fatura do mês está aberta; meses fechados seguem por data

**Rejeitada, por três motivos:**

- Contraria o dono: num mês fechado, a fatura fechada vale mais.
- Por data, uma parcela 2+ cai no mês em que a Pluggy a datou. Quando é lançada, muda meses antigos
  já fechados; é o caso das 21 de 39.
- Dentro do mês aberto, uma parcela relançada no ciclo aberto conta pela data e de novo na projeção,
  porque a projeção não tira o que já foi lançado.

### (c) Escolhida: o teto lê o mês pelas faturas, como o replay

> **Consumo do teto no mês M** é calculado numa única chamada de `spendingOf`, sobre:
>
> - os lançamentos manuais de M e os Pix e boletos de M, pela data, como hoje;
> - as faturas que fecharam em M, com as linhas e os "Outros da fatura" (`billLines`), exatamente como
>   no replay;
> - **só no mês corrente**, a **fatura aberta estimada** de cada cartão cuja próxima fatura fecha em M.
>
> **Fatura aberta estimada** = as compras e os estornos já lançados no ciclo aberto, sem repasse,
> mais as parcelas de compras antigas que vão cair nessa fatura e ainda não foram lançadas.

Por que essa é a regra:

- **Nada conta duas vezes.** Cada cobrança pertence a uma fatura só, e cada fatura a um mês só: o do
  fechamento, ou o corrente enquanto está aberta. A data da Pluggy só decide se uma compra está no
  ciclo aberto; ela não decide o mês.
- **A fatura fechada vale mais.** Quando o cartão fecha, a estimativa sai e a fatura real entra, no
  mesmo mês.
- **O mês aberto tem as parcelas que ainda vão cair**, pela projeção que já existe.
- **Num mês fechado, o consumo do teto é igual a `cashMonth.consumption`.** O topo e o "Sobrou para
  investir" passam a falar do mesmo gasto. Hoje são números diferentes.
- **Pagamento atrasado de fatura não faz diferença.** O modelo não olha a data do pagamento, só o
  fechamento.

O que muda por consequência (dúvidas para o dono no §9):

- O ritmo deixa de ser "pelas compras do mês". Isso reverte o item 2 das decisões de 2026-11-28 da spec
  dos cartões. Também desfaz o "mesmo número do ritmo" da página Gastos, combinado pelo comitê de
  2026-11-29.
- A página Gastos e o calendário continuam pela data da compra. O número deles passa a ser diferente do
  número do teto.
- No dia 1º, dezembro já começa com as compras feitas desde o último fechamento: de 24/11 em diante no
  BLACK e de cerca de 18/11 no Amazon.
- Depois que um cartão fecha dentro do mês corrente, as compras novas nele vão para a fatura do mês
  seguinte. Elas deixam de mexer no ritmo do mês.

## 3. A regra em detalhe

### 3.1 Definições

**Ciclo aberto de um cartão (conta `CREDIT`).** Use as faturas com `billClosingDay(bill) <= today`.
Chame de L a mais recente. Uma transação está no ciclo aberto quando tem
`kind ∈ {CHARGE, REFUND}`, não é repasse (`passThroughIds`), o `billId` dela não é de fatura fechada, e
mais uma destas condições:

- existe L e `date > L.closedOn`; esse é o filtro de `installments.ts:110-113`, generalizado de
  "parcelada" para "compra ou estorno";
- existe L, a transação é `PENDING`, não tem `billId` e `date == L.closedOn` (decisão do dono de
  2026-12-01, depois da Tarefa 0): a Pluggy lança no dia do fechamento, depois do corte, compras que o
  banco põe na fatura seguinte. Foram 6 no BLACK, R$ 338,28, todas de 23/11. Esse é o único caso em que
  o dia do fechamento entra; uma compra `POSTED` ou com `billId` de fatura fechada continua fora;
- não existe L e a data cai no mês corrente. Sem fatura fechada, nada mostra onde o ciclo começou, e
  essa regra é a mesma de hoje.

**Mês da fatura aberta (`openMonth`).** É o mês seguinte ao do fechamento de L; sem L, é o mês
corrente. Se esse mês ficar **antes** do mês corrente, a fatura atrasou na Pluggy e o mês passa a ser
o corrente.

**Parcelas por vir da fatura aberta (`pending`).** São as parcelas que `installmentOutlook` já projeta
para a primeira fatura seguinte (`firstNumber` de cada `Pending`), tirando as que já estão lançadas no
ciclo aberto, isto é, cuja chave `purchaseKey(tx)#firstNumber` está entre as do ciclo aberto. Com isso,
as parcelas que vêm de uma compra do próprio ciclo aberto ficam de fora, porque essa compra já é um
item. Sobram as parcelas `number + 1` das compras da última fatura fechada que o banco ainda não
relançou. Todas elas têm número >= 2.

**Parcela já feita.** É um item com parcela "n/N" e `n >= 2` (`isCarriedInstallment`), com valor
positivo e categoria de consumo. Todo item de `pending` também conta. Esse critério é o mesmo de
`carriedInstallments` (`domain/spend-items.ts:225-238`). Ele lê só o número, então as datas erradas da
Pluggy não o afetam.

**Comprometido (`committed`).** É o consumo em categorias **não fixas** que já estava decidido antes do
dia 1º do mês. Entram os itens das faturas do mês (fechadas e abertas), sem repasse, que sejam parcela
já feita ou que tenham data anterior ao dia 1º de M, mais todos os itens de `pending`. Cada item conta
uma vez. As categorias fixas ficam fora porque já entram inteiras em `fixed`; é o caso da escola em
`educacao`. "Outros da fatura" não entra, porque não tem data. O resultado tem piso 0. A curva
esperada do ritmo trata esse valor como trata as contas fixas, para o dia 1º não acusar Atenção (§3.3).

### 3.2 Exemplo de dupla contagem (o caso dos testes)

O cartão BLACK fecha no dia 23. A fatura `bn` fecha em 23/11 e traz:

- R$ 100 de 28/10;
- R$ 200 de 10/11;
- a parcela 2/3 do COLCHAO, R$ 50, **datada de 15/09** (data errada).

Depois disso há R$ 300 de 26/11 sem fatura, no ciclo aberto. A projeção põe a parcela 3/3 do COLCHAO,
R$ 50, em dezembro. Os lançamentos manuais são os de `view.test.ts`: moradia R$ 3.000 em 10/09 e em
01/11, e lazer R$ 500 em 20/10.

| Mês | Hoje (por data) | (a) | (c) escolhida |
| --- | --- | --- | --- |
| Set | 3.000 + 50 = 3.050 | 3.050 | **3.000** |
| Out | 500 + 100 = 600 | 600 | **500** |
| Nov | 3.000 + 200 + 300 = 3.500 | 3.000 + 350 + 300 = 3.650 | **3.000 + 350 = 3.350** |
| Dez (em 01/12) | 0, sem parcela | 0 + 50 = 50 | **300 + 50 = 350** |
| Dez (em 24/12, `bd` fechada com 300 + 3/3) | 0 | 350 (a fatura real) | **350** (a fatura real) |
| Soma do cartão | 700, em meses errados | 1.000 | **700** |

### 3.3 O ritmo com o comprometido

`expected = (fixed + committed + (available − fixed − committed) × day/daysInMonth) / available`

`fixed + committed` é limitado a `available`, e tudo é calculado em centavos. Sem `committed`, ou com
ele igual a 0, a curva continua a mesma de hoje.

### 3.4 A fatura em partes

`CardBillView.split = { newSpend, installments }` é calculado sobre os itens sem repasse, de qualquer
categoria:

- `installments` = Σ das cobranças (valor > 0) com `isCarriedInstallment`;
- `newSpend` = Σ dos itens (estornos inclusos) − `installments`.

Invariante, em centavos: `newSpend + installments + other === spending`. O "Outros da fatura" fica como
a terceira parte, separada.

A fatura aberta estimada também tem `split`, com `other = 0` e `pending` dentro de `installments`.

## 4. Decisões do construtor (o dono pode corrigir)

1. A regra (c) vale para **todo** mês. No mês fechado, o consumo do teto é o mesmo do replay.
2. A fatura aberta estimada entra só no mês corrente. Um mês fechado não tem fatura aberta.
3. A fatura que atrasou na Pluggy conta no mês corrente (regra do `openMonth`).
4. Uma transação sem `billId` e com data anterior ao último fechamento é órfã: não entra no teto, como
   já não entra no replay. A Tarefa 0 mediu: não há nenhuma anterior. As 6 do dia do fechamento
   (PENDING, `date == L.closedOn`) entram no ciclo aberto, por decisão do dono (§3.1). O mesmo critério
   vale para o laço das parcelas em `cardCycles`, para `posted` e `open` não divergirem.
5. O "Outros da fatura" é uma terceira linha. Não é gasto novo nem parcela.
6. Os estornos ficam no gasto novo. "Parcelas já feitas" soma só as cobranças, como
   `carriedInstallments`.
7. O DTO não ganha a lista da fatura aberta. Só `view.spending` aumenta. Mostrar a fatura aberta como
   linha nos lançamentos fica para uma pergunta ao dono (§9).
8. O ciclo aberto passa a ser calculado num lugar só (`domain/card-cycle.ts`), usado pela projeção e
   pela fatura aberta. A saída de `installmentOutlook` não muda.
9. `InstallmentItem` não ganha campo. A fatura aberta lê os `Pending` direto do ciclo e não casa itens
   pelo nome do cartão.
10. A spec de 2026-12-01 ganha um adendo com esta regra, e o §6.3 da spec dos cartões ganha uma nota
    dizendo que foi substituído.

## 5. Review Focus

- **Dupla contagem entre meses.** A soma, mês a mês, da parte do cartão no teto tem de ser igual à soma
  das cobranças distintas mais as parcelas projetadas e ainda não lançadas. É o teste do §3.2.
- **Fatura fechada × aberta do mesmo cartão.** Nunca entram as duas no mesmo mês. Depois do
  fechamento, a estimativa vai para o mês seguinte.
- **Um cartão fechado e outro aberto no mesmo mês.** Entram a fatura real de um e a estimativa do
  outro.
- **Parcela relançada no ciclo aberto,** com data nova ou antiga. Conta uma vez.
- **Parcela 1 comprada no ciclo aberto.** Já é item, então não volta como `pending`.
- **Repasse.** Fica fora da fatura aberta, do `split` e do comprometido.
- **Mês fechado:** `spending.consumption === cashMonth.consumption`,
  `spending.fixed === cashMonth.fixedConsumption` e `spending.installments === carriedInstallments`.
- **O replay não muda.** `cashMonth`, `history`, `carryOut`, `reserveEnd` e `turnover` têm de ficar
  idênticos antes e depois.
- **Sem cartão,** o resultado é igual ao de hoje.
- **O DTO não leva id interno nem da Pluggy.** Continua valendo `not.toContain('"b1"')`.

## 6. Arquivos

Todos os caminhos ficam em `src/features/cash-flow/`, salvo quando indicado.

| Arquivo | O que muda |
| --- | --- |
| `domain/card-cycle.ts` (novo) | `purchaseKey`, `PendingInstallment` e `cardCycles`, extraídos de `installments.ts:48-60` e `:70-123` |
| `domain/card-cycle.test.ts` (novo) | o ciclo aberto, o `openMonth` e as chaves lançadas |
| `domain/installments.ts` | `installmentOutlook` (`:62-163`) passa a usar `cardCycles`; a saída é a mesma |
| `domain/card-month.ts` | `isCarriedInstallment`, `BillSplit`, `CardBillView.split` (`:34-56`, preenchido em `:133-147`), `OpenBillView` e `openBills` |
| `domain/card-month.test.ts` | `split` na B3 e no repasse; `describe("openBills")`; `isCarriedInstallment` |
| `domain/spend-items.ts` | `carriedInstallments` (`:231`) usa `isCarriedInstallment` |
| `domain/spend-items.test.ts` | o objeto da fatura (`:40-56`) ganha `split` |
| `domain/pacing.ts` | `dailyPacing` (`:28-65`) aceita `committed?`; `Pacing` (`:11-26`) ganha `committed` |
| `domain/pacing.test.ts` | os casos do comprometido |
| `domain/insights.test.ts` | o `Pacing` literal (`:22-31`) ganha `committed: 0` |
| `domain/ceiling-spending.ts` (novo) | `CeilingSpending` e `ceilingSpending` |
| `domain/ceiling-spending.test.ts` (novo) | a soma, as parcelas, o comprometido, o filtro do mês |
| `domain/view.ts` | `spending: CeilingSpending` (`:157`); a fatura aberta e o consumo do teto (`:310-317`); `pacing` (`:392-400`), `budgetUse` (`:402`), `spending` (`:428`) |
| `domain/view.test.ts` | `:363-373` invertido, `:384`, `:396-397` e `:420` mudam; um `describe` novo |
| `components/card-bill-dialog.tsx` | as linhas "Gasto novo" e "Parcelas já feitas" (`:72-101`) |
| `components/hero-card.tsx` | a linha da divisão (`:54`, `:63-137`, `:168-169`) |
| `.claude/rules/pages-fluxo-de-caixa.md` | as linhas 19, 22, 25, 27, 29 e 33 |
| `.claude/rules/tests.md` | as linhas 50 e 51 |
| `docs/superpowers/specs/2026-12-01-teto-pelos-proventos-design.md` | adendo "Parcelas e faturas no teto (2026-12-01)" |
| `docs/superpowers/specs/2026-11-28-cartoes-pluggy-design.md` | nota no §6.3 (linha 204) |

`index.ts` não muda. Os tipos novos ficam dentro da feature, e `CeilingSpending` chega à UI pelo
`ConfiguredCashFlowView`.

## 7. Tarefas

### Tarefa 0: medir nos dados reais (só leitura, antes de qualquer código)

**Medido em 01/12** (script de leitura fora do repo, contra `koinos`; a tela no Chrome não foi aberta):

- **Hoje, pelo `buildCashFlowView`** (reproduz o que o dono viu):
  - dezembro: teto R$ 7.829,16, consumo R$ 90,00, `dailyTarget` R$ 249,65 e `remaining` R$ 7.739,16;
  - novembro: teto R$ 6.661,64, `spending.consumption` R$ 14.716,80, `cashMonth.consumption`
    R$ 15.587,68 (fixas R$ 2.009,44), `budgetUse` 2,209, parcelas carregadas R$ 3.100,74, `carryOut` 0.
- **Os R$ 15.587,68 não são o gasto das faturas.** É o `cashMonth(2026-11).consumption`: lançamentos +
  Pix e boletos (R$ 5.826,75 na conta) + linhas de consumo das duas faturas fechadas em novembro (BLACK
  R$ 9.192,51 e Amazon R$ 568,42, soma R$ 9.760,93). A frase do plano estava imprecisa; os números são
  coerentes. A diferença para o `spending.consumption` de hoje (R$ 14.716,80) é a regra por data, que
  esta mudança remove.
- **Órfãs (decisão 4):** Amazon 0. BLACK 6, todas PENDING, à vista, sem `billId`, de 23/11 (o dia do
  fechamento), R$ 338,28 (AUTOPISTA FERNAO DIAS 3,70 x2; AUTO POSTO METROPOLIT 193,35; DROG JOSE
  AUGUSTO 29,59; DL UBERRIDES 41,96; UBER TRIP 65,98). Nenhuma com data anterior a 23/11. O dono decidiu
  que entram no ciclo aberto (§3.1).
- **Ciclo aberto de dezembro, sem as 6 do dia 23:** BLACK 26 itens, X = R$ 2.158,82, C = 0, Pp = 0,
  parcelas 1 lançadas R$ 489,14; Amazon 4 itens, X = 0, parcelas 1 R$ 154,19. Pn = R$ 3.123,74 (BLACK
  2.760,60 + Amazon 363,14: as 38 e as 8 parcelas da fatura L com `number < total`).
- **Projeção de dezembro:** R$ 3.767,07 = Pn 3.123,74 + parcelas 1 lançadas 643,33. Confere.
- **Fatura BLACK de 23/11:** 39 parcelas 2+, R$ 2.622,89, 21 com data fora de novembro. Amazon de 16/11:
  10 parcelas, R$ 477,85, 7 fora de novembro. Confere.

Use o MongoDB MCP, que é só leitura (`connectionId: "preconfigured"`, coleções `card_bills` e
`card_transactions`). Se preferir um script descartável fora do repo, só leia: `MONGODB_URI` aponta
para produção.

- [ ] Abra `/fluxo-de-caixa` (dezembro) e `/fluxo-de-caixa?mes=2026-11` no Claude in Chrome e anote o
      que aparece hoje:
  - dezembro: R$ 249,65 por dia, "R$ Y livres de R$ T";
  - novembro: "Gastou R$ 14.716,80 de R$ P em proventos", o "Sobrou para investir" e o gasto das duas
    faturas de novembro.
- [ ] Para cada conta CREDIT, ache a última fatura fechada L (`closingDate <= 2026-12-01`). Conte as
      transações CHARGE/REFUND cujo `billId` é nulo ou de fatura não fechada e cuja `date` é
      `<= L.closingDate`. São as órfãs da decisão 4.
  - **Esperado:** 0, ou só parcelas 2+ de compras da fatura L, que a projeção já cobre.
  - **Se houver compra à vista ou parcela 1:** pare e avise o dono com a lista (descrição, data, valor,
    `billId`).
- [ ] Para cada cartão, meça o ciclo aberto de dezembro:
  - X, a soma das compras − estornos **não parceladas**;
  - C, a parte de X datada em 01/12;
  - Pp, as parcelas 2+ já lançadas;
  - Pn, as parcelas 2+ por vir (as da fatura L com `number < total` que ainda não foram relançadas).
- [ ] Confira que a projeção de dezembro, R$ 3.767,07, é igual a Pp + Pn + as parcelas 1 lançadas no
      ciclo aberto. Se não for, anote a diferença e investigue antes da Tarefa 1.
- [ ] Anote os números no topo desta tarefa, num bloco "Medido em 01/12".

**O que esperar depois da mudança, com esses números:**

- **Dezembro, em 01/12.** Hoje, `remaining = T − gasto por data ≈ 249,65 × 31 ≈ R$ 7.739`. Depois:
  - `remaining ≈ 7.739 + C − X − 3.767,07`;
  - `dailyTarget ≈ R$ 128,13 − (X − C)/31`. R$ 128,13 é o teto da estimativa, quando todo o X é de
    01/12;
  - a linha nova diz "R$ (consumo − I) de gasto novo + R$ I de parcelas já feitas · R$ Pn delas ainda
    vão cair na fatura", com I = Pp + Pn (só as de consumo).
- **Novembro.** O consumo do teto deixa de ser R$ 14.716,80 e passa a ser `cashMonth(2026-11).consumption`
  = os lançamentos de consumo + os Pix e boletos + as linhas de consumo das duas faturas fechadas em
  novembro (BLACK 23/11 e Amazon por volta de 17/11). O número medido para as faturas de novembro foi
  R$ 15.587,68; confirme na Tarefa 0.
  - "Gastou R$ X a mais do que os proventos" sobe ou desce na mesma medida.
  - Agora ele fecha com o "Sobrou para investir" do mesmo mês.
- **Fatura BLACK de 23/11.**
  - "Parcelas já feitas" = R$ 2.622,89 (39 parcelas).
  - "Gasto novo" = soma dos itens − 2.622,89.
  - As 21 datas fora de novembro não mudam nada, porque a divisão é pelo número da parcela.

### Tarefa 1: o ciclo aberto num lugar só (refatoração sem mudar resultado)

**Arquivos:** `domain/card-cycle.ts` (novo), `domain/card-cycle.test.ts` (novo) e
`domain/installments.ts`.

**Interfaces:**

```ts
// domain/card-cycle.ts (puro; só importa @/features/credit-cards, @/shared/lib/time, ./money, ./pass-through, ./card-categories para o tipo CardRule)
export const purchaseKey: (tx: CardTransaction) => string; // movido de installments.ts:59-60, igual
export type PendingInstallment = { tx: CardTransaction; card: string; firstMonth: string; firstNumber: number }; // o Pending de installments.ts:48-54
export type CardCycle = {
  account: CardAccount;
  /** O fechamento da última fatura fechada até hoje; nulo sem fatura fechada. */
  lastClosedOn: Date | null;
  /** O mês da fatura aberta (§3.1), nunca antes do mês corrente. */
  openMonth: string;
  /** Compras e estornos do ciclo aberto, sem repasse (§3.1). */
  open: CardTransaction[];
  /** O que installmentOutlook projeta deste cartão: exatamente os Pending de hoje. */
  pending: PendingInstallment[];
  /** `purchaseKey(tx)#number` das compras parceladas do ciclo aberto. */
  posted: ReadonlySet<string>;
};
export function cardCycles(input: {
  today: Date;
  accounts: readonly CardAccount[];
  bills: readonly CardBill[];
  transactions: readonly CardTransaction[];
  rules: readonly CardRule[];
}): CardCycle[];
```

- [ ] **Testes primeiro, em `card-cycle.test.ts`.** Use os mesmos construtores de
      `installments.test.ts`: hoje = 29/11, fatura OCT fechando em 23/10 e NOV fechando em 23/11.
  1. Ciclo aberto. Transações:
     - 300 em 26/11 sem `billId` (entra);
     - 60 em 23/11 sem `billId`, `PENDING` (o dia do fechamento: entra);
     - 70 em 23/11 sem `billId`, `POSTED` (fica fora);
     - −20 em 27/11, estorno (entra);
     - PAYMENT −500 em 27/11 (fica fora);
     - 100 em 10/11 na NOV (fica fora);
     - 80 em 25/11 com `billId` de uma fatura que fecha em 23/12 e ainda não fechou (entra);
     - 40 em 20/11 sem `billId` (órfã, fica fora).

     Saída: `open.map(t => t.amount)` em qualquer ordem é `[300, 60, -20, 80]`;
     `lastClosedOn = 2026-11-23`; `openMonth = "2026-12"`.
  2. Sem fatura fechada: uma conta CREDIT sem nenhuma fatura no banco, com compras de 05/11 e de 30/10.
     Saída: `openMonth = "2026-11"`, `open = [a de 05/11]` e `lastClosedOn = null`.
  3. Fatura atrasada: hoje = 01/12/2026, só a OCT (23/10) no banco, e uma compra de 10/11 sem
     `billId`. `openMonth = "2026-12"`, não `"2026-11"`. `open` contém a compra de 10/11.
  4. Repasse: a compra de 300 com regra `repasse` (o formato da regra está em `pass-through.test.ts`)
     fica fora de `open`.
  5. `posted`: uma 3/4 relançada em 25/11 gera `posted` com `...|4#3`. `pending` tem a 3/4 vinda da
     fatura NOV (`firstNumber 3`) e não tem uma segunda entrada da relançada.
  6. Conta BANK não gera ciclo.
- [ ] Implemente `cardCycles`, movendo o laço de `installments.ts:80-123` sem mudar a lógica dos
      `Pending`. `open` e `openMonth` são acréscimos.
- [ ] Troque o laço de `installmentOutlook` por `cardCycles(input).flatMap((c) => c.pending)`. O resto
      da função (`:125-162`) fica igual.
- [ ] `npx vitest run src/features/cash-flow/domain/installments.test.ts` tem de passar **sem mudar o
      teste**. Também rode `card-cycle.test.ts` e `npm run typecheck`.

### Tarefa 2: a fatura em partes e a fatura aberta

**Arquivos:** `domain/card-month.ts`, `domain/card-month.test.ts`, `domain/spend-items.ts` e
`domain/spend-items.test.ts`.

**Interfaces:**

```ts
// domain/card-month.ts
/** "2/10" em diante: parcela de compra de fatura anterior (pelo número, nunca pela data). */
export function isCarriedInstallment(installment: string | null): boolean;
export type BillSplit = { newSpend: number; installments: number };
// CardBillView ganha:  split: BillSplit;   (newSpend + installments + other === spending)
export type PendingItemView = { description: string; category: string; amount: number; number: number; total: number };
export type OpenBillView = {
  card: string;
  institution: string | null;
  /** O mês da fatura aberta (CardCycle.openMonth). */
  month: string;
  lastClosedOn: Date | null;
  /** O já lançado no ciclo, sem repasse, do mais novo ao mais velho. */
  items: CardItemView[];
  /** As parcelas antigas que vão cair nesta fatura e ainda não foram lançadas. */
  pending: PendingItemView[];
  /** items + pending por categoria (linesOf). */
  lines: CardLine[];
  spending: number;
  split: BillSplit;
};
export function openBills(
  input: Categorize & {
    today: Date;
    connections: readonly CardConnectionInfo[];
    bills: readonly CardBill[];
    transactions: readonly CardTransaction[];
  },
): OpenBillView[];
```

- `isSpending` (`:66-67`) pode passar a vir de `card-cycle.ts`, se for exportada de lá. Não deixe
  `card-cycle.ts` importar `card-month.ts`, porque isso cria um ciclo de imports.
- `openBills` monta as contas a partir de `connections.flatMap(c => c.accounts)` e chama `cardCycles`.
  Para cada ciclo:
  - `items` = `open.map(itemOf)`;
  - `pending` = `cycle.pending` sem as que têm `purchaseKey(tx)#firstNumber` em `posted`, com
    `amount = tx.amount`, `number = firstNumber` e `category = cardCategoryOf(...)`;
  - a função devolve só os ciclos com algum item ou alguma parcela por vir.
- `card` e `institution` seguem a mesma regra de `closedBills` (`:113-118`, `:136`).
- Nenhum id da Pluggy (`billId`, `accountId`) entra em `OpenBillView`.

Testes primeiro, em `card-month.test.ts`. Use os construtores do arquivo; `CATS` mapeia
`10000000 → mercado`, `07020003 → educacao` e `08040000 → compras`.

- [ ] **`isCarriedInstallment`:**
  - `null → false`;
  - `"1/10" → false`;
  - `"2/10" → true`;
  - `"10/10" → true`.
- [ ] **`split` da B3** (no teste da `:87`): `view.split` é
      `{ newSpend: 8947.96, installments: 208.05 }`. Em centavos, 894796 + 20805 + 3650 = 919251, que é
      o `spending` em centavos.
- [ ] **Repasse** (`:147`): com a regra, `view.split` é `{ newSpend: 8947.96, installments: 208.05 }`.
      Sem a regra, `plain.split.newSpend` é 9247.96.
- [ ] **`describe("openBills")`**, com `today = day("2026-11-28")`, `bills = [B2, B3]`,
      `connections = [INTER]` e `OPEN`:
  - `tx(null, 120, { date: day("2026-11-25") })`;
  - `tx(null, -20, { date: day("2026-11-26"), categoryId: "08040000" })`;
  - `tx(null, 99.9, { date: day("2026-11-27"), description: "TV", installment: { number: 1, total: 10 } })`.

  Casos:
  1. `transactions = [...TXS, ...OPEN]` devolve uma fatura:
     - `card: "BLACK"`, `institution: "BANCO INTER"`, `month: "2026-12"`;
     - `lastClosedOn: day("2026-11-23")`;
     - 3 itens;
     - `pending: [{ description: "LOJA", category: "educacao", amount: 208.05, number: 3, total: 10 }]`;
     - `lines: [{ mercado, 219.9 }, { educacao, 208.05 }, { compras, -20 }]`;
     - `spending: 407.95`;
     - `split: { newSpend: 199.9, installments: 208.05 }`.
  2. Relançada com data nova. Some
     `tx(null, 208.05, { date: day("2026-11-25"), categoryId: "07020003", installment: { number: 3, total: 10 } })`.
     Resultado: `pending: []`, 4 itens, `spending: 407.95` (não 616) e `split.installments: 208.05`.
  3. Relançada com data antiga: a mesma transação com `date: day("2026-09-10")`. Ela fica fora de
     `items`, `pending` continua com a 3/10 e `spending: 407.95`.
  4. Repasse no ciclo. Some `tx(null, 300, { date: day("2026-11-25"), merchantKey: "BILHUNICO",
     categoryId: "19020000" })` e `tx(null, -300, { kind: "PAYMENT", date: day("2026-11-25") })`,
     com a regra `repasse-adiantado` de `:144`. Resultado: `spending: 407.95`, sem item de transporte.
  5. Fatura atrasada: `bills = [B2]`, `today = day("2026-12-01")` e `transactions = TXS`. Resultado:
     `month: "2026-12"` e `spending: 9156.01`, que é 9000 + 208.05 − 52.04, sem os pagamentos.
     `pending: []`, porque a 2/10 é do próprio ciclo e já está lançada.
  6. Nada lançado no ciclo: `transactions = TXS`, com hoje = 28/11. Resultado: uma fatura com
     `items: []`, `pending` com a 3/10 de 208.05, `spending: 208.05` e
     `split: { newSpend: 0, installments: 208.05 }`. A fatura aberta existe só pela parcela por vir.
  7. Sem nada no ciclo e sem parcela por vir: `bills = [B2]`, `transactions = [TXS[5]]` (só a compra
     da `b2`) e hoje = 28/11. Resultado: `[]`.
- [ ] Implemente `isCarriedInstallment`, o `split` em `closedBills` (`:125-147`, em centavos) e
      `openBills`.
- [ ] Em `spend-items.ts:231`, troque a expressão por `isCarriedInstallment(item.installment)`.
- [ ] Em `spend-items.test.ts`, some `split: { newSpend: <spending − other>, installments: 0 }` ao
      objeto da fatura (`:40-56`), ou o valor certo para os itens dele.
- [ ] Rode `npx vitest run src/features/cash-flow/domain` e `npm run typecheck`.

### Tarefa 3: o consumo do teto e o comprometido no ritmo

**Arquivos:** `domain/pacing.ts`, `domain/pacing.test.ts`, `domain/insights.test.ts`,
`domain/ceiling-spending.ts` (novo) e `domain/ceiling-spending.test.ts` (novo).

**Interfaces:**

```ts
// domain/pacing.ts
export type Pacing = { /* …como hoje… */ committed: number }; // o comprometido usado na curva
export function dailyPacing(input: {
  budget: number | null; consumption: number; fixedConsumption: number;
  /** Consumo não fixo já decidido antes do dia 1º (§3.1); entra inteiro na curva, como as fixas. */
  committed?: number; // padrão 0
  day: number; daysInMonth: number;
}): Pacing | null;

// domain/ceiling-spending.ts
export type CeilingSpending = {
  /** O consumo contra o teto (§3): igual ao do replay num mês fechado. */
  consumption: number;
  fixed: number;
  /** consumption − installments, piso 0. */
  newSpend: number;
  /** Parcelas 2+ de consumo nas faturas do mês (lançadas e por vir). */
  installments: number;
  /** Das parcelas, as que ainda vão cair (só fatura aberta). */
  pending: number;
  committed: number;
};
export function ceilingSpending(input: {
  month: string;
  entries: readonly CashEntry[];   // os do mês
  bank: readonly CardLine[];       // monthBank (tem category e amount)
  bills: readonly CardBillView[];  // as fechadas no mês
  openBills: readonly OpenBillView[]; // filtra month === input.month
  categories: ReadonlyMap<string, CategoryDef>;
}): CeilingSpending;
```

**`ceilingSpending`:**

- `consumption` e `fixed` saem de **uma** chamada a `spendingOf` (`cash-month.ts:177-190`), com
  `lines = [...bills.flatMap(billLines), ...openOfMonth.flatMap(b => b.lines), ...bank]`.
- As parcelas, as por vir e o comprometido seguem o §3.1. "De consumo" segue a mesma regra de
  `carriedInstallments`: categoria desconhecida conta como estilo. "Fixa" é `categories.get(key)?.fixed`.

Testes primeiro:

- [ ] **`pacing.test.ts`:**
  1. `pace({ budget: 6_000, consumption: 1_200, day: 1 })` (dias = 30) dá `status: "WARNING"` e
     `committed: 0`.
  2. Com `committed: 1_200`: `status: "HEALTHY"`, `expected ≈ 1_360 / 6_000` (`toBeCloseTo(…, 10)`) e
     `committed: 1_200`.
  3. `pace({ budget: 6_000, consumption: 4_200, fixedConsumption: 3_000, committed: 1_200, day: 1 })`
     dá `expected ≈ 4_260 / 6_000` e `status: "HEALTHY"`.
  4. `fixed + committed` acima do teto: `pace({ budget: 1_000, consumption: 1_500,
     fixedConsumption: 800, committed: 700, day: 1 })` dá `expected: 1` e `status: "EXCEEDED"`.
  5. O teste do aluguel (`:50-56`) continua igual.
- [ ] **`insights.test.ts:22-31`:** some `committed: 0`.
- [ ] **`ceiling-spending.test.ts`.** Use `buildCategories([], [])` e objetos `CardBillView` e
      `OpenBillView` mínimos, com um construtor local no teste.
  1. **Soma.** Entrada:
     - `entries`: moradia 3.000;
     - `bank`: `[{ category: "outros-gastos", amount: 60 }]`;
     - fatura fechada: mercado 300, educacao 200 (parcela "2/10"), `other` 36,50;
     - fatura aberta de `month`: mercado 100, e `pending` de 50 em compras ("3/3").

     Saída:
     - `consumption` = 3.746,50;
     - `fixed` = 3.200 (moradia + educacao);
     - `installments` = 250;
     - `pending` = 50;
     - `newSpend` = 3.496,50.
  2. **Outro mês.** Uma fatura aberta com `month` diferente é ignorada.
  3. **Comprometido.** Com `month = "2026-12"`, a fatura aberta tem:
     - mercado 300 de 26/11;
     - mercado 40 de 02/12;
     - compras 50 de 28/11, parcela "2/3" (conta uma vez);
     - educacao 200 de 15/09, parcela "2/10" (fixa, fica fora);
     - `pending` de 30 em compras.

     Saída: `committed` = 380 (300 + 50 + 30).
  4. **Repasse.** Item com `passThrough: true` numa fatura fechada não entra em `installments` nem em
     `committed`; as linhas da fatura já vêm sem ele.
  5. **Estorno de parcela.** Um estorno com "2/3" e −50 não entra em `installments`, porque só contam
     as cobranças.
  6. **Sem cartão.** Com só `entries` (moradia 3.000), o resultado é igual a
     `{ consumption: 3_000, fixed: 3_000, newSpend: 3_000, installments: 0, pending: 0, committed: 0 }`.
- [ ] Implemente, somando em centavos.
- [ ] Rode `npx vitest run src/features/cash-flow/domain` e `npm run typecheck`.

### Tarefa 4: ligar na view

**Arquivos:** `domain/view.ts` e `domain/view.test.ts`.

**Mudanças em `view.ts`:**

- [ ] `ConfiguredCashFlowView.spending` (`:157`) passa a ser `CeilingSpending`.
- [ ] Depois de `monthBills` (`:310`), calcule as faturas abertas:
  - `const open = isCurrent && connectedCards(cards) ? openBills({ today, connections: cards.connections, bills: cards.bills, transactions: cards.transactions, rules: cards.rules, categories }) : []`;
  - troque `spent` (`:313-317`) por
    `ceilingSpending({ month, entries, bank: monthBank, bills: monthBills, openBills: open, categories })`.
- [ ] `pacing` (`:392-400`) recebe `committed: spent.committed`.
- [ ] `budgetUse` (`:402`) não muda de forma; ele já usa `spent.consumption`.
- [ ] `spending` (`:428`) passa a ser `spent`.
- [ ] **Não mexa** em:
  - `cardPurchases` (`:301-306`), que continua alimentando `byPurchase`, `daily` e `cards.purchases`;
  - `replayCashFlow`;
  - `installments`;
  - `carriedInstallments`.
- [ ] Tire os imports que ficarem sem uso. A lint acusa.

**Testes que mudam, em `view.test.ts` (`NOW` = 27/11):**

- [ ] **`:363-373`.** O nome passa a ser "o teto de novembro usa a fatura de 23/11, não as compras
      de novembro". A fatura `b1` não tem anterior, então vale compras − estornos = 1.500 + 500 = 2.000
      em mercado. A compra de 300 em 26/11 é da fatura de dezembro.
  - `nov.spending` = `{ consumption: 5_000, fixed: 3_000, newSpend: 5_000, installments: 0, pending: 0, committed: 1_500 }`.
    O comprometido é a compra de 25/10, de antes do dia 1º.
  - `nov.pacing?.spent` = 5_000 e `nov.pacing?.committed` = 1_500.
  - `cards.purchases` continua `{ amount: 800, count: 2 }`.
  - Some `expect(nov.spending.consumption).toBe(nov.cashMonth.consumption)`.
- [ ] **`:384`.** Passa a 5_060.
- [ ] **`:396-397`.** Passa a 500 e `500 / 4_500`. Nenhuma fatura fechou em outubro. A de 25/10 está
      na `b1` (novembro), e a de 12/10 sem `billId` é órfã.
- [ ] **`:420`.** Passa a
      `{ consumption: 3_000, fixed: 3_000, newSpend: 3_000, installments: 0, pending: 0, committed: 0 }`.

**`describe("as parcelas no teto (pedido de 2026-12-01)")` novo.** Fixture:

- `DIV = monthlyDividends("2025-12", 12, 7_812)`. Com ele, a média de dezembro é 7.812 e os proventos
  de novembro são 7.812.
- O cartão BLACK do `describe` de cima e um construtor `ptx(iso, amount, billId, patch)`.
- Fatura `bn`: fecha em 23/11/2026, vence em 01/12/2026, total 350.
- `p1` = 100 em 28/10 na `bn`.
- `p2` = 200 em 10/11 na `bn`.
- `p3` = 50 em 15/09 na `bn`, `description: "COLCHAO"`, `categoryId: "08040000"`, parcela 2/3.
- `p4` = 300 em 26/11, sem `billId`.

Os casos, com `DEC1 = new Date("2026-12-01T15:00:00Z")`:

- [ ] **Dezembro em 01/12:**
  - `spending` = `{ consumption: 350, fixed: 0, newSpend: 300, installments: 50, pending: 50, committed: 350 }`;
  - `pacing` = `{ available: 7_812, spent: 350, remaining: 7_462, daysLeft: 31, dailyTarget: 240.7, committed: 350 }`;
  - `pacing.expected` ≈ `(35_000 + 746_200 / 31) / 781_200`.
- [ ] **Novembro em 01/12** (`requestedMonth: "2026-11"`):
  - `spending.consumption` = 3_350, igual a `cashMonth.consumption`;
  - `spending.fixed` = 3_000, igual a `cashMonth.fixedConsumption`;
  - `spending.installments` = 50, igual a `carriedInstallments`;
  - `budgetUse` = `3_350 / 7_812`;
  - `cards.bills[0].split` = `{ newSpend: 300, installments: 50 }`.
- [ ] **Setembro e outubro em 01/12:**
  - setembro: `spending.consumption` = 3_000 (sem os 50 de 15/09);
  - outubro: `spending.consumption` = 500 (sem os 100 de 28/10).
- [ ] **Sem dupla contagem:** `(nov.consumption − 3_000) + dec.consumption` = 700, que é 100 + 200 +
      50 + 300 + 50 projetados.
- [ ] **Relançada:**
  - some `p5` = 50 em 25/11, sem `billId`, "COLCHAO" 3/3: dezembro dá `consumption` 350,
    `installments` 50 e `pending` 0;
  - com `p5` datada de 15/09: `consumption` 350 e `pending` 50.
- [ ] **Depois do fechamento.** Em `DEC24 = new Date("2026-12-24T15:00:00Z")`:
  - some a fatura `bd` (fecha em 23/12, vence em 01/01/2027, total 350);
  - `p4` passa a ter `billId: "bd"`;
  - some `p5` = 50 em 15/09 na `bd`, 3/3;
  - some `p6` = 80 em 24/12 sem `billId`.

  Resultado:
  - dezembro: `consumption` 350, `installments` 50, `pending` 0 e `committed` 350 (`p4` por data e
    `p5` como parcela, cada um uma vez). `p6` vai para janeiro e fica fora;
  - novembro continua 3_350.
- [ ] **Dois cartões, um fechado e outro aberto.** Some a conexão AMAZON, com a conta `amazon` CREDIT:
  - fatura `a1`: fecha em 16/11, vence em 01/12, total 120, com 120 em 05/11;
  - fatura `a2`: fecha em 16/12, vence em 01/01/2027, total 40, com 40 em 20/11;
  - 25 em 18/12, sem `billId`.

  Em `new Date("2026-12-20T15:00:00Z")`, sem `bd`:
  - dezembro = BLACK aberta (300 + 50 por vir) + Amazon fechada `a2` (40) = 390;
  - os 25 vão para janeiro;
  - novembro = 3_000 + 350 + 120 = 3_470.
- [ ] **O replay não muda.** Para cada um dos cenários acima, `cashMonth`, `history` e `turnover` são
      iguais a `replayCashFlow(...)`, como no teste de `:300-302`.
- [ ] **DTO.** `JSON.stringify(view)` não contém o `billId` da Pluggy: use `not.toContain('"bn"')`.
- [ ] Rode `npx vitest run src/features/cash-flow` e `npm run typecheck`.

### Tarefa 5: a tela

**Arquivos:** `components/card-bill-dialog.tsx` e `components/hero-card.tsx`.

**`card-bill-dialog.tsx`, seção do resumo (`:72-101`):**

- [ ] Depois da linha "Gasto da fatura" (`:73`), e só quando `bill.split.installments > 0`, mostre:
  - `<Row label="Gasto novo" value={money(bill.split.newSpend)} note="Compras à vista e 1ª parcela das compras deste ciclo." />`;
  - `<Row label="Parcelas já feitas" value={money(bill.split.installments)} note="Da 2ª parcela em diante, de compras de faturas anteriores." />`.
- [ ] Suba o bloco "Outros da fatura" (`:88-94`) para logo depois dessas duas linhas, para as três
      partes ficarem juntas embaixo do "Gasto da fatura". A ordem fica:
  1. Gasto da fatura;
  2. Gasto novo;
  3. Parcelas já feitas;
  4. Outros da fatura;
  5. Total a pagar no banco;
  6. o texto do pago antes;
  7. Repasses;
  8. a nota de não conciliada.
- [ ] Sem parcelas, a tela fica como hoje.

**`hero-card.tsx`:**

- [ ] `Headline` (`:54`) ganha `split: ReactNode | null`. Em todos os ramos de `headline` (`:63-137`),
      `split` vem de `splitLine(view)`:
  - é nulo quando `spending.installments <= 0`;
  - senão, é `<>{money(spending.newSpend)} de gasto novo + {money(spending.installments)} de parcelas já feitas{view.isCurrent && spending.pending > 0 ? <> · {money(spending.pending)} delas ainda vão cair na fatura</> : null}</>`.
- [ ] Logo depois do `<p>` do `detail` (`:169`), quando `head.split` existir, renderize outro
      `<p className="text-subheadline text-muted-foreground tabular-nums">`.
- [ ] As frases de hoje não mudam:
  - "Pode gastar R$ X por dia.";
  - "Faltam N dias · R$ Y livres de R$ T, a média dos proventos";
  - "Passou R$ X da média dos proventos.";
  - "Os proventos pagaram os gastos e sobraram R$ X.";
  - "Gastou R$ X a mais do que os proventos.";
  - "Gastou R$ A de R$ P em proventos";
  - "Sem proventos para servir de teto.".
- [ ] `typecheck`. Depois, com `npm run dev`, abra `/fluxo-de-caixa` e `/fluxo-de-caixa?mes=2026-11`
      no **Claude in Chrome**, no desktop e na largura de 390 px.
  - Confira a linha nova em dezembro e em novembro.
  - Confira o diálogo da fatura BLACK de 23/11: R$ 2.622,89 em "Parcelas já feitas".
  - Compare com os números anotados na Tarefa 0.
  - O dev lê a produção; só leia, não salve nada.

### Tarefa 6: as regras e as specs

- [ ] **`.claude/rules/pages-fluxo-de-caixa.md`:**
  - **Linha 19,** depois de "It only drives the reading (option A)…": acrescente que o consumo medido
    contra o teto é o do modelo das faturas (plano `2026-12-01-parcelas-no-teto.md`).
    - Ele é os lançamentos e os Pix e boletos por data, mais as faturas fechadas no mês, mais, só no
      mês corrente, a fatura aberta estimada de cada cartão (o lançado no ciclo + as parcelas por vir).
    - É calculado por `ceilingSpending` (`domain/ceiling-spending.ts`) sobre `openBills` e `cardCycles`.
    - Num mês fechado, é igual a `cashMonth.consumption`.
    - Depois do fechamento de um cartão, as compras novas contam no mês seguinte.
  - **Linha 22:** some que o comprometido também entra na curva (`committed`: as parcelas 2+ e as
    compras de antes do dia 1º, não fixas).
  - **Linha 25:** troque "the same number as the pacing" por "by purchase date; since 2026-12-01 it
    differs from the pacing, which reads the bills".
  - **Linha 27:** troque "The pacing is unchanged" por "Since 2026-12-01 the current month's pacing
    adds the installments still to fall (the open bill estimate)".
  - **Linha 29:** troque "the daily pacing uses the month's purchases" pela regra nova, citando que o
    item 2 de 2026-11-28 foi substituído em 2026-12-01.
  - **Linha 33:** troque "the month's purchases to the pacing and the budget use (`monthPurchases`,
    `spendingOf`, `view.spending`)" por "`ceilingSpending` to the pacing and the budget use
    (`view.spending`: consumption, fixed, newSpend, installments, pending, committed);
    `monthPurchases` feeds only Gastos, the calendar and `cards.purchases`".
  - Acrescente `CardBillView.split` ("Gasto novo" / "Parcelas já feitas" / "Outros da fatura" no
    diálogo, pelo número da parcela) e a linha da divisão no topo.
- [ ] **`.claude/rules/tests.md`:**
  - **Linha 50,** cash flow:
    - em `pacing.test.ts`, some "the committed amount in the expected curve";
    - troque a descrição de `view.test.ts` "pacing and the closed month's budget use by purchases"
      por "the ceiling by bills (the closed month equal to the replay, the open bill with the
      installments still to fall, no double counting across months, a re-posted installment once,
      one card closed and one open, the next bill after the closing)";
    - some `ceiling-spending.test.ts` (the sum, the installments, the committed amount, the month
      filter).
  - **Linha 51,** cartões:
    - em `card-month.test.ts`, some "`split` (new spending, earlier installments, other adding up to
      the bill), `openBills` (the open cycle, a re-posted installment, an old-dated one, the
      pass-through, a late bill, a bill with only installments to fall), `isCarriedInstallment`";
    - some `card-cycle.test.ts` (the open cycle, the orphan out, no closed bill, the late bill, the
      posted keys).
- [ ] **`2026-12-01-teto-pelos-proventos-design.md`:** acrescente a seção "Adendo (2026-12-01): parcelas
      e faturas no teto", com o pedido literal do dono, a regra (c), a tabela do §3.2 e as perguntas
      do §9 que ainda não tiverem resposta.
- [ ] **`2026-11-28-cartoes-pluggy-design.md`, §6.3 (linha 204):** acrescente a nota "Substituído em
      2026-12-01: o ritmo e o % do teto leem as faturas (plano `2026-12-01-parcelas-no-teto.md`)."

### Tarefa 7: verificação

- [ ] `npm run format:check`
- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`. Sem `.env.local`, use os valores fictícios de `.github/workflows/ci.yml`.
- [ ] Refaça a conferência da Tarefa 5 no Claude in Chrome e anote, no bloco "Medido em 01/12", os
      números novos de dezembro (por dia, livres, a linha da divisão) e de novembro.
- [ ] **Pergunte ao dono antes do commit.** Sugestões de mensagem:
  - `refactor(cash-flow): share the open card cycle between the installments and the open bill`
  - `feat(cash-flow): read the spending ceiling by card bills, with the installments still to fall`
  - `feat(cash-flow): split each bill into new spending and earlier installments`

## 8. Fora do escopo

- O replay, a reserva, a virada, o saldo levado e o "Sobrou para investir".
- A página Gastos, o calendário (`dailySpending`), "Para onde foi" e os meses de previsão.
- Mostrar a fatura aberta como linha na lista de lançamentos ou num diálogo próprio.
- Os encargos que a fatura aberta ainda não mostra ("Outros da fatura" só existe na fechada).

## 9. Perguntas para o dono

1. O ritmo e o % do teto passam a ler as faturas, não as compras por data. Isso substitui o item 2 de
   2026-11-28 e o "mesmo número" da página Gastos. Pode? A página Gastos e o calendário continuam pela
   data da compra.
2. Em dezembro entram as compras feitas desde o último fechamento: de 24/11 a 30/11 no BLACK e de cerca
   de 18/11 no Amazon. Novembro não as conta, porque elas estão na fatura de dezembro. Concorda?
3. Depois que um cartão fecha dentro do mês, as compras novas nele contam no mês seguinte. Por exemplo,
   o BLACK de 24/12 a 31/12 conta em janeiro, e o ritmo de dezembro deixa de cair com elas. Quer uma
   frase no topo avisando isso?
4. "Outros da fatura" como terceira parte, separada do gasto novo e das parcelas: está bom assim?
5. A curva do ritmo trata o comprometido (as parcelas e as compras de antes do dia 1º) como as contas
   fixas, para o dia 1º não dar Atenção. Pode?
6. Quer ver a fatura aberta estimada como uma linha nos lançamentos do mês, com a mesma divisão?

## Medido depois da implementação (04/12, produção, só leitura)

- Dezembro: teto R$ 7.829,16; consumo R$ 6.940,67 (gasto novo 3.816,93 + parcelas 3.123,74, todas ainda
  por cair); comprometido 5.629,90; sobram R$ 888,49; `deferred` nulo (nenhum cartão fechou ainda).
- Novembro: consumo do teto R$ 15.587,68, igual a `cashMonth.consumption` (fixos 2.009,44; parcelas 3.100,74).
  BLACK: 6.569,62 + 2.622,89; Amazon: 90,57 + 477,85.
- Campo novo `deferred` ({month, amount} ou null): só itens, sem repasse; alimenta a frase "R$ X já assumidos para <mês>".

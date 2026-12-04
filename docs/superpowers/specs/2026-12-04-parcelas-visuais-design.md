# Parcelas em forma visual

Comitê de design de 2026-12-04, escolha do dono (conceito A + C).

## Problema

O teto do mês já conta as parcelas (spec 2026-12-01), mas só aparecem como texto: uma linha cinza no
topo ("R$ X de gasto novo + R$ Y de parcelas já feitas · R$ Z delas ainda vão cair na fatura"), duas
linhas na fatura e "parcela 3/10" nos lançamentos. Só a previsão tem um visual (a escada). O dono não
consegue ver o quanto do mês já está preso.

## Pergunta que o topo responde (3 segundos)

"Quanto do mês já está preso?" (resposta do dono). Aparece no topo do mês corrente, na fatura (diálogo)
e nos lançamentos.

## Conceito

Uma regra visual: **cheio = já decidido, vazio = ainda é seu.**

- **Topo (`MonthBar`):** o teto do mês é a barra, dividida em parcelas (já presas, `chart-5`), gasto
  novo (`chart-1`) e livre (vazio). As parcelas que ainda vão cair na fatura ficam listradas, só no
  mês corrente. Embaixo, três valores curtos: "já presos", "gasto novo", "livre". Passando do teto, a
  barra enche, o livre some e o contorno fica vermelho.
- **Fatura (`BillBar`):** a mesma barra, menor, em parcelas e gasto novo, no lugar das linhas "Gasto
  novo" e "Parcelas já feitas". "Outros da fatura" continua como linha.
- **Lançamentos e compras da fatura (`InstallmentStrip`):** cada compra parcelada tem uma tira de
  casinhas: cheia = já paga, tracejada = a deste mês, vazia = ainda falta.
- **Encantamento:** a barra enche da esquerda para a direita ao abrir o mês (`bar-fill`, 700 ms),
  desligada com "reduzir movimento".

## Revisão de 2026-12-04: compras de antes do mês

O "gasto novo" de dezembro (R$ 3.816,93) não batia com a página Gastos (R$ 458,41): o teto lê as
faturas, e a fatura de dezembro traz compras de 23 a 30/11, que o Gastos lista em novembro. Decisão do
dono: juntar essas compras às parcelas, sem quarta cor.

- `ceilingSpending` ganha `earlier` (do gasto novo, o que foi comprado antes do dia 1º do mês e está nas
  faturas dele, sem parcelas nem repasse; ≤ `newSpend`) e `earlierItems` (as compras e os estornos,
  da maior para a menor; a lista soma `earlier`, que desconta os estornos). Nenhuma conta do teto muda.
- A barra (ajuste do mesmo dia, pedido do dono: "já presos" misturava as duas coisas): rosa =
  "parcelados" (listrado na parte que ainda vai cair); âmbar (`chart-4`) = `earlier`, "pós-fechamento"
  (compras feitas depois do fechamento da fatura anterior); azul = `newSpend − earlier` ("gasto do
  mês", que passa a bater com o Gastos); vazio = livre, igual a antes. `BarShares.earlier` é um
  trecho próprio.
- A legenda tem uma entrada por trecho; "pós-fechamento" abre a lista das compras num diálogo. O
  quadradinho de "parcelados" é liso, meio listrado (parte pendente) ou todo listrado (tudo pendente);
  a nota "Listrado" só aparece com parte pendente.
- Vale também nos meses fechados (compras de 24 a 31/10 na fatura de novembro).

## Removido / migrado

- A linha de texto de 24 palavras do topo (`splitLine`) sai: vira a barra e três valores.
- As linhas "Gasto novo" e "Parcelas já feitas" da fatura viram a barra; as notas explicativas saem.
- A escada da previsão (`InstallmentSteps`) não muda.

## Não muda

Nenhuma conta: `ceilingSpending`, `CardBillView.split` e `installmentOutlook` seguem iguais. O código
novo (`domain/installment-visual.ts`) só transforma esses números em frações e casinhas, com teste.

## Contas

- `monthBarShares({ceiling, installments, pending, newSpend})`: base = `max(teto, parcelas + gasto
  novo)`; trechos = valor / base; livre = (base − gasto) / base; `over` quando o gasto passa do teto.
  Sem barra (nulo) sem teto e sem gasto, e a `MonthBar` não aparece sem parcelas.
- `installmentCells("3/10")` → 2 pagas, 1 do mês, 7 faltando.
- `billBarShares`: parcelas, gasto novo e outros sobre o total da fatura.

## Mobile e acessibilidade

- A barra e a tira ocupam a largura da coluna; os valores quebram de linha.
- A barra e a fatura têm `role="img"` com texto; a tira é decorativa (a linha já diz "parcela 3/10").
- Os valores ficam sob `Sensitive` (modo privacidade); a barra mostra só a forma.

## Tensões do comitê

| Tensão | Quem | Decisão |
|---|---|---|
| Barra de 3 trechos × 2 tons só | Ive × Rams | 3 trechos: o dado é a divisão; o livre é vazio, sem cor. |
| Um número seco × a barra | Rams × Ive | A barra: o leigo não entendeu "40% de quê?". |
| Ver o livre × ver o que prende | Primo × Nathalia | A barra mostra os dois. |
| Casinhas só em parcelas × em tudo | Kare × Federighi | Só em parcelas; a regra "cheio = decidido" vale na barra. |

## Testes

`domain/installment-visual.test.ts`: leitura de "3/10", casinhas, trechos que somam 1, excesso do
teto, pendente limitado às parcelas, sem teto, fatura vazia.

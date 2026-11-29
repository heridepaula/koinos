# Parcelas a vencer

Data: 2026-11-29. Estado: implementada. Origem: pedido do dono ("preciso de uma previsão para os
próximos meses, em relação aos parcelamentos"), com a proposta aprovada na mesma conversa.

## 1. A análise (dados reais, só leitura)

Cada parcela vem na fatura com "n de N" e o mesmo valor, então as que faltam são conhecidas sem
ler nada novo. Na fatura BLACK de novembro, 59 das compras eram parcelas: R$ 4.128 de R$ 9.193
(45%). Da última fatura fechada dos dois cartões, mais a compra em 3 vezes da Amazon na fatura
aberta, ficam comprometidos R$ 7,4 mil em 11 meses: R$ 3.222 em dez/26 (40% do teto de R$ 8.000),
R$ 1.719 em jan/27, R$ 650 em fev/27, e caindo até out/27.

O Inter data as parcelas dentro do ciclo da fatura (24/10 a 22/11 na de novembro), então a janela
que o fluxo de caixa já lê (desde o mês anterior ao início) basta.

## 2. A regra (`domain/installments.ts`, puro)

`installmentOutlook({ today, accounts, bills, transactions, rules, categories })`:

- **Da última fatura fechada de cada cartão:** cada compra parcelada (`installment.total > 1`)
  com a parcela n de N deixa N − n parcelas, uma por fatura seguinte. A primeira cai no mês
  seguinte ao do fechamento.
- **Da fatura aberta:** as compras parceladas depois do último fechamento, fora de qualquer fatura
  fechada (inclusive a PENDING da Amazon), deixam N − n + 1 parcelas: a própria parcela entra na
  próxima fatura.
- **Sem contar duas vezes:** a parcela que o banco já lançou na fatura aberta e que a última
  fatura fechada já previa (mesma descrição, mesmo valor e mesmo N) é ignorada.
- **Ficam de fora** os repasses (§13 da spec dos cartões), as compras à vista, os estornos e a
  conta corrente.
- O mês de cada fatura é o do fechamento, como no fluxo de caixa.
- `installmentRelief`: o primeiro mês em que as parcelas caem à metade do primeiro mês ou menos,
  com quanto libera por mês.

É só o que já foi comprado: compras novas entram quando acontecerem. O ritmo diário não muda (§5).

## 3. A tela (escolha do dono: no mesmo formato dos meses)

A primeira versão era um card na página do mês atual. O dono preferiu as parcelas "no mesmo
formato do mês corrente": os meses futuros entram no mesmo seletor de mês, depois do atual, com o
rótulo "(previsão)" (`MonthPicker` ganhou `labels`), enquanto houver parcela a vencer. O card saiu.

O mês futuro (`?mes=2026-12`, `ForecastMonth`) mostra **só as parcelas** (escolha do dono; sem
entradas, ritmo, virada ou lançamentos):

- a frase "Previsão de dez/26: só as parcelas das compras já feitas. Compras novas entram quando
  acontecerem.";
- Já comprometido, a parte do teto e o livre no teto, com a barra do teto;
- **Para onde vai:** as categorias do maior para o menor, com a quantidade de parcelas e a parte;
  cada uma abre as parcelas por loja (os grupos da §14 da spec dos cartões), com o cartão,
  "parcela n de N" e "termina em";
- **Faturas previstas:** o total de cada cartão, que abre do mesmo jeito.

`installmentRelief` ficou no domínio, sem uso na tela por enquanto.

## 4. Dados

`view.installments` (`InstallmentOutlook | null`, só com cartão conectado), montado em
`buildCashFlowView` a partir das contas, faturas, transações e regras que a view já lê. Vai ao
navegador o id da transação (o mesmo das listas da fatura), o nome do cartão e a descrição; nenhum
id da Pluggy.

## 5. Depois (decisão do dono pendente)

Descontar as parcelas do teto do mês seguinte no ritmo diário (dezembro começaria com R$ 4.778
livres em vez de R$ 8.000). Muda a regra do ritmo, por isso fica para depois de o dono ver o card.

## 6. Testes

`installments.test.ts`: as parcelas que faltam da última fatura fechada (à vista e fatura antiga
fora), a última parcela já paga, a compra parcelada da fatura aberta, a parcela já relançada sem
contar duas vezes, o repasse de fora, e `installmentRelief`.

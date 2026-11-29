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

### 3.1 O mês de previsão completo (escolhas do dono de 2026-11-29)

O dono pediu que cada mês futuro tenha o mesmo formato dos outros (o topo e os demais cards), e
aprovou como prever o que falta (`domain/forecast.ts`, `buildForecastMonth`):

1. **Proventos previstos:** a média mensal dos 12 últimos meses fechados de proventos da B3
   (`averageMonthlyDividends`) ou o que a B3 já anunciou para pagar no mês (o "a receber" do
   extrato), **o que for maior**. Somar os dois contaria o mesmo pagamento duas vezes.
2. **Fixos:** os lançamentos marcados "repete todo mês" no mês atual ou no anterior
   (`recurringSeries`, uma vez por série, com o valor e o dia do mais recente), nas entradas e nas
   saídas (fora a reserva).
3. **Sem entrada fixa prevista** (o salário sem a marca): o topo mostra só os proventos, com o aviso
   "marque o salário como repete todo mês para ele entrar na previsão".

Os meses de previsão vão do seguinte ao atual até o da última parcela (`forecastMonths`, pelo menos
o seguinte). A tela (`ForecastMonth`):

- **Topo:** "Deve sobrar para investir em <mês>" com o selo "Previsão": entradas previstas −
  comprometido (parcelas + saídas fixas), o semáforo (vermelho quando o comprometido passa das
  entradas, âmbar acima de 80%, verde no resto), "Já comprometido: X% das entradas previstas", a
  barra Parcelas / Saídas fixas / Livre e as linhas (proventos previstos, a média e os anunciados,
  entradas fixas, parcelas, saídas fixas).
- **Três cards:** Ritmo previsto (o livre ÷ os dias do mês), Taxa de poupança prevista (com a da
  janela atual ao lado) e Proventos pagam (a mesma de hoje).
- **Para onde vai:** as parcelas e as saídas fixas por categoria, cada uma abrindo os fixos e as
  parcelas por loja.
- **Lançamentos previstos:** os fixos pelo dia e a fatura prevista de cada cartão, que abre as
  parcelas.
- Ficam de fora a virada, a reserva e os vilões; não se lança nada num mês futuro.

**Voltar ao mês atual:** num mês passado ou de previsão, um botão "Mês atual (<mês>)" ao lado do
seletor volta ao mês corrente (também na página Para onde foi).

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

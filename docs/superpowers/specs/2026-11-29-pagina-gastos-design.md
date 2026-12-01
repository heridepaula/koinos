# Página Gastos

Data: 2026-11-29. Estado: decidida no comitê de design de 2026-11-29 e implementada. Substitui a
página "Para onde foi" (`2026-11-29-para-onde-foi-pagina-design.md`), que muda de nome, de rota e
de conteúdo.

## 1. O que muda

- **Nome e rota:** "Gastos", em `/fluxo-de-caixa/gastos?mes=AAAA-MM&abrir=chave,chave`. O endereço
  antigo `/fluxo-de-caixa/para-onde-foi` redireciona para o novo em `next.config.ts`, com a query.
  A página segue fora do menu; o card "Para onde foi" do fluxo de caixa é a porta de entrada e
  mantém o nome.
- **O gasto pela data da compra (escolha do dono):** a página e o card usam o mesmo número do
  ritmo, as compras do mês, e não as faturas que fecharam no mês. O saldo, a sobra e a reserva
  continuam no replay pelas faturas (spec do fluxo de caixa §5). O patrimônio do card segue o
  replay.
- **Uma pergunta só:** a página responde "com o que gastei". Saem a faixa de resumo, a seção
  Patrimônio (e a conferência com a carteira) e os grupos Essencial/Estilo de vida. As Entradas
  ficam no fim, pelo replay, como antes.

## 2. A página

1. **Topo:** o gasto do mês em Display, a variação contra o mês anterior ("vs. outubro"; subir é
   vermelho), a frase "Compras do mês, pela data de cada uma." e o ralo (`topLeak`) quando houver.
2. **Categorias de consumo:** uma lista só, do maior para o menor. Cada linha: o azulejo, o nome, a
   seta contra o mês anterior, a tendência de 6 meses (`Sparkline`), o valor e o chevron.
3. **Entradas:** o título com o total e as categorias de entrada, com os proventos da B3 numa linha
   que leva a `/proventos?mes=`.

**Linha aberta:** as barras dos últimos 6 meses, depois os lançamentos "Por loja" (padrão) ou "Por
data". Por loja mostra as 5 maiores lojas e "Ver mais N lojas"; dentro da categoria, a loja não
repete o azulejo nem o nome da categoria. Tocar numa compra do cartão abre a folha da compra; num
lançamento à mão, o formulário. Abrir e fechar seguem a spec anterior (`?abrir=` pelo `nuqs`,
várias ao mesmo tempo, montado só quando abre, rolagem até a primeira ao chegar pelo link).

## 3. Dados

- `domain/purchase-months.ts` (puro):
  - `purchaseMonth`: o consumo de um mês pela data da compra: compras do cartão do mês (sem
    repasse, estorno abatendo), Pix e boletos da conta e lançamentos à mão de consumo.
  - `purchaseHistory`: a série de até 12 meses até o mês visto. Num mês do controle, troca só as
    categorias de consumo e o consumo do replay (entradas, patrimônio e proventos ficam). Antes do
    início do controle, um mês com compras entra só com elas, para a tendência e a comparação não
    começarem vazias.
  - `purchaseItems`: os gastos do mês um a um, com a lista de cada categoria fechando com o total.
- `view.byPurchase = { history, items, cardItems }`.
- `cardsSince` passou a carregar o cartão e a conta desde 12 meses antes do início. O replay continua
  vendo só desde o ciclo da fatura do mês de início (o filtro está em `replayCashFlow`), para não
  mudar faturas nem reserva.

## 4. Testes

- `purchase-months.test.ts`: o consumo pela compra, a troca só das categorias de consumo, o mês
  antes do controle e a lista que fecha com o total.
- `view.test.ts`: `cardsSince` 12 meses antes.

# Fluxo de caixa: redesign da tela

Data: 2026-11-28. Estado: implementada na branch `feat/fluxo-de-caixa-redesign`. Origem: a revisão
de produto de 2026-11-28 (lentes de simplicidade, capacidade de investir e leitura em 3 segundos),
que o dono mandou aplicar inteira ("aplique todas as recomendações"). Substitui a §9.2 de
`2026-11-27-fluxo-de-caixa-design.md`; as regras de §5 continuam as mesmas, salvo a §3.1 abaixo.

## 1. O problema

A tela tinha 4 cards de número com o mesmo peso (20 valores, mais notas), a lista de lançamentos
sem limite antes da síntese, e as métricas de capacidade de aporte e taxa de poupança escondidas nas
últimas linhas do card "Liberdade". "Saldo do mês" somava a sobra anterior, então um mês ruim
aparecia positivo. Não havia semáforo sem teto, nem comparação com o mês anterior, nem tendência,
embora o replay já calcule todos os meses.

## 2. Decisões (as três que a revisão deixou em aberto)

1. **O número do topo é o que o mês produziu para investir:** entradas − consumo (a capacidade de
   aporte do mês). Não é o resultado em caixa: aportar uma sobra antiga deixaria o mês vermelho, e
   investimento não é gasto. O saldo em conta (acumulado) fica numa linha de apoio.
2. **Semáforo:** com teto no mês atual, manda o ritmo (Estourado → vermelho, Atenção → âmbar). Sem
   ritmo, manda a capacidade: negativa num mês fechado é vermelho; no mês aberto é âmbar, porque a
   renda pode ainda não ter caído (o aluguel no dia 1 e o salário no dia 5). Mês fechado acima do
   teto com capacidade positiva é âmbar.
3. **A reserva sai dos cards:** vira um botão no topo ("Reserva · 6,2 meses") que abre o detalhe.

## 3. Regras novas (`domain/insights.ts`, puro, `insights.test.ts`)

### 3.1 Reembolso nos índices

O reembolso que abate o consumo (convênio → saúde) já entrava como entrada e descontava do consumo,
então contava duas vezes na capacidade e na taxa de poupança. Agora os índices usam as entradas
líquidas: `entradas − reembolsoAplicado`, com `reembolsoAplicado = max(0, saídas − investido −
consumo)` (`netInflowsCents`, `ratios.ts`). O saldo não muda.

### 3.2 Destino do dinheiro

> Desde 2026-11-29 (pedido do dono), a barra separa dos gastos as **parcelas anteriores**: as
> compras do cartão das faturas do mês com a parcela 2 em diante, nos grupos de consumo
> (`carriedInstallments`, `view.carriedInstallments`). "Gastos do mês" fica com o resto. O total dos
> gastos não muda.
>
> E a barra virou duas linhas na mesma escala (pedido do dono, mesmo dia): **Entrou**, por grupo
> (trabalho, proventos e renda passiva, reembolsos, outras entradas e o que veio da reserva,
> `incomeSplit`), e **Saiu**, por destino (gastos do mês, parcelas anteriores, investido, reserva).
> Quando sobra, a linha de baixo fica mais curta e "Ficou na conta" vem escrito embaixo; quando
> falta, a de cima fica mais curta e o aviso do que o mês usou além do que entrou continua. Os meses
> de previsão usam as mesmas linhas ("Deve entrar" e "Já vai sair", `FlowBars`).
>
> No mesmo dia, o dono escolheu juntar as duas num gráfico só (opção 2 de quatro analisadas:
> divergente, barra com marcador, Sankey e cascata): `FlowBar` é a barra das saídas com um traço
> onde as entradas chegam; o que sobra até o traço fica verde-claro ("Ficou na conta", ou "Livre"
> na previsão) e o que passa dele fica hachurado ("Faltou"). As entradas por grupo vêm escritas
> embaixo, ao lado do traço.

`destinationSplit`: as entradas líquidas divididas em consumo, investido, reserva (guardado −
resgatado, se positivo) e o que ficou na conta (o resto, se positivo). As frações são sobre a soma
das partes. Quando o mês usou mais do que entrou, a diferença aparece à parte (`shortfall`).

### 3.3 Tendência, comparação e ralo

- `cashFlowHistory`: os até 12 meses do controle até o mês visto (`view.history`), com entradas
  líquidas, consumo, fixas, investido, renda passiva, capacidade, taxa e os totais por categoria.
- `categoryDeltas`: as categorias de um conjunto de grupos no mês, do maior ao menor, com a variação
  contra o mês anterior (nula sem mês anterior no controle).
- `topLeak` (o ralo): a categoria de consumo com a maior alta contra a média dos até 3 meses
  anteriores, só com alta de pelo menos R$ 100 e 25%.
- `variability`: a parte fixa do consumo e a média e o desvio-padrão do consumo variável, só nos
  meses fechados.

## 4. A tela, de cima para baixo

0. Mês e "Configurar" (um botão só, no desktop e no iPhone).
1. A virada (sem mudança).
2. **Topo** (`HeroCard`): "Sobrou para investir", o valor em Display, o selo do semáforo e "Você
   guardou X% do que entrou"; a barra de destino (CSS, sem Recharts, com legenda em reais); as linhas
   Entradas, Gastos, Sobra anterior e Saldo em conta; os botões Reserva (detalhe da reserva) e
   "Últimos N meses" (a taxa de poupança mês a mês e a oscilação dos gastos). Com sobra anterior e
   sem virada pendente, "Aportar a sobra" leva a `/recomendacoes?valor=` com o custo de
   oportunidade. As explicações ficam no ⓘ.
3. **Três números de apoio:** Ritmo de gastos (barra do teto com o traço do esperado para hoje),
   Taxa de poupança (janela de 12 meses, o mês e a tendência numa `Sparkline`) e "Proventos pagam X%
   dos gastos" (antes "Liberdade"), com o essencial coberto e o mês.
4. **Para onde foi:** o aviso do ralo, os 5 maiores gastos com barra e a seta contra o mês anterior
   (subir é vermelho), e Patrimônio (investimento e reserva). Cada linha abre a categoria (o valor,
   6 meses e os lançamentos à mão do mês; no Reinvestimento, a conferência com a carteira). "Ver o mês
   inteiro" abre as duas colunas de antes.
5. **Lançamentos:** os 10 mais recentes e "Ver todos (N)" (`?lancamentos=todos`); "Lançar fixos"
   é um botão só nas duas telas.

Cores: topo teal, ritmo roxo, poupança índigo, proventos verde; reserva laranja só no detalhe. A
barra de destino usa `--chart-2` (gastos), `--chart-1` (investido, a cor dos aportes), `--chart-7`
(reserva) e `--chart-3` (ficou na conta).

> A §4.4 mudou em 2026-11-29: o detalhe das categorias saiu dos diálogos e foi para a página
> `/fluxo-de-caixa/para-onde-foi` (spec `2026-11-29-para-onde-foi-pagina-design.md`).

## 5. Os gastos um a um e os maiores vilões (pedido do dono, 2026-11-28)

"Ao clicar em uma categoria, ele deve retornar os gastos daquela categoria" e "uma sessão de maiores
vilões do mês".

- **`monthSpendItems`** (`domain/spend-items.ts`, `view.spendItems`): os gastos do mês um a um, das
  mesmas fontes que somam os totais por categoria: as saídas lançadas à mão, as compras e os estornos
  das faturas que fecharam no mês, o que a fatura cobrou sem detalhar (em Outros gastos) e os Pix e
  boletos da conta. As compras da fatura ainda aberta ficam de fora, como no saldo. Assim a lista de
  uma categoria fecha com o total dela.
- **Detalhe da categoria:** o valor, a lista dos gastos do maior para o menor (dia, de onde veio, a
  parcela, o estorno em verde), depois os 6 meses.
- **Maiores vilões do mês** (`topVillains`, `VillainsCard`, logo depois de "Para onde foi"): os 5
  estabelecimentos que mais pesaram no consumo (essencial e estilo de vida), com as compras do mesmo
  lugar somadas (`merchantKey` do cartão e da conta; a descrição, ou a categoria sem ela, no
  lançamento à mão), os estornos descontando, com a quantidade de gastos e a parte no consumo do mês.
  Cada linha abre os gastos dela. Sem gasto, o card não aparece.

## 6. Comitê de design de 2026-11-29 (skill design-committee, 3 rodadas)

Feito no Chrome com os dados de novembro, em desktop (o celular não foi visto: a janela estava
maximizada). O que mudou, com o porquê:

- **Sem números repetidos.** O mesmo −R$ 7.293,03 aparecia cinco vezes (topo, "Faltou", "Saldo em
  conta", "Capacidade de aporte", resumo da página). Saíram as linhas Entradas e Gastos do topo e do
  resumo da página Para onde foi (a barra já mostra os dois), a "Capacidade de aporte" do card de
  poupança e o selo do ritmo (o topo já tem o semáforo). Sobra anterior e Saldo em conta só aparecem
  quando há sobra ou falta do mês anterior (senão o saldo é o próprio número do topo).
- **Uma cor para gastos.** As barras de gastos do card e da página usam a mesma cor de "Gastos do
  mês" da barra do topo (`--chart-4`).
- **Textos honestos.** A lista de lançamentos dizia "Nenhum lançamento neste mês" em cima de cinco
  linhas automáticas e tinha dois botões de lançar; agora diz que são os automáticos do mês, e
  "Lançar o primeiro" saiu (o "Novo lançamento" fica). O ritmo diz "Compras do mês", porque usa as
  compras pela data (R$ 11.930,22), enquanto o topo usa as faturas fechadas (R$ 15.192,91).
- **O que o resumo escondia.** "Patrimônio R$ 0,00" na página Para onde foi ganha a nota "A carteira
  comprou R$ X no mês, sem Reinvestimento lançado" quando é o caso.

**Para o dono decidir (fora do comitê):** o salário e o reinvestimento de novembro não estão
lançados, então o topo mostra o mês no vermelho e o patrimônio zerado. Importar o reinvestimento das
compras da carteira (em vez de lançar à mão) mudaria a decisão de 2026-11-27 (opção C).


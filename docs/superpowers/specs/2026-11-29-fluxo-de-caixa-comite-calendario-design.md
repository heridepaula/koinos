# Fluxo de caixa: o calendário do mês (comitê de 2026-11-29)

Data: 2026-11-29. Estado: implementada na branch `feat/fluxo-de-caixa-comite-2`. Origem: o
`design-committee` (5 rodadas, com a divergência e o debate) pedido pelo dono para revalidar a tela
inteira, componente por componente, com dois incômodos dele: o seletor de mês e o botão "Ver o mês
inteiro". Muda a §4 de `2026-11-28-fluxo-de-caixa-redesign-design.md`; as regras de domínio ficam.

## 1. O que o dono respondeu

- **O que procura primeiro:** quanto ainda pode gastar. Por isso o topo deixou de ser "Sobrou para
  investir" e passou a ser o ritmo.
- **O que nunca olha:** a taxa de poupança, que saiu da tela (continua no "Últimos N meses").
- **O seletor de mês:** não gostava da cápsula ‹ mês ⇅ ›, da lista nativa e das 11 previsões
  misturadas aos meses reais.
- **O conceito escolhido:** "calendário com corte" (a frase do Ive, o calendário da Kare e a
  estrutura enxuta do Rams), entre quatro esboços. O seletor: o mês como título, abrindo a grade.

## 2. A tela, de cima para baixo

1. **Mês como título** (`MonthTitlePicker`): "Novembro 2026 ▾" abre o ano em grade 3×4 (popover na
   mesa, Drawer no iPhone), com os meses sem dado apagados e o mês atual marcado por um ponto. As
   previsões ficam numa fila à parte, "Próximos meses (previsão)", e o título de um mês de previsão
   ganha o selo "previsão". Escolher o mês atual tira o `?mes=` da URL. O botão "Mês atual" saiu
   (a grade faz isso em um toque). A página Para onde foi usa o mesmo seletor.
2. **A virada e o agrupamento das compras**, sem mudança.
3. **O topo** (`HeroCard`), num card só:
   - A frase: no mês aberto, "Pode gastar R$ X por dia." (verde; âmbar e "acima do ritmo" em
     Atenção) ou, estourado, "Passou R$ X do que entrou." ("do que tinha no mês" com sobra ou falta
     do mês anterior). Embaixo: os dias que faltam e o gasto contra o disponível. Num mês fechado,
     "Gastou R$ X a mais do que entrou." ou "Gastou N% do que entrou.". Antes, o ritmo estourado
     dizia "R$ 0,00 por dia", que era uma resposta errada.
   - As linhas: "Sobrou para investir" (a barra de entradas e saídas foi para o ⓘ), o saldo em conta
     quando há sobra anterior e "Proventos cobrem N% dos gastos"; os botões Reserva e "Últimos N
     meses"; e "Aportar a sobra" quando há sobra parada.
   - **O calendário** (`DayCalendar`): cada dia pintado pelo consumo (4 tons de `--chart-4`, em
     quartos do dia mais caro), os dias que faltam tracejados. Tocar num dia mostra os gastos dele
     (`DayPanel`: até 4, do maior ao menor, e "e mais N"). Na mesa, o calendário fica à direita e o
     dia embaixo da frase; no iPhone, frase, calendário e dia, nessa ordem.
   - **O encantamento:** o dia mais caro do mês já vem aberto ("19/11 · o dia mais caro").
4. **Para onde foi:** cada categoria mostra o maior estabelecimento dela ("Mais em Swift ·
   R$ 849,61", `topVillains` só da categoria), no lugar do card "Maiores vilões do mês", que saiu. O
   botão "Ver o mês inteiro" virou a última linha da lista ("+8 Outras 8 categorias R$ X ›").
5. **Lançamentos:** o título e "N automáticos · M à mão", com a lista fechada atrás de "Conferir"
   (`Disclosure`). "Novo lançamento" e "Lançar fixos" continuam à vista.

Saíram da tela: o card Ritmo de gastos (virou a frase), o card Taxa de poupança, o card Proventos
pagam (virou uma linha), o selo do semáforo, o card Maiores vilões e o botão "Ver o mês inteiro".

## 3. Domínio

`dailySpending` (`domain/daily-spending.ts`, puro, `daily-spending.test.ts`): o consumo de cada dia,
das mesmas fontes do ritmo (os lançamentos do mês, as compras do cartão pela data e os Pix e boletos
da conta). Cada dia vale o consumo acumulado até ele menos o do dia anterior (`spendingOf`), então
um estorno ou um reembolso que abate o gasto desconta no dia dele e a soma dos dias é o consumo do
mês. `view.daily` vai até hoje no mês aberto. `monthPurchases` passou a devolver os `items`.

## 4. Tensões e quem perdeu

| Tensão | Decisão | Quem perdeu |
|---|---|---|
| Sobra × ritmo no topo | O ritmo (resposta do dono) | Primo Rico: a sobra virou a 1ª linha |
| Vilões num card × dentro da categoria | Dentro da categoria | Nathalia: o ranking dos 5 saiu |
| Taxa de poupança | Saiu (o dono nunca olha) | Tiago Reis |
| Calendário é enfeite? | Fica, trocando três cards | Rams |
| Componente novo no app | Só o calendário é novo | Federighi |
| "Teto" | "do que entrou" | o termo do spec antigo |

## 5. Os meses de previsão (segundo comitê, mesmo dia)

Escolha do dono entre dois conceitos ("frase + escada" e "só frase e lista"): o topo de
`ForecastMonth` segue o do mês atual.

- **A frase:** "Pode gastar R$ X por dia." (o livre previsto pelos dias do mês; âmbar com mais de 80%
  comprometido), "Vai faltar R$ X." ou "Nada previsto para entrar.". Embaixo, o comprometido contra o
  que deve entrar, com o ⓘ guardando as cinco linhas (proventos previstos, média e anunciados,
  entradas fixas, parcelas e saídas fixas) e como a previsão é feita.
- **O aviso do salário** numa linha: "O salário não está na previsão: marque-o como "repete todo
  mês" ao lançar."
- **A escada das parcelas** (`InstallmentSteps`, conceito da Kare): um degrau por mês de previsão
  com as parcelas da fatura dele, o mês na tela destacado; cada degrau leva ao mês. O calendário de
  vencimentos foi descartado: as parcelas não têm dia, caem todas na fatura.
- **O encantamento:** a frase do alívio, de `installmentRelief` (o primeiro mês em que as parcelas
  caem pela metade ou mais): "Em fev. de 27, caem para R$ 649,58: R$ 2.572,27 a menos por mês.".
- Saíram o número grande com o selo, a barra de entradas e saídas, os três cards (ritmo, poupança e
  proventos previstos) e a lista aberta: "Lançamentos previstos" diz quantos fixos e faturas há e
  abre em "Conferir".

No iPhone os degraus têm uns 27 px de largura (11 meses em 390 px): abaixo dos 44 px de toque, mas a
grade de meses do título continua sendo o caminho principal para trocar de mês.

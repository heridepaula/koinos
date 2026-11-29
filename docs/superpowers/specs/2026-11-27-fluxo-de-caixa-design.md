# Fluxo de caixa

Data: 2026-11-27. Estado: implementada na branch `feat/fluxo-de-caixa`. Origem: a spec externa
`especifica_o_t_cnica_do_fluxo_de_caixa_incremental.md` (mesma pasta), revisada na conversa de
2026-11-27. Código: feature nova `src/features/cash-flow`, rota `/fluxo-de-caixa`.

## 1. Intenção

Um controle de caixa pessoal de pouco atrito, por categorias grandes, voltado à independência
financeira. O mês junta a renda do trabalho (salário PJ) com os proventos da B3, tira o
reinvestimento e os gastos, e mostra o que sobra. A sobra passa para o mês seguinte, onde pode ser
acumulada ou usada num novo aporte. A página também diz quanto dá para gastar por dia sem passar do
teto, usa a reserva de emergência quando um mês fecha no vermelho e mede quanto da vida os
proventos já pagam.

**Objetivos**
- Lançar uma entrada ou saída em poucos toques, com categorias prontas e ícones.
- Saldo do mês correto mesmo com lançamento atrasado, mês sem visita ou duas abas abertas.
- Ritmo diário de gastos que não acusa "Atenção" só porque o aluguel venceu no dia 1.
- Virada do mês com as duas escolhas do dono: acumular ou usar a sobra num novo aporte.
- Índices de liberdade (proventos ÷ gastos) e taxa de poupança.

**Fora do escopo:** importar extrato do banco (OFX/CSV), orçamento por categoria, várias contas
(banco e corretora separados), cartão de crédito por competência, teto com histórico por mês,
qualquer escrita no histórico da B3.

**Anti-objetivos (falha mesmo funcionando):** abrir a página gravar dados; dinheiro aparecer ou
sumir entre meses (a soma não fechar); a reserva ser usada num mês ainda aberto; aporte contar como
gasto; o fluxo de caixa criar compra na carteira.

## 2. Decisões do dono (2026-11-27)

1. **Entradas:** o salário PJ recebido no mês (lançado à mão), os proventos da B3 (todos,
   automáticos), reembolsos como o do convênio e as entradas eventuais.
2. **Saídas:** o reinvestimento, lançado à mão como qualquer saída (opção C da conversa), e os
   gastos por categoria.
3. **Virada:** no mês seguinte, a sobra do mês fechado pode ser **acumulada** ou **usada num novo
   aporte**.
4. **Catálogo e regras:** o catálogo da §6 e as regras da §5 foram aprovados como apresentados
   ("tudo ok"), inclusive as propostas: reembolso do convênio abate a saúde, conferência do
   reinvestimento com as compras da carteira, contas fixas fora do alarme do ritmo, reserva
   calculada a partir dos lançamentos, categorias padrão no código e ícones do Lucide.

## 3. Análise da spec original

A spec externa tinha a ideia certa e não rodava no Koinos. Os furos e onde cada um foi resolvido:

### 3.1 Na conta

| # | Furo | Correção |
| --- | --- | --- |
| 1 | `getMonthlyCashFlowSummary` grava ao renderizar: cria config, categorias e mês, atualiza totais e debita a reserva. Duas renderizações ao mesmo tempo (duas abas, um refresh) leem `amountDrawnFromReserve === 0` e debitam duas vezes. | Nada é gravado na leitura: tudo é derivado dos lançamentos (§4, §5.2). |
| 2 | O déficit do mês **corrente** debita a reserva: aluguel no dia 1 e salário no dia 5 usam a reserva no dia 2, que nunca é devolvida, e o mês fica `COVERED_BY_RESERVE`, então a sobra do fim do mês nunca abre a virada. | A cobertura só existe em mês fechado (§5.3). |
| 3 | Saldo negativo some: o pilar 1 diz que negativos passam de mês, mas §2.2 e o código (`Math.max(0, …)`) zeram. Sem reserva, ou com a cobertura desligada, o déficit desaparece. | O que a reserva não cobre passa negativo (§5.2). |
| 4 | Totais congelados: o ledger só é recalculado enquanto é o mês atual. Um lançamento com data do mês passado não muda a sobra já decidida; um mês sem visita não tem ledger e quebra a corrente (a sobra de janeiro some se a página só abrir em março). | Replay mês a mês desde o início, a cada leitura (§5.2). |
| 5 | Antes do início do controle há anos de proventos (desde 2019) e nenhum gasto: somar tudo daria uma sobra falsa. A spec não tem início. | Mês de início obrigatório; proventos antes dele não contam (§5.1). |
| 6 | Aporte conta como gasto: o grupo `investment` entra em `expensesToDate` (ritmo) e no `FreedomRatio`. Aportar R$ 5.000 marca "Orçamento estourado". | Investimento e reserva ficam fora do consumo (§5.5, §5.6). |
| 7 | "Enviar para investimentos" diz que "adiciona o valor como aporte B3 no histórico", mas só grava uma marca. E não deveria lançar compra: não há ativo, e o histórico da carteira vem dos extratos. | O novo aporte vira um lançamento de Reinvestimento e abre as Recomendações com o valor (§5.4). |
| 8 | Teto zero (o padrão) dá `percentSpent = 100` e status `WARNING` sem nenhum gasto. A fórmula diz estourado com `≤ 0`; o código usa `< 0`. | Sem teto não há ritmo; estourado é `≤ 0` (§5.5). |
| 9 | Contas fixas no começo do mês (aluguel, escola) deixam todo mês em "Atenção" pelo ritmo linear. | As fixas entram no esperado do dia (§5.5). |
| 10 | O índice do mês oscila (ação paga em poucos meses), dá 0% sem despesas e ignora a renda passiva fora da B3 (aluguel de imóvel). | Índice de 12 meses, nulo sem gasto, renda passiva inteira (§5.6). |
| 11 | A virada não tem trava: duas abas aplicam as duas escolhas; o modal não fecha, bloqueia a tela e fica preso em "carregando" num erro. | Card, não modal; escolha atômica (§5.4, §8.3). |
| 12 | "Fatura de cartão" como categoria conta a compra duas vezes (a compra e a fatura) e mistura essencial com estilo de vida. | Categoria "Cartão sem detalhar", com o aviso (§6). |
| 13 | `isRecurring` não faz nada; os status `CLOSED` e `PENDING_TURNOVER` nunca são usados; "custo de oportunidade", "capacidade de aporte" e o aviso no dashboard são citados e não existem. | Fixos do mês passado (§5.8); custo de oportunidade, capacidade de aporte e taxa de poupança (§5.6); aviso no sino fica para depois (§10). |
| 14 | A página só tem 4 cards: não há como lançar, editar, excluir, criar categoria nem configurar teto e reserva. | Lista, formulário, categorias e configuração (§9). |
| 15 | Reembolso do convênio como renda infla a renda e a saúde ao mesmo tempo, e o índice essencial fica errado. | Reembolso abate a categoria de gasto (§5.1). |
| 16 | `ensureDefaultCategories` em duas renderizações paralelas bate no índice único e derruba a página; se o dono apagar todas, as padrão voltam. | Categorias padrão no código, nunca gravadas (§5.1). |
| 17 | A sobra acumulada não tem destino visível além de aumentar o gasto diário. | A virada mostra o custo de oportunidade da sobra parada (§5.6). |

### 3.2 No encaixe com o Koinos (quebraria lint, build ou a tela)

- `userId` e `getAuthenticatedUserId` não existem: o app filtra por `portfolioId`, que vem do
  `Tenant` (`getTenant` na tela, `requireTenant` nas actions).
- `getMonthlyDividendsSum` não existe, e importar `portfolio/server/dividends-view` fura a fronteira
  das features (lint). Os proventos vêm de `getMyDividends` (`transactions/server`).
- `{ $gte, $lte }` sem `mongoose.trusted` vira igualdade com o `sanitizeFilter`: a busca do mês volta
  vazia.
- Mês e dia em UTC (`toISOString().slice(0, 7)`, `getUTCDate`): depois das 21h do último dia, a
  página já mostra o mês seguinte. E `new Date()` sem `connection()` quebra o prerender.
- Actions sem `authActionClient`, Zod e `metadata`; `revalidatePath` em vez de `refresh()`. Aceitam
  valor negativo, `NaN`, data inválida e categoria de outra carteira.
- `JSON.parse(JSON.stringify(config))` manda `_id` e `userId` para o cliente.
- Menu no `layout.tsx`: página nova vai em `nav-items.ts` e no `matcher` do `proxy.ts`.
- `@/components/ui`, cores fixas (`slate`, `emerald`) sem tema claro, sem `Sensitive` (modo
  privacidade), modal em vez de folha no iPhone, `toLocaleString` em vez de `formatBRL`.
- Testes com globals: o projeto importa de `vitest`.

## 4. Abordagens

1. **Gravar o fechamento de cada mês (a spec):** um documento por mês com os totais, atualizado na
   leitura, e a reserva como um saldo que se debita. Descartada: é a origem dos furos 1 a 4 e 16.
2. **Derivar tudo dos lançamentos (escolhida):** só os lançamentos, as categorias novas e uma
   configuração são gravados. Saldo, sobra, reserva e coberturas saem de um replay puro, mês a mês
   desde o início, a cada leitura, como `replayLedger` faz com o histórico da B3. Um lançamento
   atrasado corrige a corrente sozinho; abrir a página nunca grava. Os dados são poucos (centenas de
   lançamentos por ano).
3. **Congelar o mês ao fechar:** um retrato do mês na virada, com a edição bloqueada e correções
   como ajuste no mês aberto. Descartada: mais estados e retrabalho para corrigir um gasto
   esquecido, sem ganho para um dono só.

A escolha foi minha: o dono decidiu o comportamento e deixou o "como".

## 5. As regras

### 5.1 Lançamentos, categorias e início

- **Lançamento:** direção (entrada ou saída), categoria, valor (> 0, em reais, no centavo), data
  (dia de São Paulo, guardada à meia-noite UTC como as datas de negócio), descrição opcional (até
  120 caracteres) e "repete todo mês". A direção vem da categoria: a action recusa uma categoria de
  saída numa entrada.
- **Proventos B3:** uma linha automática por mês, a soma de `getMyDividends` pela data de pagamento,
  todos os tipos (rendimento, dividendo, JCP líquido, reembolso e aluguel de ações). Não é editável;
  leva a `/proventos`. Chegam com o extrato da B3: a tela diz a data do último (`asOf` da previsão).
- **Início do controle** (`startMonth`, AAAA-MM): escolhido na primeira configuração, padrão o mês
  atual. Nada antes dele conta, nem os proventos. Um lançamento com data anterior é recusado ("O
  controle começa em nov. de 26: mude o início na configuração").
- **Data:** até hoje (São Paulo). Lançamento futuro é recusado.
- **Categorias padrão** ficam no código (§6), com chave estável. Nunca são gravadas. O dono pode
  esconder as que não usa (somem do seletor; os lançamentos antigos continuam com elas). Três são
  obrigatórias e não se escondem: Reinvestimento, Guardar na reserva e Resgate da reserva.
- **Categorias próprias:** nome (até 40, único entre as visíveis, sem diferenciar maiúsculas e
  acentos das padrão), direção, grupo, ícone da lista curada (§6.3) e, numa saída, "conta fixa".
  Podem ser renomeadas e arquivadas; nunca apagadas, para nenhum lançamento perder a categoria. Até
  60. Uma padrão escondida não conta para o nome; mostrá-la de novo com uma própria visível do
  mesmo nome é recusado ("renomeie ou arquive a sua antes de mostrar a padrão").
- **Reembolso abate o gasto:** uma categoria de entrada pode ter `offsets` (a padrão Reembolso do
  convênio abate Farmácia e consultas). No saldo, ela é entrada como qualquer outra; no consumo, o
  ritmo e os índices, ela desconta do gasto daquele grupo (§5.5, §5.6).

### 5.2 O mês, mês a mês (replay)

Para cada mês `t` de `startMonth` até o mês pedido, em centavos inteiros:

- `entradas_t`: proventos B3 do mês + entradas lançadas, fora o grupo reserva.
- `saidas_t`: saídas lançadas, fora o grupo reserva (inclui o reinvestimento).
- `reserva_t` (líquido do mês na conta): resgates da reserva − o que foi guardado nela.
- `resultado_t = sobraAnterior_t + entradas_t − saidas_t + reserva_t`.
- **Mês fechado** (`t` antes do mês atual de São Paulo):
  - `resultado_t ≥ 0`: `sobra_t = resultado_t` (acumular é o padrão; o novo aporte é um lançamento
    no mês seguinte, §5.4).
  - `resultado_t < 0` com a cobertura automática ligada: `cobertura_t = min(−resultado_t,
    reservaDisponivel)`, `sobra_t = resultado_t + cobertura_t` (negativo quando a reserva não basta).
  - Com a cobertura desligada: `sobra_t = resultado_t`, negativo.
- **Mês aberto** (o atual): nunca há cobertura; o resultado é "até agora".
- `sobraAnterior_{startMonth} = 0`; `sobraAnterior_{t+1} = sobra_t`. Mês sem nenhum lançamento entra
  na corrente do mesmo jeito.

**Invariante:** em qualquer histórico, `sobra` final = Σ entradas − Σ saídas + Σ reserva +
Σ coberturas, e (sobra + reserva) só muda por entradas e saídas fora do grupo reserva. Testado com
500 históricos sorteados.

### 5.3 Reserva de emergência

- `reservaInicial` é o saldo no começo do `startMonth`, digitado na configuração.
- `reservaFim_t = reservaInicio_t + guardado_t − resgatado_t − cobertura_t`;
  `reservaInicio_{t+1} = reservaFim_t`.
- A cobertura só usa o que a reserva tem no fim do mês, depois dos movimentos lançados nele.
- Um resgate maior que a reserva é aceito (o lançamento espelha o banco, e a reserva inicial pode
  estar errada); a reserva fica negativa e a tela avisa.
- Cobertura não é gravada: é calculada. A virada avisa para transferir o valor de verdade (§5.4).
- Meses de cobertura: reserva ÷ a média mensal do essencial líquido (§5.6) dos meses fechados da
  janela; nulo sem gasto essencial.

### 5.4 A virada

> Mudou em 2026-11-29 (escolhas do dono): o mês fechado no vermelho é **sempre** coberto pela
> reserva (regra fixa; o interruptor "a reserva cobre" saiu do Configurar). Com sobra, a virada
> oferece **Guardar na reserva** (um lançamento de Guardar na reserva hoje, no todo ou em parte),
> **Manter como saldo** (o antigo Acumular: a sobra entra na linha "Entrou" do mês como "Saldo do
> mês anterior" e soma ao teto) e **Usar para novo aporte** (como antes). O que não for guardado ou
> aportado continua como saldo.

- **Quando:** no mês atual, se o mês anterior já pertence ao controle (`≥ startMonth`) e ainda não
  foi revisado (`reviewedThrough < mês anterior`, ou vazio). Só o mês anterior pede revisão: um mês
  mais antigo sem revisão já acumulou (o padrão), e a corrente segue certa.
- **Sobra positiva:** um card no topo, "Outubro fechou com R$ 3.450,00 de sobra", com o custo de
  oportunidade (§5.6), dizendo de onde vem o rendimento (o DY da carteira ou, sem ele, a referência
  de 9,5% ao ano), e duas escolhas:
  - **Acumular:** marca o mês como revisado. A sobra continua no saldo e, como na spec, soma ao teto
    do mês (o ritmo diário sobe).
  - **Usar para novo aporte:** pede o valor (padrão a sobra inteira, máximo a sobra), cria um
    lançamento de saída Reinvestimento com esse valor, data de hoje, descrição "Sobra de out. de 26"
    e origem `TURNOVER`, marca o mês como revisado e abre `/recomendacoes?valor=<valor>`. O que não
    for aportado continua acumulado.
- **Déficit:** o card diz quanto a reserva cobriu ("transfira R$ 800,00 da reserva para a conta") e
  quanto passou negativo; um "Entendi" marca o mês como revisado.
- **Atomicidade:** a escolha só vale se `reviewedThrough` ainda for menor que o mês (atualização
  condicional). O novo aporte grava o lançamento e o `reviewedThrough` numa transação do Mongo. Duas
  abas: a segunda recebe "Esse mês já foi fechado.".
- **Lançamento atrasado depois da virada:** o replay refaz a sobra; o reinvestimento já lançado fica
  como está (o dinheiro foi aportado de verdade), e a diferença aparece no saldo do mês atual. A
  virada não reabre.

### 5.5 Ritmo diário

> Mudou em 2026-11-29 (escolha do dono): o teto não é mais informado na configuração. Ele é a soma
> das entradas do mês (fora a reserva): salário, proventos, reembolsos e as outras entradas que
> contam (`view.budget`); no mês aberto, as que já entraram. Sem entrada, não há ritmo. O mês de
> previsão das parcelas compara com as entradas do mês atual, porque as do mês futuro não se sabem.

- Só no mês atual e só com teto (`monthlyBudget`, nulo = sem ritmo; o card diz "Defina um teto").
- `disponivel = teto + sobraAnterior` (a sobra acumulada soma, como na spec; negativa diminui).
- `consumo = essencial + estilo de vida − reembolsos que abatem esses grupos`, piso 0. Investimento
  e reserva ficam de fora.
- `restante = disponivel − consumo`; `diasRestantes = max(1, D − d + 1)`, com `d` o dia de hoje em
  São Paulo.
- `metaDiaria = restante > 0 ? ⌊restante ÷ diasRestantes⌋ no centavo : 0` (para baixo, para a soma
  dos dias não passar do restante).
- **Status:**
  - `EXCEEDED` (Estourado): `restante ≤ 0`, ou `disponivel ≤ 0`.
  - `WARNING` (Atenção): `consumo ÷ disponivel > esperado + 10 p.p.`, com
    `esperado = (fixas + (disponivel − fixas) × d ÷ D) ÷ disponivel`, onde `fixas` é o consumo já
    lançado em categorias de conta fixa. Sem fixas, é a regra da spec (`d ÷ D + 10 p.p.`).
  - `HEALTHY` (No ritmo): o resto.
- **Mês fechado:** sem ritmo; o card mostra o consumo contra o teto ("Gastou 92% do teto").

### 5.6 Índices de liberdade, poupança e custo de oportunidade

- **Renda passiva** = proventos B3 + entradas do grupo passiva (aluguel recebido, rendimentos fora
  da B3).
- **Consumo** como em §5.5; **essencial líquido** = essencial − reembolsos que abatem o essencial.
- **Liberdade** = renda passiva ÷ consumo; **essencial coberto** = renda passiva ÷ essencial líquido.
  Nulos (mostra "—") sem consumo.
- **Janela:** o valor principal é dos últimos 12 meses fechados dentro do controle (somas, não média
  de razões); com menos de 12, os que houver, e a tela diz quantos. O mês aberto aparece à parte.
- **Capacidade de aporte** = entradas (fora reserva) − consumo, no mês; **taxa de poupança** =
  capacidade ÷ entradas, na janela.
- **Custo de oportunidade** (o que a spec citava sem definir): a sobra acumulada positiva × o
  rendimento mensal da carteira (`monthlyYieldOf(dy12m)` da independência: o DY de 12 meses ÷ 12, ou
  a referência de 9,5% a.a.), "aportada, renderia ≈ R$ 40,50 por mês". Aparece na virada e no card
  do saldo quando há sobra acumulada.

### 5.7 Conferência do reinvestimento

Ao lado do total de Reinvestimento do mês, a tela mostra o que a carteira registrou no mesmo mês:
compras em dinheiro (negócios e subscrições, com taxas, a regra de `reinvestmentHistory`) menos
vendas em dinheiro (`cashSales` da independência). Só informa; não altera nada. As compras do mês
atual aparecem depois do extrato ou do lançamento em Transações. Sem Reinvestimento lançado no mês,
e com compras ou vendas na carteira, a conferência vira uma nota no fim das saídas, como lembrete.

### 5.8 Fixos do mês passado

Saídas e entradas marcadas "repete todo mês" no mês anterior viram sugestões no mês atual quando o
dia delas chega (o dia do mês, limitado ao último dia; ex.: 31 → 30 em novembro) e ainda não há
lançamento igual (mesma categoria, valor e descrição) no mês. Um botão "Lançar fixos (3)" cria as
sugestões de uma vez, cada uma no seu dia do mês (o de vencimento, não o de hoje: com a data de
hoje, o dia de um fixo lançado com atraso andaria para frente a cada mês). Nada é criado sozinho.
Duas abas ao mesmo tempo: uma trava por carteira (Redis) deixa só uma lançar; a outra recebe o
aviso.

## 6. Catálogo

Ícones do Lucide (`lucide-react` 1.59, o conjunto SVG do menu). O azulejo segue o grupo: entradas
`--tile-green`, proventos B3 `--tile-teal`, essencial `--tile-blue`, estilo de vida
`--tile-purple`, investimento `--tile-indigo`, reserva `--tile-orange`.

### 6.1 Entradas

| Chave | Nome | Grupo | Ícone | Observação |
| --- | --- | --- | --- | --- |
| (automática) | Proventos B3 | passiva | `hand-coins` | Do extrato da B3 |
| `salario-pj` | Salário PJ | trabalho | `briefcase` | Pró-labore e lucros que caem na conta |
| `renda-extra` | Renda extra | trabalho | `laptop` | Freelas, consultorias, bônus |
| `aluguel-recebido` | Aluguel recebido | passiva | `key-round` | Imóvel alugado |
| `rendimentos` | Rendimentos fora da B3 | passiva | `piggy-bank` | Juros de CDB, Tesouro e poupança que caíram na conta |
| `reembolso-convenio` | Reembolso do convênio | reembolso | `stethoscope` | Abate Farmácia e consultas |
| `restituicao-ir` | Restituição do IR | eventual | `landmark` | |
| `venda-bens` | Venda de bens | eventual | `tag` | Carro, celular, móveis usados |
| `estornos` | Estornos e devoluções | eventual | `rotate-ccw` | Compra devolvida, conta dividida |
| `presentes-recebidos` | Presentes recebidos | eventual | `gift` | |
| `outras-entradas` | Outras entradas | eventual | `coins` | |
| `resgate-reserva` | Resgate da reserva | reserva | `umbrella` | Obrigatória |

### 6.2 Saídas

| Chave | Nome | Grupo | Fixa | Ícone | Observação |
| --- | --- | --- | --- | --- | --- |
| `reinvestimento` | Reinvestimento | investimento | | `repeat` | Aportes na carteira; obrigatória |
| `outros-investimentos` | Outros investimentos | investimento | | `vault` | Tesouro, CDB, previdência |
| `guardar-reserva` | Guardar na reserva | reserva | | `umbrella` | Obrigatória |
| `moradia` | Moradia | essencial | sim | `house` | Aluguel ou financiamento, condomínio |
| `contas-casa` | Água, luz e gás | essencial | sim | `zap` | |
| `internet-celular` | Internet e celular | essencial | sim | `wifi` | |
| `plano-saude` | Plano de saúde | essencial | sim | `heart-pulse` | Mensalidade do convênio |
| `educacao` | Escola e educação | essencial | sim | `graduation-cap` | Mensalidade, material, cursos |
| `impostos-seguros` | IPTU, IPVA e seguros | essencial | sim | `scroll-text` | |
| `mercado` | Mercado | essencial | | `shopping-cart` | Supermercado, feira, padaria |
| `saude` | Farmácia e consultas | essencial | | `pill` | Remédios, consultas, exames, dentista |
| `transporte` | Transporte | essencial | | `car` | Combustível, app, estacionamento |
| `casa-servicos` | Casa e serviços | essencial | | `wrench` | Diarista, reparos, manutenção |
| `filhos` | Filhos | essencial | | `baby` | Atividades, roupas, mesada |
| `pets` | Pets | essencial | | `paw-print` | Ração, veterinário |
| `restaurantes` | Restaurantes e delivery | estilo | | `utensils-crossed` | |
| `lazer` | Lazer e passeios | estilo | | `ticket` | Cinema, shows, saídas |
| `viagens` | Viagens | estilo | | `plane` | Passagens, hospedagem |
| `compras` | Compras | estilo | | `shopping-bag` | Roupas, eletrônicos, casa |
| `assinaturas` | Assinaturas | estilo | sim | `tv` | Streaming, apps |
| `academia-beleza` | Academia e beleza | estilo | | `dumbbell` | |
| `presentes-doacoes` | Presentes e doações | estilo | | `gift` | |
| `cartao` | Cartão sem detalhar | estilo | | `credit-card` | Só se não lançar as compras uma a uma: senão conta duas vezes |
| `outros-gastos` | Outros gastos | estilo | | `receipt` | |

### 6.3 Ícones das categorias próprias

A lista curada tem os ícones acima e mais: `wallet`, `banknote`, `bus`, `bike`, `fuel`, `shirt`,
`coffee`, `book-open`, `music`, `gamepad-2`, `smartphone`, `sofa`, `hammer`, `droplets`, `flame`,
`lightbulb`, `cake`, `heart`, `users`, `store`, `gem`, `school`, `hospital`, `briefcase-business`,
`calculator`, `trending-up`. As chaves são os nomes do Lucide em kebab-case; o domínio guarda só
a chave, e `components/category-icons.ts` mapeia para o componente e para o nome em português que
o leitor de tela anuncia no seletor de ícones (`CATEGORY_ICON_LABELS`).

## 7. Dados (MongoDB, coleções novas)

Toda consulta filtra por `portfolioId`; editar e excluir filtram por `_id` e `portfolioId`.

- `cash_flow_settings` (um por carteira, índice único em `portfolioId`): `startMonth`,
  `monthlyBudget` (número ou nulo), `reserveStart`, `autoCoverDeficit` (padrão `true`),
  `hiddenCategories` (chaves padrão), `reviewedThrough` (AAAA-MM ou nulo), `timestamps`.
- `cash_flow_entries` (índice `{ portfolioId: 1, date: -1 }`): `direction` (`IN` | `OUT`),
  `category` (chave padrão ou `c-<hex>` de uma própria), `amount`, `date`, `description` (ou nulo),
  `recurring`, `source` (`MANUAL` | `TURNOVER`), `turnoverOf` (AAAA-MM, só na origem `TURNOVER`),
  `timestamps`. A direção é gravada também, para o replay não depender de a categoria existir.
- `cash_flow_categories` (índice em `portfolioId`): `direction`, `group`, `name`, `icon`, `fixed`,
  `archived`, `timestamps`.

Sem migração: as coleções nascem vazias. O banco de desenvolvimento é o de produção: testes na tela
gravam dados reais.

## 8. Servidor

### 8.1 Leitura

`getCashFlowView(month)` (`server/cash-flow-view.ts`, `traced("view.cash-flow")`, React `cache`):
`getTenant()` (que chama `connection()`), o mês de São Paulo, e em paralelo a configuração, os
lançamentos desde o início, as categorias próprias, `getMyDividends`, `getMyTransactions` (a
conferência) e `getMyDividendForecast` (a data do último extrato). O DY vem de
`getPortfolioSnapshot("TODOS")` só quando há sobra acumulada positiva. Devolve o DTO da tela, sem
`portfolioId` (o `id` do lançamento e da categoria própria só os identificam, como em Transações).
Sem configuração, devolve `configured: false` e a tela mostra o início (§9.1). `?mes=` inválido,
anterior ao início ou futuro cai no mês atual.

Span com contagens apenas: `koinos.view.entries`, `koinos.view.months`,
`koinos.cash_flow.turnover_pending`.

### 8.2 Actions (`actions.ts`, `authActionClient`, Zod, `refresh()`)

| Action | Entrada | Regras |
| --- | --- | --- |
| `saveCashFlowSettingsAction` | início, teto, reserva inicial, cobertura, ocultas, `initial` | Teto e reserva de 0 a R$ 10 milhões no centavo; ocultas só chaves padrão não obrigatórias. Mudar o início para depois de um lançamento existente é recusado. Com `initial` (o card do início) só cria: numa aba antiga, não sobrescreve a configuração. Mostrar uma padrão com o nome de uma própria visível é recusado. |
| `saveCashFlowEntryAction` | id (editar), categoria, valor, data, descrição, recorrente | Categoria existe e não está arquivada (ao editar, a atual vale); direção pela categoria; data entre o início e hoje. Lançamento de origem `TURNOVER` pode ser editado e excluído como os outros. |
| `deleteCashFlowEntryAction` | id | Filtro por `_id` e `portfolioId`. |
| `launchRecurringAction` | mês | Sob a trava da carteira, recalcula as sugestões no servidor (§5.8) e insere só as que faltam. |
| `saveCashFlowCategoryAction` | id (editar), nome, direção, grupo, ícone, fixa, arquivada | Nome único entre as visíveis; ícone da lista curada; grupo compatível com a direção. Uma categoria com lançamentos não muda de direção. |
| `resolveTurnoverAction` | mês, escolha (`ACUMULAR` | `NOVO_APORTE` | `ENTENDI`), valor | O mês tem de ser o anterior ao atual e não revisado; o servidor refaz o replay e recusa valor acima da sobra. Atômica (§5.4). |

`metadata.actionName` em todas; `traceInput: ["month"]` só na virada. Nenhum valor, descrição ou id
vai para o APM.

### 8.3 Erros

`ActionError` com mensagem para o dono ("Esse mês já foi fechado.", "O controle começa em …",
"Categoria arquivada."). Qualquer outro erro vira a mensagem genérica.

## 9. Tela (`/fluxo-de-caixa`)

Menu: `nav-items.ts`, grupo `carteira`, depois de Independência, "Fluxo de caixa", ícone `Wallet`,
azulejo `--tile-teal`, sem aba própria (fica no "Mais" do iPhone). `proxy.ts`:
`/fluxo-de-caixa/:path*`.

### 9.1 Sem configuração

Um card "Comece o controle": mês de início (padrão o atual), teto mensal (opcional, `MoneyInput`
com `allowEmpty`), reserva hoje e a cobertura automática (`Switch`, ligada). Salvar cria a
configuração.

### 9.2 Com configuração

> Substituída em 2026-11-28 por `2026-11-28-fluxo-de-caixa-redesign-design.md` (a ordem da tela, o
> topo, os cards e o "Para onde foi"). O texto abaixo fica como registro da primeira versão.

Cabeçalho: "Fluxo de caixa", "Entradas, saídas e o que sobra para aportar." Ações no desktop:
"Novo lançamento" e "Configurar"; no iPhone, o botão redondo da tab bar é "Novo lançamento" e o
"Configurar" vai para o fim da página.

Dentro do `<Suspense>`, de cima para baixo:

1. `MonthPicker` (o de Reinvestimento) com os meses do início até o atual.
2. **Card da virada** (§5.4), só no mês atual e com pendência.
3. **Quatro cards de número** (`MetricCard`, quatro linhas cada, valores sob `Sensitive`):
   - **Saldo do mês** (`wallet`): o resultado ("até agora" no mês aberto); Sobra anterior, Entradas,
     Saídas, Reserva (líquido).
   - **Ritmo de gastos** (`gauge`): "R$ 85,40 por dia" e o selo (No ritmo, Atenção, Estourado);
     Teto + sobra, Gasto do dia a dia, Contas fixas, Disponível (N dias). Mês fechado: "92% do
     teto".
   - **Liberdade** (`flag`): a % de 12 meses; No mês, Essencial coberto, Taxa de poupança,
     Capacidade de aporte do mês.
   - **Reserva** (`umbrella`): o saldo; Cobre N meses do essencial, Guardado, Resgatado, Coberto
     pela reserva.
4. **Lançamentos do mês:** lista por dia (mais recente primeiro), cada linha com o azulejo do ícone,
   nome da categoria, descrição, valor (entradas em `text-gain` com "+"), selo "fixo" quando
   recorrente. A linha automática "Proventos B3" fica no topo, com a data do último extrato e o link
   para Proventos, aberto no mês (`/proventos?mes=`). Clicar numa linha abre o formulário preenchido (com Excluir no rodapé). Botão
   "Lançar fixos (N)" quando houver sugestões. Estado vazio com o convite para o primeiro
   lançamento.
5. **Para onde foi:** duas colunas (Entradas, Saídas), com os grupos, o subtotal de cada um e as
   categorias com ícone, valor e % do lado. Sob Reinvestimento, a conferência (§5.7). O total de
   cada lado é o das entradas e saídas do card do saldo: a reserva aparece com o subtotal, fora do
   total e sem %.

### 9.3 Formulários

- **Lançamento** (`ResponsiveDialog`, folha no iPhone): `SegmentedControl` Entrada/Saída; as
  categorias como grade de azulejos (ícone e nome, agrupadas pelos grupos, um `radiogroup` navegável
  por setas); `MoneyInput` grande; data (padrão hoje em São Paulo; vendo um mês passado, o último
  dia dele, para o lançamento cair no mês da tela; calculada no evento que abre, não no render);
  descrição; `Switch` "Repete todo mês". Enter registra.
- **Configurar:** os campos de §9.1, mais a lista das categorias padrão com o interruptor de
  mostrar (as obrigatórias sem interruptor) e as próprias com editar e arquivar, e "Nova categoria"
  (nome, direção, grupo, ícone numa grade, conta fixa).
- **Novo aporte da virada:** o valor (`MoneyInput`, padrão a sobra) e "Aportar", que leva a
  `/recomendacoes?valor=`.

## 10. Depois desta entrega (melhorias sugeridas)

1. **Aviso no sino** quando a reserva cobriu um déficit ou há virada pendente (o pilar 3 da spec).
   Fica para depois para não ligar `portfolio/server` a `cash-flow/server` nos dois sentidos.
2. **Independência com o gasto real:** mapear as categorias nos itens do plano (essencial,
   sazonais, viagens, saúde, escola) e mostrar o gasto médio de 12 meses contra o que o plano
   supõe, com um "usar estes valores".
3. **Proventos a receber** do mês como previsão, ao lado da linha automática (o `/proventos` já
   calcula).
4. **Repor a reserva** como terceira escolha da virada, com uma meta de reserva (ex.: 6 meses do
   essencial).
5. **Importar extrato do banco** (OFX/CSV) com sugestão de categoria.
6. **Teto por mês com histórico**, para o "% do teto" dos meses antigos não mudar quando o teto
   muda.

## 11. Testes

- `domain/categories.test.ts`: chaves únicas, toda padrão com ícone da lista curada, `offsets`
  apontando para uma saída existente, obrigatórias não ocultáveis, grupos compatíveis com a direção.
- `domain/cash-month.test.ts`: corrente com meses vazios; início ignorando proventos anteriores;
  cobertura total, parcial e desligada; mês aberto sem cobertura; movimentos da reserva; resgate
  maior que a reserva; lançamento atrasado refazendo a corrente; as invariantes em 500 históricos
  sorteados.
- `domain/pacing.test.ts`: os três casos da spec (ajustados à sobra), sem teto, conta fixa no dia 1
  sem "Atenção", estourado em `≤ 0`, disponível negativo, meta diária para baixo no centavo,
  reembolso abatendo o consumo.
- `domain/ratios.test.ts`: nulos sem consumo, janela de 12 meses e a de menos meses, renda passiva
  fora da B3, reembolso no essencial, taxa de poupança, custo de oportunidade.
- `domain/turnover.test.ts`: só o mês anterior, revisado, déficit coberto e não coberto, valor
  máximo do novo aporte.
- `domain/recurring.test.ts`: dia 31 em novembro, dia que ainda não chegou, já lançado não repete.
- `schemas.test.ts`: valor (zero, negativo, centavos, teto), data futura e antes do início,
  descrição longa.
- `components/category-icons.test.ts`: toda chave da lista curada tem componente.
- `shared/components/nav-items.test.ts`: o item novo no grupo Carteira e no "Mais".

## 12. Decisões da revisão (minhas, para o dono conferir)

1. **O card do saldo fecha a conta:** a linha "Reserva" é o líquido do mês com a cobertura
   (resgates − guardado + coberto), então o valor do card é sempre sobra anterior + entradas −
   saídas + reserva. No mês fechado, é a sobra depois da cobertura.
2. **A cobertura usa só reserva positiva:** `min(déficit, max(0, reserva depois dos movimentos))`.
3. **Mês que fechou em exatamente zero, sem cobertura, não pede virada.**
4. **Fixo já lançado** quer dizer mesma categoria e mesma descrição (sem diferenciar maiúsculas,
   espaços nas pontas; as duas vazias contam como iguais), qualquer valor: o salário PJ muda de mês
   a mês e não pode ser sugerido de novo depois de lançado com outro valor. A sugestão copia o valor
   do mês anterior, que o dono edita depois.
5. **Grupos das categorias próprias:** entrada em trabalho, passiva ou eventual; saída em essencial,
   estilo de vida ou investimento. Reembolso (com `offsets`) e reserva são só das padrão.
6. **Liberdade no primeiro mês:** sem nenhum mês fechado, o valor do card é o do mês aberto, e o
   rótulo diz "no mês".
7. **Mudar o início para antes** reinterpreta a reserva inicial como o saldo no novo início.
8. **Trava extra da virada:** índice único parcial em `{ portfolioId, turnoverOf }` para os
   lançamentos de origem `TURNOVER`, além da transação.

Ficam com quem constrói: a forma exata do DTO e a divisão em componentes, a ordem das categorias na
grade (a das tabelas é a sugerida) e os textos de ajuda (as observações da §6 são a base).

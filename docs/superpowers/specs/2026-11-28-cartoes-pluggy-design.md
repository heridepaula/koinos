# Cartões de crédito no fluxo de caixa (Pluggy)

Data: 2026-11-28. Origem: a spec externa `especifica_o_t_cnica_otimiza_o_pluggy_cart_es.md` (mesma
pasta), revisada na conversa de 2026-11-28 com os dados reais do cartão do Inter, lidos pela API da
Pluggy só para leitura. Código: feature nova `src/features/credit-cards` (o espelho dos dados da
Pluggy) e mudanças em `src/features/cash-flow` (spec `2026-11-27-fluxo-de-caixa-design.md`).

## 1. Intenção

O gasto do cartão chega ao fluxo de caixa sem digitação. A fatura fechada entra no mês em que
fechou, com o gasto dela por categoria. O ritmo diário acompanha as compras do mês, dia a dia, sem
esperar o fechamento.

**Objetivos**
- A fatura fechada no mês do fechamento, pelo que foi gasto nela, separada por categoria.
- O ritmo diário (e o "% do teto") pelas compras do mês no cartão.
- Leitura agendada e em segundo plano: abrir a página nunca chama a Pluggy.
- Ver as compras de uma fatura fechada e corrigir a categoria de uma compra, com a opção de valer
  para as próximas do mesmo estabelecimento.

**Fora do escopo:** conta corrente (Pix, boleto, débito), investimentos e empréstimos da Pluggy;
parcelas futuras como previsão; webhook; o Pluggy Connect dentro do app (a conexão é feita no Meu
Pluggy e no painel da Pluggy); qualquer escrita na Pluggy (nem a correção de categoria); IA para
categorizar.

**Anti-objetivos (falha mesmo funcionando):** o pagamento da fatura contar como gasto; a mesma
compra contar duas vezes (pendente e confirmada, ou fatura e lançamento à mão); abrir a página
chamar a Pluggy; a página quebrar porque a Pluggy caiu; descrição, valor ou id do cartão no APM ou
no Gemini.

## 2. Decisões do dono (2026-11-28)

1. **Só a fatura fechada entra no mês, no mês do fechamento.** "Pegue somente o fechamento da fatura
   no mês, podendo ser exibido os gastos dessa fatura quando estiver fechada."
2. **O ritmo diário usa as compras do mês.** "Use os dados de compras no mês para calcular o ritmo de
   gastos diários."
3. **"Implemente"**, depois dos ajustes propostos: o valor da fatura no mês é o gasto dela, não o
   total a pagar; o que o banco cobra e não detalha vira "Outros da fatura"; cada compra vai para uma
   categoria do fluxo, e a correção pode valer para o estabelecimento; os dois números (a fatura e as
   compras do mês) aparecem lado a lado, cada um com o seu nome; no ritmo, cada parcela conta no mês
   em que o cartão a cobra.
4. **Cartões:** o do Inter (o item do Meu Pluggy já existe) e o Amazon Bradescard (falta o item).

## 3. O que os dados reais mostraram (cartão do Inter, 12 meses, lidos em 2026-11-28)

- O item é do Meu Pluggy (conector 200, `MeuPluggy`), com a conta corrente e o cartão (Mastercard
  Black). A Pluggy atualiza o item sozinha a cada 24 h; ele não aceita atualização forçada.
- 1.934 transações: 1.858 débitos, todos positivos, e 76 créditos, todos negativos.
- `operationType` não separa nada: 1.929 vêm como `PAGAMENTO`, inclusive as compras; 4 `TARIFA`;
  1 `CASHBACK`.
- O pagamento da fatura vem como "PAGAMENTO ON LINE", na categoria "Shopping" e sem `merchant`. Cada
  um bateu, no mesmo dia (um no dia seguinte), com um boleto "Pagamento efetuado" na conta corrente:
  é dinheiro saindo da conta, inclusive os pagamentos antecipados pequenos durante o ciclo.
- Parcelas: a 1ª tem a data da compra. As seguintes chegam `PENDING`, com a mesma data da compra e
  sem `billId`. Quando a fatura cobra uma delas, ela vira `POSTED` com a data do lançamento na fatura
  (`purchaseDate` guarda a da compra). Em novembro, 27 parcelas futuras (R$ 1.431,97) estavam
  pendentes com data de novembro.
- `date` é um instante UTC: uma compra às 21:25 de 27/11 em São Paulo vem como 00:25Z de 28/11. As
  sem hora vêm às 03:00Z (meia-noite em São Paulo).
- Toda `POSTED` tem `creditCardMetadata.billId`; nenhuma `PENDING` tem.
- Todas têm categoria da Pluggy (41 diferentes, em inglês), algumas erradas: a Amazon como
  "Bookstore", o pagamento da fatura como "Shopping".
- 13 faturas, com `billClosingDate` (dia 22 ou 23), `dueDate` (dia 1), `totalAmount`,
  `financeCharges` e `payments`. Não há campo de estado: a lista só tem faturas fechadas.
- **A conta da fatura fecha ao centavo** nas três últimas: total(B) = total(B−1) − pagamentos(B) +
  compras(B) − estornos(B) + R$ 36,50. Os R$ 36,50 não aparecem como transação em nenhuma das contas.
  > Corrigido em 2026-11-29: não é tarifa nem anuidade do Inter. É uma parcela da assinatura da Suno
  > ("TRMF CONSULT SUNOMEMBR", 12 × R$ 36,50, compra de 24/11/2025) que a Pluggy ainda não devolvia.
  > Numa nova leitura as parcelas 11/12 e 12/12 chegaram e o resto das faturas de outubro e novembro
  > foi a zero; só a de setembro segue com os 36,50 (a 10/12 nunca veio). As faturas de maio a agosto
  > têm restos maiores (R$ 203,16 e 150,62) pelo mesmo motivo: parcelas de compras de antes da janela
  > de 12 meses. O IOF internacional (R$ 3,50 e 3,85) vem como transação e já entra nas compras.
- A Pluggy estava lenta e instável: de 11 a 18 s por página de 500 transações, `/categories` em
  60 s, e erros 502/504 em várias chamadas (um a cada duas, em alguns momentos).
- O fluxo de caixa começa em 2026-11, com teto, e não tem nenhum lançamento: nada a duplicar.

## 4. Análise da spec original

A spec externa acertou a fonte (a Pluggy) e errou quase todas as regras. Os furos e onde cada um foi
resolvido:

| # | Furo | Correção |
| --- | --- | --- |
| 1 | O sinal está invertido: "compra se `amount < 0`". Na Pluggy, compra no cartão é positiva. Todas as compras virariam estornos, e o pagamento da fatura (R$ 10.064,62 em 30/10) viraria compra. | Compra é positiva (§5.2). |
| 2 | O pagamento da fatura entraria como lançamento: contado junto com as compras, o mesmo dinheiro sai duas vezes. | O pagamento é reconhecido e fica fora (§5.2). |
| 3 | As parcelas futuras chegam pendentes com a data da compra: a spec as contaria no mês da compra, e de novo quando a fatura as cobra. | Parcela futura não é gravada (§5.2). |
| 4 | `fetchTransactions` usa `GET /transactions`, que a Pluggy descontinuou e mantém só até 2026-12-31. E a spec lê uma página de 500 e para: o cartão tem uns 160 lançamentos por mês. | `GET /v2/transactions` com cursor, até a última página (§7.1). |
| 5 | "Atualização forçada (`PATCH /items`) a cada 6 h": o item do Meu Pluggy não aceita `PATCH`; ele é atualizado pela Pluggy a cada 24 h. | Leitura agendada da cópia da Pluggy (§7.3). |
| 6 | `bills.filter(b => b.state === 'CLOSED')` e `bill.closeDate`: os campos não existem. Nenhuma fatura seria gravada. | `billClosingDate`; a lista da Pluggy já é só de fechadas (§5.3). |
| 7 | Nada liga as coleções ao fluxo de caixa: o mês, o ritmo e as categorias não mudariam. | Replay e ritmo (§6). |
| 8 | O webhook não tem senha, responde e continua o trabalho sem `after()` (na Vercel, a função pode congelar antes), ignora `transactions/updated` e `transactions/deleted` e relê `lastSyncedAt − 48h` sem apagar nada: uma compra pendente cancelada ficaria para sempre. | Leitura agendada com a janela substituída, inclusive o que sumiu (§7.3). Webhook fica para depois (§10). |
| 9 | `new Date(tx.date)` em UTC: depois das 21h do último dia, a compra cai no mês seguinte. | Dia de São Paulo (§5.1). |
| 10 | Grava a categoria da Pluggy, em inglês, como está: ela não é uma categoria do fluxo de caixa. | Mapa para o catálogo e correção pelo dono (§6.2). |
| 11 | "Inter = 2, Bradesco = 4" e os nomes das instituições fixos no código: com o Meu Pluggy, todo item é o conector 200. | O nome vem das contas do item (§7.2). |
| 12 | O total a pagar não é o gasto: o Inter abate os pagamentos antecipados (R$ 498,00 no ciclo de novembro), e um saldo anterior não pago entraria de novo. | Gasto da fatura pela conta de §5.3. |
| 13 | "30 chamadas/mês por instituição", "~8 atualizações/dia": são limites entre a Pluggy e o banco. Nossa leitura usa a cópia da Pluggy, cujo limite é por minuto (360 por IP). | Quatro leituras por dia (§7.3). |
| 14 | `userId`, `connectToDatabase`, `@/lib/mongodb`, `pluggy-sdk`, `process.env` direto, feature `pluggy` com `domain/types` importada de `server`. | `Tenant` e `portfolioId`, `connectMongo` e Mongoose, `fetch` próprio (como os outros adaptadores, visível no APM), `shared/env.ts`, fronteiras das features. |
| 15 | `console.warn` com o id da conta e o erro inteiro. | Só contagens nos spans e nos logs (§7.5). |

## 5. Regras do cartão (feature `credit-cards`, puras)

### 5.1 O dia

O dia de uma transação é o dia de São Paulo do instante `date` (o `todayTradeDate` do instante),
guardado à meia-noite UTC como as datas de negócio. `purchaseDate`, `dueDate` e `billClosingDate`
são datas (a Pluggy manda `2026-11-23T00:00:00`, sem fuso): vale o `AAAA-MM-DD`.

### 5.2 O tipo de cada transação (contas `CREDIT`)

- **Compra** (`CHARGE`): `amount > 0`. Inclui parcela, tarifa, IOF e juros.
- **Pagamento** (`PAYMENT`): `amount < 0` e (`operationType = PAGAMENTO_FATURA`, ou `categoryId =
  05100000` "Credit card payment", ou a descrição, em maiúsculas e sem acento, começa com
  `PAGAMENTO`, `PAGTO` ou `PGTO`). Nunca é gasto: é dinheiro da conta indo para o cartão.
- **Estorno** (`REFUND`): os outros `amount < 0` (devolução, cashback). Abate o gasto.
- **Parcela futura:** `PENDING` com `installmentNumber > 1`. Não é gravada: ela conta quando a fatura
  a cobra e chega `POSTED`.
- Contas que não são `CREDIT` não são lidas.

### 5.3 A fatura fechada

- **Fechada:** listada em `/bills` e com fechamento até hoje (São Paulo). Uma fatura com fechamento
  no futuro é ignorada até lá.
- **Fechamento:** `billClosingDate`. Sem ele (conexões antigas não têm), o dia da última transação
  `POSTED` da fatura; sem transação, `dueDate − 7` dias.
- **Gasto da fatura** (o que entra no mês): `total(B) − total(B−1) + Σ pagamentos(B)`, onde B−1 é a
  fatura anterior do mesmo cartão (vencimento de 20 a 40 dias antes) e pagamentos(B) são os
  pagamentos com o `billId` de B (o Inter liga a B o que foi pago durante o ciclo dela, inclusive o
  pagamento da fatura anterior). Vale quando B−1 existe e há pagamento ligado a B, ou B−1 tem total
  zero. Senão: compras − estornos com o `billId` de B, e a fatura fica marcada `reconciled: false`.
- **Linhas:** compras − estornos de B por categoria do fluxo (§6.2). **Outros da fatura** = gasto −
  Σ linhas (pode ser negativo; aparece na folha da fatura).
- **Exemplo real** (fatura com vencimento em 01/12/2026): 8.694,51 − 10.064,62 + 10.562,62 =
  **9.192,51**; compras 9.208,05 − estornos 52,04 = 9.156,01; outros da fatura 36,50. Das outras
  duas: 10.064,62 − 8.177,02 + 8.198,09 = 10.085,69 (compras 10.049,19) e 8.177,02 − 9.013,96 +
  9.349,74 = 8.512,80 (compras 8.919,53 − estornos 443,23). Os três com os mesmos 36,50.
- A conta vale também para o rotativo: o saldo anterior não pago sai pela subtração, e os juros
  ficam como gasto.

### 5.4 As compras do mês (o ritmo)

Compras e estornos com o dia (§5.1) no mês, pendentes ou confirmados. Pagamentos nunca; parcelas
futuras não existem (não são gravadas). Uma parcela confirmada conta no dia em que a fatura a cobrou.

### 5.5 O estabelecimento

`merchantKey`: a descrição em maiúsculas, sem acento, cortada no primeiro bloco de dois ou mais
espaços (os bancos completam o nome até ~22 caracteres e põem a cidade depois), sem dígitos,
asteriscos e pontuação no fim, com os espaços simples. "DROGASIL2807" vira "DROGASIL"; "AMAZON BR
         SAO" vira "AMAZON BR".

## 6. No fluxo de caixa

### 6.1 O replay

- Cada fatura fechada com fechamento a partir de `startMonth` entra no mês do fechamento como saída,
  por categoria: as linhas (§5.3) nas categorias delas e o "Outros da fatura" em Outros gastos.
  Conta no saldo, no consumo, no essencial, nas contas fixas, nos totais por categoria e nos índices
  como qualquer saída lançada.
- Os lançamentos à mão continuam iguais. "Cartão sem detalhar" continua no catálogo, para cartões
  não conectados.
- **Invariante:** em qualquer histórico, a sobra final = Σ entradas − Σ saídas (com as faturas) +
  Σ reserva + Σ coberturas. O teste das 500 histórias sorteadas passa a sortear faturas.
- A virada não muda: a sobra do mês já desconta a fatura que fechou nele (a de 23/11 sai da conta em
  01/12, e a virada de 01/12 não oferece aportar esse dinheiro).

### 6.2 A categoria de cada compra

Ordem: a correção do dono para a compra; a regra do dono para o estabelecimento (`merchantKey`); o
mapa da Pluggy (pelo `categoryId`, depois o pai de 4 dígitos `XXXX0000`, depois o de 2 `XX000000`);
Outros gastos. Uma correção ou regra só vale para uma categoria de saída de consumo (essencial ou
estilo de vida) que exista e não esteja arquivada, e nunca "Cartão sem detalhar"; senão é ignorada.

| Pluggy | Categoria do fluxo |
| --- | --- |
| 10 Groceries | Mercado |
| 11 Food and drinks (restaurantes, delivery) | Restaurantes e delivery |
| 18 Healthcare (farmácia, dentista, ótica, clínicas) | Farmácia e consultas |
| 19 Transportation (app, transporte público, postos, estacionamento, pedágio, manutenção, multas) | Transporte |
| 19050004 Vehicle ownership taxes and fees | IPTU, IPVA e seguros |
| 08 Shopping (online, eletrônicos, roupas, livraria, esporte, papelaria, cashback) | Compras |
| 08030000 Pet supplies and vet | Pets |
| 08050000 Kids and toys | Filhos |
| 17 Housing, 17010000 Rent | Moradia |
| 17020000 Utilities (água, luz, gás) | Água, luz e gás |
| 17030000 Houseware | Compras |
| 17040000 Urban land and building tax | IPTU, IPVA e seguros |
| 07010000 Telecommunications, Internet, Mobile | Internet e celular |
| 07010003 TV, 09 Digital services (streaming) | Assinaturas |
| 09010000 Gaming | Lazer e passeios |
| 07020000 Education (cursos, faculdade, escola, creche) | Escola e educação |
| 07030000 Wellness and fitness (academia, esportes) | Academia e beleza |
| 07040000 Tickets (estádios, museus, cinema, shows) | Lazer e passeios |
| 21 Leisure, 14 Gambling | Lazer e passeios |
| 12 Travel | Viagens |
| 13 Donations | Presentes e doações |
| 15 Taxes, 20 Insurance | IPTU, IPVA e seguros |
| 200300000 Health insurance | Plano de saúde |
| 15030000 Tax on financial operations (IOF), 16 Bank fees, 02 juros e financiamentos | Outros gastos |
| 01, 03, 04, 05, 06, 07 (Services genérico), 99 e o resto | Outros gastos |

O mapa cobre todos os `categoryId` da árvore da Pluggy de 2026-11-28 (os seguros vêm com 9 dígitos,
`200100000`). Nada do cartão vai a uma IA: o Gemini gratuito pode treinar com os prompts.

### 6.3 O ritmo e o "% do teto"

> Substituído em 2026-12-01: o ritmo e o % do teto leem as faturas (as fechadas no mês mais a fatura
> aberta estimada), não as compras do mês; as compras por data seguem em Gastos, no calendário e em
> `cards.purchases` (plano `2026-12-01-parcelas-no-teto.md`).

- O card "Ritmo de gastos" usa, em qualquer mês, o consumo do mês **pelas compras**: os lançamentos de
  consumo do mês + as compras do mês no cartão (§5.4) pelas categorias (com as contas fixas, como a
  escola parcelada no cartão) − os reembolsos que abatem (convênio), piso 0. As faturas fechadas
  ficam fora do ritmo. "Gasto do dia a dia", "Contas fixas" e o "% do teto" do mês fechado saem da
  mesma conta.
- O saldo, os totais por categoria ("Para onde foi"), a liberdade, a poupança e a reserva usam o
  replay (com as faturas).
- Uma nota no card: "Inclui R$ 6.149,34 de compras no cartão (110). A fatura entra no saldo quando
  fecha."

## 7. Servidor

### 7.1 O adaptador da Pluggy (`credit-cards/server/pluggy-client.ts`)

- `POST /auth` com `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET`: a chave vale 2 h e é reusada por
  1 h 50 na instância.
- `GET /items/{id}` (estado do item e `lastUpdatedAt`), `GET /accounts?itemId=`, `GET
  /bills?accountId=&page=` (todas as páginas) e `GET /v2/transactions?accountId=&dateFrom=`, seguindo
  o `next` até `null`.
- Timeout de 30 s por chamada. Até 4 tentativas em 5xx, 429 e erro de rede (espera de 2, 4 e 8 s, ou
  o `Retry-After`); 401, 403 e 404 não repetem.
- O JSON passa por parsers puros (`domain/pluggy-parse.ts`): um registro inválido (sem id, valor que
  não é número, data inválida) é descartado e contado; um envelope inválido derruba a leitura.

### 7.2 Coleções (feature `credit-cards`)

Toda consulta filtra por `portfolioId`.

- `card_connections`: `portfolioId`, `itemId` (índice único: um item pertence a uma carteira),
  `accounts` (`accountId`, `type`, `name`, `brand`), `itemStatus`, `itemUpdatedAt`,
  `lastSyncStartedAt`, `lastSyncAt`, `lastSyncError` (código: `NOT_FOUND`, `UNAUTHORIZED`,
  `UNAVAILABLE`, `INVALID_DATA`), `syncedFrom` (o primeiro dia já lido inteiro), `timestamps`.
- `card_bills`: `portfolioId`, `itemId`, `accountId`, `billId` (único por carteira), `dueDate`,
  `closingDate` (ou nulo), `totalAmount`, `minimumPayment`, `financeCharges` (soma), `timestamps`.
- `card_transactions`: `portfolioId`, `itemId`, `accountId`, `pluggyId` (único por carteira), `date`
  (dia de São Paulo), `amount` (sinal da Pluggy), `description`, `merchantKey`, `pluggyCategoryId`,
  `status`, `kind`, `billId`, `installmentNumber`, `totalInstallments`, `purchaseDate`, `timestamps`.
- Em `cash-flow`: `cash_flow_card_rules`: `portfolioId`, `scope` (`TX` ou `MERCHANT`), `key` (o `_id`
  da transação do cartão ou o `merchantKey`), `category`, `timestamps`; único em `{ portfolioId,
  scope, key }`.

### 7.3 A leitura (`credit-cards/server/card-sync.ts`)

- **Gatilhos:** o cron-job.org chama `/api/cron/cards` às 08:00, 12:00, 16:00 e 20:00 (São Paulo); o
  "Conectar" e o "Ler agora" da tela também disparam a leitura (o "Ler agora", no máximo a cada
  10 min por conexão).
- A rota responde na hora (`{ connections }`) e lê em `after()`, com `maxDuration = 300`: a Pluggy
  leva de 10 a 60 s por chamada, e o cron-job.org corta em 30 s. O resultado fica no status da
  conexão e no span.
- Uma trava no Redis por item (`cards:<itemId>`, 5 min): duas leituras do mesmo item não se cruzam.
- **Janela:** na primeira leitura (sem `syncedFrom`), desde o 1º dia do mês de 12 meses atrás (o que a
  Pluggy tem); depois, desde o 1º dia de dois meses atrás (o ciclo aberto e o último fechado).
- **Por conta `CREDIT`:** lê todas as faturas e as transações da janela, e grava numa transação do
  Mongo: as faturas substituem as da conta; as transações são gravadas por `pluggyId`, e as da conta
  com dia a partir do segundo dia da janela que não voltaram são apagadas (pendente cancelada,
  pendente que virou outra transação). Uma falha no meio não grava nada da conta. Um item removido
  durante a leitura não recebe dados.
- **Status:** `lastSyncStartedAt` no começo; no fim, `lastSyncAt`, `syncedFrom`, `itemStatus`,
  `itemUpdatedAt`, `accounts` e `lastSyncError` (nulo no sucesso).

### 7.4 Actions

| Action | Feature | Entrada | Regras |
| --- | --- | --- | --- |
| `connectCardItemAction` | credit-cards | `itemId` (UUID) | Integração configurada; item ainda não conectado (em nenhuma carteira); grava a conexão e lê em `after()`. |
| `refreshCardItemsAction` | credit-cards | — | As conexões da carteira, cada uma só se a última leitura começou há mais de 10 min; lê em `after()`. |
| `removeCardItemAction` | credit-cards | `itemId` | Apaga a conexão, as faturas e as transações dela, numa transação. |
| `setCardCategoryAction` | cash-flow | `id` (da compra), `category`, `scope` | Categoria de consumo existente e não arquivada; a compra existe na carteira; grava a regra da compra (`TX`) ou do estabelecimento (`MERCHANT`, e apaga a da compra para a nova regra valer). |

`metadata.actionName` em todas; nenhuma entrada vai ao APM.

### 7.5 Privacidade e APM

- Spans `cards.sync` (por conexão) só com contagens: contas, faturas, transações, apagadas,
  descartadas, chamadas e novas tentativas, mais `koinos.cards.outcome` (`ok`, `busy`, `error`) e
  `koinos.cards.backfill`. Nenhuma descrição, valor ou id.
- A redação do APM passa a trocar UUIDs no caminho das URLs por `:id` (`/items/<uuid>` vira
  `/items/:id`): a query string já saía, mas o caminho levava o id do item.
- Os segredos ficam no `.env.local` e na Vercel (Production, Sensitive): `PLUGGY_CLIENT_ID` e
  `PLUGGY_CLIENT_SECRET`. Sem os dois, a integração fica desligada e a tela diz isso.

## 8. Tela (`/fluxo-de-caixa`)

- **Lançamentos do mês:** uma linha por fatura fechada no mês, depois da linha dos proventos: o
  azulejo do cartão, "Fatura BLACK", "BANCO INTER · fechou em 23/11 · vence em 01/12" e o gasto
  (−R$ 9.192,51). Clicar abre a folha da fatura.
- **Folha da fatura** (`ResponsiveDialog`): o gasto da fatura; o total a pagar do banco; quando
  diferem, a diferença explicada ("R$ 498,00 já pagos antes do fechamento"); "Outros da fatura" quando
  houver; o gasto por categoria; as compras por dia (descrição, parcela "2/10", valor, estornos com
  "+") com a categoria de cada uma. Tocar numa compra abre a troca de categoria (as de consumo) com
  "Usar também nas próximas de AMAZON BR" (ligado por padrão).
- **Ritmo de gastos:** a nota com as compras do mês no cartão (§6.3).
- **Configurar:** a seção "Cartões de crédito": cada conexão com os cartões, quando foi lida e quando a
  Pluggy atualizou, o erro (em português), "Ler agora" e "Remover"; o campo "ID do item" com
  "Conectar" e o passo a passo (conectar o banco no Meu Pluggy, autorizar no painel da Pluggy com o
  conector MeuPluggy, copiar o ID do item). Sem as variáveis, a seção diz que a integração está
  desligada.
- Valores sob `Sensitive`, como no resto do fluxo de caixa.

## 9. Testes

- `credit-cards/domain/classify.test.ts`: os tipos com as descrições reais do Inter ("PAGAMENTO ON
  LINE", estornos da SHEIN e da Shopee, IOF, cashback), `PAGAMENTO_FATURA`, `05100000`; parcela
  futura; o dia de São Paulo (00:25Z, 03:00Z, a virada do mês); `merchantKey`.
- `credit-cards/domain/bill-spending.test.ts`: as três faturas reais ao centavo, com os 36,50; sem a
  anterior; anterior com total e sem pagamento ligado (`reconciled: false`); a anterior fora dos 20 a
  40 dias; o fechamento sem `billClosingDate`; rotativo (saldo anterior e juros).
- `credit-cards/domain/sync-window.test.ts`: primeira leitura (12 meses), as seguintes (2 meses), o
  que apagar (só da conta, só a partir do segundo dia da janela).
- `credit-cards/domain/pluggy-parse.test.ts`: transação, fatura, conta e item; registros inválidos
  descartados; data sem fuso.
- `cash-flow/domain/card-categories.test.ts`: todo `categoryId` da árvore cai numa saída de consumo
  do catálogo; a ordem (compra, estabelecimento, mapa, Outros gastos); correção para categoria
  arquivada, inexistente, de investimento ou "Cartão sem detalhar" ignorada.
- `cash-flow/domain/card-month.test.ts`: a fatura no mês do fechamento, só a partir do início, as
  linhas e os outros da fatura; as compras do mês (estornos abatem, pagamento nunca).
- `cash-flow/domain/cash-month.test.ts`: a fatura no saldo, no consumo, nas fixas e nos totais; as
  invariantes com faturas sorteadas.
- `cash-flow/domain/view.test.ts`: o ritmo e o "% do teto" pelas compras; as faturas do mês no DTO.
- `cash-flow/schemas.test.ts`: a entrada da correção de categoria. `credit-cards/schemas.test.ts`: o
  `itemId`.
- `shared/lib/telemetry-redaction.test.ts`: UUID no caminho e a query string.

## 10. Depois desta entrega

1. **Webhook** (`item/updated`, `transactions/*`) como gatilho da mesma leitura, com segredo no
   cabeçalho: os dados chegariam minutos depois da atualização diária do Meu Pluggy.
2. **As compras da fatura aberta** numa folha, como a da fatura fechada (hoje só o total aparece no
   ritmo).
3. **O cartão Amazon Bradescard**: conectar no Meu Pluggy e colar o ID do item. Conferir no primeiro
   dia se as faturas chegam no fechamento ou só no vencimento, e o texto do pagamento.
4. **Conta corrente:** Pix, boleto e débito do Inter, com o pagamento da fatura reconhecido dos dois
   lados.
5. **Parcelas futuras** como previsão dos próximos meses.

## 11. Decisões minhas (para o dono conferir)

1. **Uma feature nova, `credit-cards`,** guarda o espelho da Pluggy (conexões, faturas e transações);
   o `cash-flow` decide categorias, meses e ritmo. A spec externa misturava os dois.
2. **Leitura agendada, quatro vezes por dia, sem webhook:** o Meu Pluggy atualiza uma vez por dia, e
   o cron-job.org já é o agendador do app.
3. **A janela é substituída** (o que sumiu da Pluggy some daqui), em vez de seguir os eventos de
   criação, atualização e exclusão. Para algumas centenas de transações por mês, reler dois meses é
   barato e não perde nada.
4. **Os 12 meses na primeira leitura,** para o início do controle poder voltar no tempo sem
   reconectar.
5. **Fatura fechada = listada pela Pluggy:** ela só publica a fatura no fechamento (no Inter; em
   outros bancos, talvez só no vencimento, e aí a fatura entra num mês já fechado e o replay refaz a
   sobra, como um lançamento atrasado).
6. **A correção de categoria vale para o estabelecimento por padrão,** porque a Pluggy erra sempre do
   mesmo jeito para o mesmo lugar (Amazon como livraria).
7. **Remover a conexão apaga os dados dela:** as faturas somem dos meses e o replay refaz as sobras.

## 12. Pix e boletos da conta corrente (2026-11-28, à noite)

**Decisão do dono:** "faça a sua recomendação", depois da análise da conta corrente do Inter (352
transações de 01/08 a 28/11: 37 Pix enviados, R$ 28.515,28; 25 boletos, R$ 37.406,68, dos quais 21
são o pagamento da fatura; o resto são aplicações, resgates, proventos da B3, salário e Pix
recebidos). A recomendação: **só as saídas por Pix e boleto** entram sozinhas; as entradas (salário,
Pix recebidos) continuam lançadas à mão.

- **Leitura:** a mesma do cartão (§7.3), agora também das contas `BANK` do item, guardando só as
  saídas (`amount < 0`) com `operationType` `PIX` ou `BOLETO`, em `card_transactions` com
  `accountType: "BANK"`. Uma transferência entre contas do mesmo titular (o documento do pagador
  igual ao do recebedor em `paymentData`) é marcada `selfTransfer`.
- **Ficam de fora:** o pagamento da fatura do cartão (um boleto ou Pix com o mesmo valor, ao centavo,
  de um pagamento do cartão até 2 dias antes ou depois: cada pagamento do cartão casa com uma saída
  só), transferência entre contas do titular (`selfTransfer` ou categoria `04…`), investimentos
  (categoria `03…`) e a categoria `05100000`.
- **No fluxo de caixa:** cada saída conta no dia dela (dia de São Paulo), como um lançamento de saída
  na categoria do mapa (§6.2, com as mesmas regras do dono), no saldo, no consumo, nas fixas e no
  ritmo diário. Os Pix sem categoria útil ("Transfer - PIX") caem em Outros gastos até o dono
  corrigir: a regra por estabelecimento usa a descrição, então vale para o mesmo recebedor.
- **Tela:** uma linha "Pix e boletos da conta" na lista do mês, abrindo a folha com as saídas e a
  troca de categoria, como a da fatura.

> Em 2026-11-29 (o dono viu a fatura fechada e o pagamento dela em dobro): o boleto de R$ 8.663,00
> ("Pagamento efetuado - Pagamento Fatura - …") saiu da conta antes de o cartão registrar o
> pagamento, então não casou e contou na fatura e em "Pix e boletos". Agora também sai como
> pagamento da fatura a saída com a descrição de pagamento de fatura e o boleto do valor exato de
> uma fatura, de 10 dias antes do fechamento a 10 dias depois do vencimento, e qualquer boleto pago
> ao Bradescard (o cartão da Amazon, "Pagamento de Título - BANCO BRADESCARD S A"), porque ele só
> emite cartão e o dono pode pagar um valor diferente do total.

## 13. Repasse (2026-11-28, pedido do dono)

O dono recarrega o bilhete único de outra pessoa no cartão, ela devolve o dinheiro e ele adianta o
mesmo valor na fatura, no mesmo dia ou no seguinte. Nos dados: 10 vezes de dez/2025 a nov/2026,
de R$ 190 a R$ 300 (R$ 2.281 no total); as recargas pequenas (R$ 10 a R$ 30) não têm adiantamento e
são dele. O dinheiro saiu e voltou: não é gasto. Escolha do dono: marcar a compra como repasse, com
regra automática.

- **Regras** (`domain/pass-through.ts`, nas mesmas `cash_flow_card_rules`): `repasse` numa compra
  (`TX`) marca aquela compra; `repasse-adiantado` num estabelecimento (`MERCHANT`) marca a compra
  dele que casa com um pagamento da fatura (`PAYMENT` do cartão) de mesmo valor, no mesmo cartão,
  até 1 dia antes ou depois, cada pagamento uma vez só. A regra da compra decide antes: outra
  categoria nela desmarca. Essas duas chaves não são categorias: `cardCategoryOf` as ignora, e a
  compra mantém a categoria do mapa para exibir.
- **Efeito:** a compra sai das linhas da fatura, do gasto da fatura (`spending` − repasses, com
  `CardBillView.passThrough`), das compras do mês (o ritmo), dos gastos um a um e dos vilões. O
  "pago antes" não muda: o adiantamento saiu da conta mesmo. O boleto do adiantamento na conta já
  era ignorado como pagamento da fatura (§12).
- **Tela:** na folha da compra (fatura), "Paguei por outra pessoa e ela me devolveu" e, com o
  estabelecimento, "Fazer o mesmo nas próximas de X" (grava as duas regras). Na fatura, a linha
  aparece riscada com "repasse, fora dos gastos" e o total em "Repasses".

## 14. Agrupar as compras por loja (2026-11-28, pedido do dono)

"Uber, uma linha com o total de gasto no mês; expandindo, mostra cada gasto." Análise só de leitura
dos 12 meses (1.798 compras, 12 faturas): a fatura de novembro tinha 154 linhas e o Uber aparecia
com 3 "estabelecimentos". Agrupado, 154 → 71 linhas; na média, 149 → 82 por fatura.

### 14.1 A chave (`domain/merchant-groups.ts`)

- **O nome da loja** (`merchantBase`) sai da descrição, na hora (o `merchantKey` guardado ficou
  com a regra antiga nos meses que a Pluggy não devolve mais): as maquininhas mandam 22 letras de
  nome e depois a cidade e o país, então vale o corte pelas 22 letras; depois saem o intermediário
  de pagamento (MP, EC, DL, EBN, JIM.COM…: a loja é o que vem depois), o CNPJ na frente e o número
  da loja ("LJ144", "FL 66", "2807").
- **A lista de marcas** (`brandOf`): Uber, 99, 99Food, iFood, Keeta, Mercado Livre, Shein, Shopee,
  TikTok Shop, AliExpress, Lotérica, Swift, Drogasil, Posto Metropolitano, Amazon, YouTube Premium,
  Assaí, Renner, Carrefour, Vivo, Bilhete Único, Recarga de celular. Resolve 45% das compras.
- **As decisões do dono** (`cash_flow_merchant_groups`, `groupBook`): juntar uma loja a um grupo,
  separá-la (o próprio nome) ou renomear o grupo inteiro (`name` "=" + o nome antigo). Vencem a
  lista de marcas.
- Só o cartão: a conta corrente já agrupa pelo recebedor.

### 14.2 A tela

- **Folha da fatura:** "Por loja" (padrão) ou "Por data". Uma linha por loja com a quantidade, a
  categoria (ou "várias categorias") e o total, do maior para o menor; tocar abre as compras. Uma
  loja com uma compra só fica como linha normal. O repasse aparece no grupo, sem somar.
- **Folha da compra:** a seção "Grupo": em que grupo a loja fica (os grupos da fatura, ou "só esta
  loja") e o nome do grupo para renomear.
- **Detalhe da categoria e vilões:** os mesmos grupos (o Uber passa a ser um vilão só).
- **O alerta** (`MerchantReview`, no topo da página): as divergências do Gemini ("podem estar no
  grupo errado": Separar ou Está certo) e as sugestões ("Juntar X em Y?": Juntar ou Não). As
  sugestões vêm do Gemini e dos nomes parecidos (`sameMerchant`: o mesmo nome sem espaços ou cortado
  no fim, ou as mesmas palavras em outra ordem; uma comparação mais solta errava metade).

### 14.3 O Gemini (escolha do dono: plano gratuito, só os nomes)

- **Quando:** depois de cada leitura dos cartões no cron (`/api/cron/cards`, `after()`), e só
  quando sobra nome que o agrupamento automático não resolveu ou grupo formado ainda não conferido.
- **O que vai:** só os nomes limpos das lojas do cartão (nenhum valor, data, cidade, cartão ou
  Pix), sem nome com 3 dígitos seguidos (CPF, CNPJ, telefone); até 40 nomes para agrupar
  (`groupingCandidates`: sem marca, sem decisão, nunca perguntados) e até 60 para conferir
  (`groupMemberships`: os que a lista de marcas pôs num grupo, fora o que o dono decidiu e o já
  conferido). Com eles, os grupos que já existem e as últimas 40 decisões do dono como exemplos:
  é assim que ele "aprende" (o modelo não guarda nada entre chamadas).
- **A resposta** (`groupingSchema`, `parseGrouping`): o grupo de cada nome (ou null) e as
  divergências dos grupos conferidos, com o motivo. Só os nomes perguntados, cada um uma vez; um
  grupo vazio, longo, sem letra ou igual ao próprio nome vira null. Grava PENDING (sugestão),
  ALONE (visto, sozinho), CHECKED (conferido) ou FLAGGED (divergente, com o motivo), sem passar por
  cima de decisão do dono. Nada é aplicado sem o dono: a sugestão espera, a divergência só avisa.
- **Teste real (2026-11-28, sem gravar):** 427 lojas, 40 para agrupar e 60 para conferir, resposta
  em 4,7 s no Flash-Lite; 5 sugestões (uma errada: RD Saúde em "Drogaria São Paulo", que é outra
  rede, e por isso o dono valida) e nenhuma divergência.
- Esta seção muda a regra "nenhum dado de cartão vai ao Gemini": vão os nomes das lojas, por
  decisão do dono.

## 15. Entradas da conta corrente (2026-11-29, pedido do dono)

"Precisamos adicionar os reembolsos recebidos pelo plano de saúde." A análise das entradas na
Pluggy (12 meses, 732, só leitura) achou 26 TED da Amil ("Transferência recebida - Amil
Assistencia Medica Intern…"), R$ 9.741,06, e R$ 1.238,24 em 12/11/2026 que o Koinos não via.
Também: o salário ("Salário recebido - Portabilidade", 27×), Pix de pessoas, a restituição do IR,
resgates de pontos, e os créditos da B3, resgates de CDB e Pix entre contas do titular.

**Escolhas do dono:**

1. Os reembolsos entram como **entrada do mês**, junto com os proventos e o salário (quando houver),
   **sem abater categoria nenhuma**. Por isso o "Reembolso do convênio" do catálogo deixou de abater
   Farmácia e consultas (a decisão de 2026-11-27, §5.1 da spec do fluxo de caixa, mudou): nenhuma
   categoria padrão abate gasto hoje. O mecanismo `offsets` ficou no código, sem uso.
2. O salário **não** é importado: continua lançado à mão.

**Regras** (`cash-flow/domain/bank-inflows.ts`):

- A leitura guarda os Pix e TED recebidos da conta (`isBankInflow`, `isBankMovement` no sync).
- `bankInflows`: as entradas que o fluxo de caixa mostra, fora `selfTransfer` e as categorias da
  Pluggy `03…` (investimentos) e `04…` (transferência entre contas do titular). Os créditos da B3
  são `OUTROS` e nunca entram (os proventos já vêm do extrato da B3).
- `inflowCategoryOf`: a regra da entrada (`TX`), a do pagador (`MERCHANT`, o `bankMerchantKey`),
  e sem regra o plano de saúde (Amil, SulAmérica, Bradesco Saúde, Unimed…) vira "Reembolso do
  convênio"; o resto fica ignorado (`INFLOW_IGNORED`, "ignorar"). As regras ficam nas mesmas
  `cash_flow_card_rules`.
- No replay, cada entrada com categoria é uma entrada daquele dia (`ReplayInput.bankInflows`).
- O adiantamento da fatura feito com o reembolso (padrão do dono: no mesmo dia e valor) já é
  ignorado como pagamento da fatura (§12): nada conta duas vezes.

**Tela:** a linha "Entradas da conta" em Lançamentos (as que contam, com o total, e as ignoradas),
que abre a folha com as duas listas; tocar numa entrada escolhe a categoria de entrada ou "ignorar",
só dela ou das próximas do mesmo pagador (`setInflowCategoryAction`).

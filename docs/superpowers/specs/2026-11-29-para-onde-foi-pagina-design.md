# Para onde foi: página própria

Data: 2026-11-29. Estado: aprovada pelo dono (§7) e implementada; substituída no mesmo dia pela página Gastos (`2026-11-29-pagina-gastos-design.md`). Origem: pedido do dono ("o Para onde foi
talvez seja melhor ser uma página nova, dentro do fluxo de caixa, onde dê para expandir cada
categoria"). Muda a §4.4 de `2026-11-28-fluxo-de-caixa-redesign-design.md`.

## 1. Avaliação

Hoje o "Para onde foi" é um card na página do fluxo de caixa com os 5 maiores gastos. Cada
categoria abre um diálogo com os gastos dela, e "Ver o mês inteiro" abre outro diálogo com as duas
colunas (entradas e saídas). Isso esbarra em três limites:

1. **Um de cada vez:** o diálogo mostra uma categoria só. Comparar Mercado com Restaurantes é
   abrir, fechar e abrir de novo.
2. **Pouco espaço:** Compras tem 50 gastos e Farmácia tem dezenas, numa folha de 512 px que rola
   por dentro. Os grupos por loja (Uber, Shein…) ficam dentro de um diálogo, dentro de outro
   diálogo.
3. **Sem endereço:** um diálogo não sobrevive ao recarregar nem vira link. "Mercado em outubro"
   não tem URL.

Uma subpágina resolve os três: várias categorias abertas ao mesmo tempo, a largura da tela, e o
estado na URL. Ela segue o padrão que o app já usa em Proventos › Reinvestimento e em Posições
encerradas › IR estimado.

**Recomendação:** criar a página e manter na página principal um card enxuto, com o ralo e os 5
maiores gastos, como porta de entrada. A página principal continua respondendo "como foi o mês" em
3 segundos, e a nova página responde "onde exatamente".

## 2. A página

**Rota:** `/fluxo-de-caixa/para-onde-foi?mes=AAAA-MM&abrir=mercado,compras`.

- O `matcher` do `proxy.ts` já cobre a rota (`/fluxo-de-caixa/:path*`).
- Fora do menu (§7): chega-se pelos links da página principal. No desktop, o cabeçalho tem o
  botão de volta "Fluxo de caixa"; no iPhone, a barra mostra o voltar (`parentOf`, pelo prefixo).

**Cabeçalho:** título "Para onde foi" e a descrição "Cada real do mês, por categoria e por loja."
Abaixo, o `MonthPicker` com os mesmos meses da página principal. Um `?mes=` fora do controle cai no
mês atual, como lá.

**Resumo (uma faixa, sem card):** Entradas, Gastos, Patrimônio (investido + guardado) e o que ficou
na conta, com a mesma barra de destino do topo (`DestinationBar`). Repetir esse resumo aqui é de
propósito: a página precisa fazer sentido aberta direto pelo link.

**O ralo:** o aviso de `topLeak`, quando houver, no topo da lista de gastos.

**Três seções**, nesta ordem:

1. **Gastos**: os grupos Essencial e Estilo de vida, cada um com o subtotal e a parte no total de
   gastos. Dentro de cada grupo, as categorias do maior valor para o menor.
2. **Patrimônio**: Investimento e Reserva (o que foi guardado). Sob o Reinvestimento fica a
   conferência com a carteira (§5.7 da spec do fluxo de caixa), que hoje vive no diálogo.
3. **Entradas**: os grupos Trabalho, Renda passiva (com os proventos da B3), Reembolsos e
   Eventuais, com as entradas da conta que contam (§15 da spec dos cartões) e os lançamentos à mão.

**Linha da categoria (fechada):** o azulejo, o nome, a parte no total da seção, a seta contra o mês
anterior (no gasto, subir é vermelho; na entrada, verde), o valor e o chevron. Uma barra fina
embaixo mostra o tamanho relativo à maior categoria da seção.

**Linha da categoria (aberta):**

- os últimos 6 meses em barras de CSS, como no diálogo de hoje;
- os lançamentos dela, com "Por loja" (padrão nos gastos, `MerchantGroupedList`, com os grupos que
  abrem também) e "Por data";
- nas entradas, os proventos da B3 viram uma linha só, que leva a `/proventos?mes=`;
- tocar numa compra do cartão abre a folha da compra (categoria, repasse e grupo), como na fatura;
  tocar num lançamento à mão abre o formulário dele.

**Abrir e fechar:**

- Várias categorias podem ficar abertas ao mesmo tempo.
- O estado fica na URL, em `?abrir=` com as chaves separadas por vírgula, pelo `nuqs` com
  `history: "replace"`, como os outros filtros do app.
- "Abrir tudo" e "Fechar tudo" ficam no cabeçalho de cada seção.
- O botão da linha tem `aria-expanded` e `aria-controls` e funciona pelo teclado.
- O conteúdo aberto só é montado quando abre: a página começa leve, mesmo com 200 gastos no mês.

**Celular:** uma coluna, com as linhas em 44 px de toque. O valor e a seta ficam numa segunda linha
abaixo de 480 px de contêiner (`@container`), para o nome não ser cortado.

## 3. A página principal

- O card "Para onde foi" fica como está: o ralo, os 5 maiores gastos e Patrimônio.
- Cada linha vira um link para `/fluxo-de-caixa/para-onde-foi?mes=<mês>&abrir=<chave>`, que já
  chega com a categoria aberta e rolada até ela (`id` na linha e `scrollIntoView` ao montar).
- "Ver o mês inteiro" vira o link para a página, sem `abrir`.
- Saem o `CategoryDialog` e o `AllDialog` de `breakdown-card.tsx`. As duas colunas antigas não
  voltam: a página cobre as duas.
- "Maiores vilões do mês" fica na página principal. Ele responde "o que mais pesou", que é leitura
  de 3 segundos.

## 4. Dados

- **Leitura:** a página usa o mesmo `getCashFlowView(mes)`, que já é envolvido em React `cache`.
  Nada de leitura nova no banco. O componente de servidor manda para o navegador só os campos que a
  página usa.
- **Entradas uma a uma** (novo, puro): `monthIncomeItems({ entries, bankIn, b3 })` em
  `domain/spend-items.ts`. Ele devolve as entradas à mão, as entradas da conta que contam e uma
  linha dos proventos da B3, no mesmo formato de `SpendItem`, para a lista de cada categoria fechar
  com o total dela. Vai em `view.incomeItems`.
- **Variação nas entradas:** `categoryDeltas` passa a aceitar a direção (`IN` ou `OUT`). Hoje ele
  só lê as saídas.
- **Seções e grupos:** `breakdownSide` (que já existe) dá os grupos e as partes. A página junta a
  isso as variações e os itens. Nada muda nas contas.

## 5. Fora do escopo

- Filtros por fonte (cartão, conta, à mão) e busca por texto: ficam para depois, se a página
  pedir.
- Mudar a categoria de vários gastos de uma vez.
- Gráfico de pizza ou de rosca: as barras e os valores já dizem o mesmo, sem carregar o Recharts.

## 6. Testes e verificação

- `spend-items.test.ts`: `monthIncomeItems`. A lista de cada categoria de entrada fecha com o total
  dela no `CashMonth`, com a linha dos proventos e as entradas da conta ignoradas de fora.
- `insights.test.ts`: `categoryDeltas` nas entradas.
- Checks: `format:check`, `lint`, `typecheck`, `test` e `build`. Depois, a tela no Claude in Chrome,
  no desktop e no celular, com um link `?abrir=` vindo da página principal.

## 7. Decisões do dono (2026-11-29)

1. **Menu:** a página não entra no menu; chega-se a ela só pelos links da página principal. O
   voltar do iPhone funciona pelo prefixo da rota (`parentOf`). Por isso a §2 não usa `children`.
2. **Como abre:** tudo fechado.
3. **Entradas:** a seção Entradas fica na página.

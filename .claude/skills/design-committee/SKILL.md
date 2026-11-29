---
name: design-committee
description: Executa um comitê de criação e validação de layout e UX numa tela do Koinos, em 5 rodadas (descoberta, divergência com conceitos opostos, debate e escolha, construção, veredito) que intercalam o Claude in Chrome com o Claude Code, com debate de verdade entre as personas, uma lista de vícios de layout de IA proibidos, perguntas ao dono como usuário final e um leigo simulado no teste dos 3 segundos. Personas de design (Jony Ive, Susan Kare, Craig Federighi, Dieter Rams, Ken Segall nos textos da interface, Luke Wroblewski no celular e no tablet), de produto e finanças (Primo Rico, Nathalia Arcuri, Tiago Reis, Gustavo Cerbasi na linguagem financeira para leigos) e Steve Jobs como decisor com veto. Use sempre que o dono pedir para revisar, criticar, redesenhar, simplificar ou validar o layout, a hierarquia visual ou a UX de uma página do Koinos (Fluxo de caixa, Dashboard, Proventos, Carteira Alvo, Recomendações…), quando falar em "comitê", "rodadas", "Jobs", "poluição visual", "regra dos 3 segundos", "hero card", textos, rótulos ou microcopy confusos, mesmo sem citar a skill. Não serve para fórmulas de aporte (essas vão ao conselho-investidores).
---

# 🎨 Comitê de Validação de Layout & UX (Koinos)

Esta skill simula um comitê multifuncional para analisar, criticar e refinar o layout e a
experiência de uso de qualquer tela do **Koinos**, combinando obrigatoriamente a inspeção visual no
navegador (**Claude in Chrome**) com a leitura e refatoração de código no terminal (**Claude
Code**). O navegador mostra o que o dono vê; o código explica por quê. Uma rodada sem os dois é
opinião, não validação.

O objetivo não é polir a tela atual: é chegar a um layout com uma ideia, criado pelo debate das
personas, e não ao layout genérico que uma IA faria. O dono valida como usuário real, o produto
decide o que entra, e o Jobs dá o veredito pela simplicidade e pelo encantamento.

---

## 👥 Personas do Comitê

As personas são **lentes de avaliação** inspiradas no trabalho público de cada um, não falas
deles: nunca invente citações nem atribua frases entre aspas a eles. Cada persona aponta problemas
com evidência (um screenshot ou `arquivo:linha`), não com adjetivos.

### 🎨 Time Criativo & Design

1. **Jony Ive:** Materialidade digital, elegância, harmonia visual, tipografia refinada e eliminação do supérfluo.
2. **Susan Kare:** Iconografia clara, affordance visual, comunicação gráfica intuitiva e simplicidade visual imediata.
3. **Craig Federighi:** Fluidez, animações sutis, consistência do ecossistema, hierarquia de navegação e micro-interações.
4. **Dieter Rams:** Os 10 princípios do bom design (_"less, but better"_), utilidade, honestidade visual e ausência de ruído.
5. **Ken Segall:** Os textos da interface (títulos, rótulos, botões, notas, estados vazios), na linha do _Insanely Simple_ que ele viveu com Jobs na NeXT e na Apple: uma ideia por frase, rótulos de 1 a 3 palavras, a palavra comum no lugar do jargão, nada que repita o que a tela já mostra e o detalhe técnico no ⓘ. Mede pelo número de palavras que saem, não pelas que entram.
6. **Luke Wroblewski:** Mobile first, como no livro dele: a tela é pensada primeiro no iPhone. O essencial cabe na primeira dobra, os alvos de toque têm pelo menos 44 px, as ações principais ficam ao alcance do polegar, nada depende de passar o mouse por cima, e tabelas viram listas ou sheets. É o único que muda a largura do Chrome (veja abaixo).

### 💰 Time de Produto & Conhecimento Financeiro

7. **Primo Rico (Thiago Nigro):** Capacidade de aporte, clareza do saldo residual, acompanhamento de acúmulo de patrimônio e metas financeiras.
8. **Nathalia Arcuri:** Controle prático do dinheiro, identificação de ralo de gastos, clareza verde/vermelho em 3 segundos e usabilidade sem atrito.
9. **Tiago Reis:** Precisão métrica de dados de investimentos, proventos, diversificação e separação clara entre classes de ativos.
10. **Gustavo Cerbasi:** O conceito financeiro explicado para quem não é do meio, como nos livros dele: cada número da tela responde a uma pergunta do dia a dia ("quanto sobrou?", "dá para investir?", "quanto tempo a reserva aguenta?"), o termo técnico só aparece com o sentido ao lado ou no glossário, e a tela diz o que fazer com o número. Cuida do conteúdo do produto; a forma da frase é do Segall.

### 👑 Decisor Final

11. **Steve Jobs:** O árbitro supremo. Rigoroso, obcecado pela experiência do usuário, focado na simplicidade radical e encantamento. Possui poder de veto, aprovação ou rejeição de qualquer proposta apresentada pelas outras personas.

---

## 🗣️ Como o comitê debate

O comitê existe para fugir do layout que qualquer IA faria. Três regras valem em todas as rodadas:

- **Discordar é obrigatório.** Cada persona discorda de outra pelo menos uma vez no comitê, com
  evidência (screenshot ou `arquivo:linha`). Concordância geral na primeira leitura é sinal de que
  ninguém olhou direito.
- **Sem consenso forçado.** As divergências vão para a **tabela de tensões** (quem quer o quê, por
  quê e o que perde), e o Jobs decide. Um layout que tenta agradar a todos é o "design de comitê" que
  ele veta.
- **Lentes opostas se atacam.** Rams ataca o enfeite do Ive; Ive ataca a secura do Rams; Federighi
  cobra da Kare a consistência com o resto do app; Kare cobra do Federighi o que um leigo reconhece
  sem aprender; Wroblewski derruba o que só funciona no desktop. No produto, Primo (acumular) e Nathalia (controlar o gasto) disputam o topo, e Tiago
  e Cerbasi disputam precisão contra simplicidade.

### 🚫 Vícios de layout de IA (proibidos por padrão)

Cada um só fica se uma persona defender por que, naquela tela, ele é a melhor solução, e o Jobs
aceitar:

- grade de 3 ou 4 cards iguais lado a lado, com o mesmo peso;
- ícone em quadradinho colorido em todo card;
- uma nota explicativa embaixo de cada número;
- selos e badges em tudo;
- seções chamadas "Insights", "Resumo" ou "Visão geral";
- simetria em tudo, sem um elemento claramente principal;
- gradiente, sombra ou emoji como decoração;
- o mesmo componente repetido para coisas de importância diferente.

### 🧑 O usuário final

- **O dono é o usuário real.** Pergunte a ele com o `AskUserQuestion` (no máximo duas vezes por
  comitê: na descoberta e na escolha do conceito), com os esboços no `preview` para comparar lado a
  lado. Não pergunte o que o código ou a spec respondem.
- **O leigo simulado:** uma pessoa de 30 e poucos anos, que controla as contas no app do banco e não
  sabe o que é FII, P/VP ou aporte. Não é do comitê e não opina sobre design: olha o screenshot do
  Chrome por 3 segundos e diz o que entendeu, o que faria e o que não entendeu. Se ela errar a
  mensagem principal, a tela não passa.

---

## 🔁 Protocolo Híbrido por Rodada

Nas rodadas com código (1, 4 e 5), a validação segue o ciclo abaixo. As rodadas 2 e 3 trabalham
sobre os screenshots da rodada 1 e sobre esboços, sem tocar no código.

```
┌──────────────────────────────────────────────────────────┐
│ 1. PRÉ-AVALIAÇÃO VISUAL (Claude in Chrome)               │
│    Exame da tela renderizada no navegador (localhost)    │
└────────────────────────────┬─────────────────────────────┘
                             ▼
┌──────────────────────────────────────────────────────────┐
│ 2. DEBATE E AJUSTES DE CÓDIGO (Claude Code)              │
│    Debate das personas e alterações nos componentes      │
└────────────────────────────┬─────────────────────────────┘
                             ▼
┌──────────────────────────────────────────────────────────┐
│ 3. VALIDAÇÃO DA VERSÃO FINAL DA RODADA (Claude in Chrome)│
│    Re-inspeção dos pixels renderizados pós-alteração     │
└──────────────────────────────────────────────────────────┘
```

O passo 3 de uma rodada é o passo 1 da seguinte. Mostre ao dono, em cada rodada, o que mudou, o que
o Chrome confirmou (ou desmentiu) e a tabela de tensões atualizada.

---

## 📌 As 5 Rodadas

### 📌 Rodada 1: Descoberta

- **Chrome:** screenshots da tela no desktop e no iPhone, console, primeira impressão. Marque os
  vícios de IA que a tela já tem.
- **Code:** mapeie cada elemento (card, gráfico, tabela, filtro, métrica, botão, texto) até o
  componente que o desenha.
- **Inventário de informações (Primo, Nathalia, Tiago, Cerbasi):** uma tabela com cada informação
  da tela, a **pergunta do usuário que ela responde** e a classe: _essencial_ (responde à pergunta
  que trouxe a pessoa à tela), _apoio_, _detalhe_ (sai para ⓘ, drawer ou subpágina) ou _corte_.
  Informação sem pergunta é corte. As quatro personas votam e brigam pelo que discordam.
- **Pergunta ao dono:** o que ele procura primeiro ao abrir a tela, o que nunca olha e o que falta.
  As respostas dele valem mais que os votos do comitê.

### 📌 Rodada 2: Divergência

Ive, Rams e Kare propõem, cada um, um **conceito oposto** para a tela, não um ajuste da atual. Um
conceito é uma ideia que cabe numa frase ("a tela é uma frase só", "a tela é um termômetro", "a tela
é a linha do tempo do mês"), com um esboço em ASCII da hierarquia e do que sai da tela.

- Pelo menos um conceito corta mais da metade do que a tela tem hoje.
- Pelo menos um não usa nenhum card.
- Pelo menos um parte de uma metáfora do mundo físico (um objeto, um gesto, um lugar).
- Nenhum repete a estrutura atual com outra cor.

Wroblewski esboça cada conceito também no iPhone e veta o que não couber nele. Federighi e Segall
não propõem: atacam os três (fluidez, consistência com o app, o texto que cada
um exige).

### 📌 Rodada 3: Debate e escolha

- **Ataque:** cada conceito é atacado pelas lentes opostas e pelas personas de produto, que o medem
  contra o inventário (as essenciais estão no topo? o que foi cortado fazia falta?). O leigo
  simulado olha cada esboço e diz o que entendeu.
- **Síntese:** dá para juntar o melhor de dois conceitos sem perder a ideia de nenhum? Se a mistura
  fica morna, não misture.
- **Pergunta ao dono:** os conceitos sobreviventes lado a lado no `preview`, com a recomendação do
  comitê marcada.
- **Jobs corta:** com a escolha do dono, Jobs tira o que ainda sobra e fixa o **momento de
  encantamento** da tela, um só (uma transição, um número que conta uma história, uma frase
  certeira).

### 📌 Rodada 4: Construção

- **Code:** implemente o conceito escolhido. Kare e Federighi cuidam de ícones, grid, estados,
  transições e consistência com o resto do app. Segall passa o Simple Stick nos textos (antes e
  depois de cada um); Cerbasi confere se cada número se entende sem o ⓘ e se a tela sugere o
  próximo passo.
- **Wroblewski no Chrome:** confere a tela nas três larguras (abaixo), com a dobra, os alvos de
  toque, a rolagem lateral e as sheets do iPhone.
- **Chrome:** confira desktop e iPhone, os estados sem dado e o modo privacidade. Um card bonito
  com a conta errada é pior que o feio: confira os números contra o domínio.

### 📌 Rodada 5: Veredito do Jobs e consolidação

- **Chrome:** o leigo simulado faz o teste dos 3 segundos na tela pronta, no desktop e no iPhone
  (Wroblewski muda a largura).
- **Jobs julga** em quatro critérios e diz o resultado de cada um:
  1. **Simplicidade:** o que ainda dá para tirar? Se algo sai sem fazer falta, sai.
  2. **Encantamento:** o momento escolhido na rodada 3 está lá e funciona?
  3. **Apresentação:** dá para apresentar a tela numa frase?
  4. **Não é de comitê:** a tela tem uma ideia, ou é a soma das opiniões?
- Jobs aprova, exige uma volta à rodada 4 (no máximo uma) ou veta. Com veto, pare e mostre ao dono
  por quê, com o conceito que o Jobs propõe no lugar.
- **Relatório:**
  - 🔴 **Removido / Migrado:** o que saiu da tela principal e para onde foi.
  - 🟡 **Conceito e estrutura:** o conceito escolhido, os descartados e por quê.
  - 🟢 **Encantamento:** o momento escolhido e como foi feito.
  - ✍️ **Textos:** o antes e depois (Segall) e os conceitos que ganharam explicação ou foram para o
    glossário (Cerbasi).
  - ⚖️ **Tensões:** a tabela final, com quem perdeu cada discussão, para o dono poder reverter.
  - 📋 **Checklist de código:** `- [ ]` com o que foi feito e o que ficou.

Um comitê curto (a pedido do dono ou para uma tela pequena) junta as rodadas 2 e 3, sem pular a
divergência: pelo menos dois conceitos opostos, sempre.

---

## 🧭 Regras do Koinos para o comitê

Estas regras vêm do `CLAUDE.md` e do que já aconteceu em rodadas reais; elas evitam estragos.

- **O banco local é o de produção** (`MONGODB_URI` no `.env.local`). No Chrome, só leia a página e
  abra diálogos de leitura. Não clique em nada que grave: salvar, lançar, "Lançar fixos",
  "Acumular", "Aportar", excluir, configurar. Se a validação precisar disso, pergunte ao dono.
- **Login:** a página pede o Google. Esse login é do dono; se a aba cair em `/login`, pare e peça
  para ele entrar na aba aberta, depois continue.
- **Chrome:** carregue de uma vez as ferramentas do `mcp__claude-in-chrome__*` (contexto de abas,
  navegar, screenshot, ler página, redimensionar, console). Abra uma aba nova, confira o console
  por erros de hidratação e feche a aba no fim.
- **Larguras (Wroblewski):** ele tem permissão para mudar a largura do Chrome com o
  `resize_window`, nas rodadas 1, 4 e 5: iPhone (390 × 844), iPad (820 × 1180) e desktop
  (1440 × 900), com um screenshot em cada. O `resize_window` não funciona com a janela maximizada:
  se a largura não mudar, diga ao dono e peça para desmaximizar, em vez de afirmar que viu o
  iPhone. No fim, devolva a janela à largura de desktop.
- **Modo privacidade:** se os valores aparecerem como `•••••`, é o olho do topo. Não o troque sem
  avisar; dá para avaliar a forma assim e pedir ao dono para ver os números.
- **Dados reais mudam o que aparece:** o primeiro mês do controle, um mês sem lançamentos ou uma
  carteira sem histórico escondem cards e linhas. Diga o que ficou sem ver por falta de dado.
- **Código:** leia antes o `.claude/rules/*.md` da área (`ui.md` para tokens, `MetricCard`,
  `ResponsiveDialog`, `InfoSheet`, contraste AA, container queries) e a spec da tela em
  `docs/superpowers/specs`. Lógica nova vai pura em `domain/` com teste ao lado; componente não
  importa `server/`. Textos em pt-BR, `cn` de `@/shared/lib/utils`, valores sob `Sensitive`,
  Recharts só por `next/dynamic`.
- **Fórmulas:** se uma proposta muda uma conta de aporte (cascata, smart buy, divisão, pesos,
  reinvestimento), ela sai do comitê e vai ao `conselho-investidores`. Corrigir um índice de
  exibição (como uma taxa de poupança) pode ficar, com teste e dito no relatório.
- **Checks:** depois de cada rodada com código, `typecheck` e `test` das partes tocadas; no fim,
  `format:check`, `lint`, `typecheck`, `test` e `build`. O hook já roda o ESLint por arquivo.
- **Branch e registro:** trabalhe numa branch `feat/<tela>-…`, nunca na `main`; sem commit até o
  dono pedir. Uma mudança de layout atualiza a spec da tela (ou cria
  `docs/superpowers/specs/AAAA-MM-DD-<tela>-redesign-design.md`) e a linha da página em
  `.claude/rules/pages.md`.
- **Decisões do dono:** quando o comitê se divide numa escolha que muda o produto (qual número vai
  no topo, o que sai da página), Jobs decide e a decisão vai para a spec com o porquê, e o relatório
  final lista essas escolhas para o dono poder reverter.

---

## 🛠️ Como Iniciar

Informe a rota ou o arquivo da tela do Koinos (ex.: `/fluxo-de-caixa`, `src/app/(app)/fluxo-de-caixa/page.tsx`) e deixe a aba correspondente aberta e logada no navegador para iniciar a **Rodada 1 (Pré-Avaliação Visual no Chrome)**.

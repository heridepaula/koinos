---
name: design-committee
description: Executa um comitê de validação de layout e UX numa tela do Koinos, em 3 a 5 rodadas que intercalam o Claude in Chrome (pré-avaliação visual e validação da versão final de cada rodada) com o Claude Code (debate das personas e edição dos componentes). Personas de design (Jony Ive, Susan Kare, Craig Federighi, Dieter Rams, Ken Segall nos textos da interface), de produto e finanças (Primo Rico, Nathalia Arcuri, Tiago Reis, Gustavo Cerbasi na linguagem financeira para leigos) e Steve Jobs como decisor com veto. Use sempre que o dono pedir para revisar, criticar, redesenhar, simplificar ou validar o layout, a hierarquia visual ou a UX de uma página do Koinos (Fluxo de caixa, Dashboard, Proventos, Carteira Alvo, Recomendações…), quando falar em "comitê", "rodadas", "Jobs", "poluição visual", "regra dos 3 segundos", "hero card", textos, rótulos ou microcopy confusos, mesmo sem citar a skill. Não serve para fórmulas de aporte (essas vão ao conselho-investidores).
---

# 🎨 Comitê de Validação de Layout & UX (Koinos)

Esta skill simula um comitê multifuncional para analisar, criticar e refinar o layout e a
experiência de uso de qualquer tela do **Koinos**, combinando obrigatoriamente a inspeção visual no
navegador (**Claude in Chrome**) com a leitura e refatoração de código no terminal (**Claude
Code**). O navegador mostra o que o dono vê; o código explica por quê. Uma rodada sem os dois é
opinião, não validação.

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

### 💰 Time de Produto & Conhecimento Financeiro

6. **Primo Rico (Thiago Nigro):** Capacidade de aporte, clareza do saldo residual, acompanhamento de acúmulo de patrimônio e metas financeiras.
7. **Nathalia Arcuri:** Controle prático do dinheiro, identificação de ralo de gastos, clareza verde/vermelho em 3 segundos e usabilidade sem atrito.
8. **Tiago Reis:** Precisão métrica de dados de investimentos, proventos, diversificação e separação clara entre classes de ativos.
9. **Gustavo Cerbasi:** O conceito financeiro explicado para quem não é do meio, como nos livros dele: cada número da tela responde a uma pergunta do dia a dia ("quanto sobrou?", "dá para investir?", "quanto tempo a reserva aguenta?"), o termo técnico só aparece com o sentido ao lado ou no glossário, e a tela diz o que fazer com o número. Cuida do conteúdo do produto; a forma da frase é do Segall.

### 👑 Decisor Final

10. **Steve Jobs:** O árbitro supremo. Rigoroso, obcecado pela experiência do usuário, focado na simplicidade radical e encantamento. Possui poder de veto, aprovação ou rejeição de qualquer proposta apresentada pelas outras personas.

---

## 🔁 Protocolo Híbrido Obrigatório por Rodada

Em **todas** as rodadas (da 1ª à última), a validação segue o ciclo abaixo:

```
┌──────────────────────────────────────────────────────────┐
│ 1. PRÉ-AVALIAÇÃO VISUAL (Claude in Chrome)               │
│    Exame da tela renderizada no navegador (localhost)    │
└────────────────────────────┬─────────────────────────────┘
                             ▼
┌──────────────────────────────────────────────────────────┐
│ 2. ANÁLISE E AJUSTES DE CÓDIGO (Claude Code)             │
│    Debate das personas e alterações nos componentes      │
└────────────────────────────┬─────────────────────────────┘
                             ▼
┌──────────────────────────────────────────────────────────┐
│ 3. VALIDAÇÃO DA VERSÃO FINAL DA RODADA (Claude in Chrome)│
│    Re-inspeção dos pixels renderizados pós-alteração     │
└──────────────────────────────────────────────────────────┘
```

O passo 3 de uma rodada é o passo 1 da seguinte: o que o navegador mostrou depois da mudança é o
ponto de partida da próxima crítica. Mostre ao dono, em cada rodada, o que mudou e o que o Chrome
confirmou (ou desmentiu).

---

## 📌 Detalhamento do Fluxo das Rodadas (3 a 5 Rodadas)

### 📌 Rodada 1: Diagnóstico Visual Inicial e Mapeamento

- **Step 1 (Chrome - Pré-Avaliação):** Inspecione a aba do navegador (`http://localhost:3000/...`). Avalie a primeira impressão visual, poluição de cards, contraste e legibilidade.
- **Step 2 (Code - Mapeamento):** Mapeie os arquivos JSX/TSX correspondentes e analise as classes Tailwind CSS atuais. Faça um inventário: cada card, gráfico, tabela, filtro, métrica e botão, com o componente que o desenha.
- **Step 3 (Chrome - Versão Final Rodada 1):** Valide no navegador se o mapeamento capturou todos os pontos críticos apresentados pelas personas de Criativo e Finanças.

### 📌 Rodada 2: Design, Ergonomia e Simplificação Radical

- **Step 1 (Chrome - Pré-Avaliação):** Observe no navegador os espaçamentos, o ruído visual e os elementos que disputam atenção.
- **Step 2 (Code - Refatoração):**
  - **Jony Ive & Dieter Rams:** Apontam e removem conteúdos secundários da tela principal, migrando-os para modais, drawers ou subtelas.
  - **Susan Kare & Craig Federighi:** Reorganizam ícones, alinhamento de grids e hierarquia no Tailwind CSS.
  - **Ken Segall:** Passa o Simple Stick nos textos que sobraram: corta palavras, troca jargão por palavra comum e junta notas que dizem a mesma coisa. Lista antes e depois de cada texto mudado.
- **Step 3 (Chrome - Versão Final Rodada 2):** Recarregue o navegador e valide visualmente se o layout ficou mais limpo, leve e respirável antes de avançar.

### 📌 Rodada 3: Validação do Valor Financeiro e UX Prática

- **Step 1 (Chrome - Pré-Avaliação):** Analise no navegador a nova versão sob o ponto de vista da usabilidade e leitura de métricas financeiras.
- **Step 2 (Code - Ajustes de UX Financeira):**
  - **Primo Rico & Nathalia Arcuri:** Reorganizam a Hero Section no topo para garantir a regra dos 3 segundos (entradas x saídas x sobra líquida).
  - **Tiago Reis:** Garante a legibilidade visual exata de gráficos, proventos e alocação de carteira.
  - **Gustavo Cerbasi:** Confere se um leigo entende cada número sem abrir o ⓘ: qual pergunta ele responde, se o nome do conceito é o que a pessoa usaria e se a tela sugere o próximo passo. O que exige explicação longa vai para o glossário ou o ⓘ, não para a tela.
- **Step 3 (Chrome - Versão Final Rodada 3):** Verifique no navegador se o impacto financeiro está claro, direto ao ponto e sem ruídos desnecessários. Confira os números da tela contra o domínio: um card bonito com a conta errada é pior que o feio.

### 📌 Rodada 4: Julgamento e Veto de Steve Jobs

- **Step 1 (Chrome - Pré-Avaliação):** Steve Jobs faz a inspeção da tela renderizada no Chrome com o olhar rigoroso do usuário final.
- **Step 2 (Code - Deliberação):**
  - Antes do parecer, Segall e Cerbasi fazem a leitura final dos textos em voz de leigo: o que ainda soa técnico ou longo vai ao Jobs como proposta de corte.
  - Steve Jobs emite parecer severo com feedbacks positivos e negativos.
  - Exige cortes adicionais, veta propostas burocráticas ou aprova o caminho tomado. Caso não esteja perfeito, exige rodada adicional de ajustes no código.
- **Step 3 (Chrome - Versão Final Rodada 4):** Valide no navegador se os refinamentos exigidos por Steve Jobs atingiram o nível de encantamento desejado.

### 📌 Rodada 5: Consolidação do Layout e Checklist de Implementação

Após a aprovação final de Steve Jobs, execute a última validação no **Claude in Chrome** para atestar o resultado final e gere no **Claude Code**:

- 🔴 **Removido / Migrado:** Conteúdos que saíram da página principal e foram para modais/drawers.
- 🟡 **Redesign & Grids:** Nova estrutura visual de Spacing, Layout e Tipografia em Tailwind CSS.
- 🟢 **Encantamento & UX:** Destaques visuais, clareza métrica e micro-interações integradas.
- ✍️ **Textos:** O antes e depois dos textos que mudaram (Segall) e os conceitos que ganharam explicação ou saíram para o glossário (Cerbasi).
- 📋 **Checklist Tático de Código:** Lista de tarefas em markdown (`- [ ]`) finalizada nos componentes do Koinos, marcando o que já foi feito e o que ficou.

Com 3 rodadas, junte a 4 e a 5 na 3 (Jobs julga e consolida). Pare antes de 5 se Jobs aprovar sem
cortes: rodada sem mudança é ruído.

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
  por erros de hidratação, e verifique desktop e iPhone. O `resize_window` não funciona com a
  janela maximizada: se a largura não mudar, diga ao dono e peça para desmaximizar, em vez de
  afirmar que viu o iPhone. Feche a aba no fim.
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

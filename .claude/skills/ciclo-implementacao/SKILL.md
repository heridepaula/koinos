---
name: ciclo-implementacao
description: Executa um design aprovado com o Planner (Opus), o Implementer (Sonnet) e o Reviewer (Opus) em loop até a revisão aprovar. Use quando o dono aprovar um design e pedir para implementar.
---

0. Avalie o tamanho pelo design: cada agente começa do zero e relê o contexto, então o ciclo só
   compensa em mudança média ou grande (vários módulos ou features, ou muito código e teste a
   escrever). Numa mudança pequena (poucas funções, um ou dois componentes, regra já clara no
   design), diga ao dono que vai fazer direto na sessão principal, com testes, e não chame os
   agentes. Na dúvida, pergunte.
1. Chame o agente `Planner` com o caminho do design. Mostre ao dono as decisões que ele tomou sozinho.
2. Chame o `Implementer` com o caminho da spec.
3. Chame o `Reviewer`. Se ele devolver APROVADO, vá ao passo 5.
4. Mande a lista do Reviewer ao mesmo `Implementer` (SendMessage, para ele manter o contexto) e
   volte ao passo 3. Depois de 3 voltas sem aprovar, pare e mostre ao dono o que trava.
5. Rode `npm run build`, mostre o resumo ao dono e pergunte antes do commit.

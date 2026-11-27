# Incorporação sem Resgate (SNFF11 → SNME11)

- **Data:** 2026-11-27, corrigida no mesmo dia: a origem é o SNFF11, não o SNCI11.
- **Status:** implementado
- **Muda:** a origem das conversões da spec `2026-10-18-importacao-b3-design.md`, §5.4, e o valor da conversão: a origem pode sair pelo valor de alienação do fato relevante, com resultado. O resto da §5.4 (quantidade de destino, grupo, confirmação) não muda.

## 1. O problema

O SNFF11 foi incorporado no SNME11. O dono enviou os três extratos, e a posição não mudou.

No extrato de Movimentação de 27/11/2026, as duas únicas "Atualização" são estas:

| Data | Movimentação | Ativo | Quantidade |
| --- | --- | --- | --- |
| 23/11/2026 | Crédito "Atualização" | SNFF11 | 2.000 (igual à posição) |
| 23/11/2026 | Crédito "Atualização" | SNME11 | 16.005,4 |

Não houve Resgate. A regra antiga só aceitava como origem um FII fora do catálogo ou com Resgate em até 30 dias, e a lista de origens veio vazia.

A primeira versão desta spec tomou a "Atualização" do SNFF11 como "saldo confirmado", tirou o SNFF11 da lista e sugeriu o SNCI11 (mesmo gestor). Estava errado: o SNCI11 continua existindo (pagou Rendimento em 25/11), e a "Atualização" do SNFF11 no mesmo dia era justamente o sinal da origem.

## 2. O fato relevante (fonte)

O fato relevante do SNFF11 foi publicado pela BTG Pactual (administradora) e pela Suno (gestora) em 26/11/2026, no fnet da B3 (`exibirDocumento?id=1393295`). Ele traz:

- o fator de proporção: 8,002697583839369 SNME11 por SNFF11 (2.000 × 8,0027 = 16.005,4, o crédito da B3). As cotas foram entregues em 24/11/2026;
- a **Amortização de Caixa**: R$ 3,023658126 por cota, paga em 27/11/2026, líquida do IR que a administradora retém sobre o ganho de cada cotista (pelo custo médio dele, compensando prejuízos em FIIs da mesma administração);
- a **Amortização em Cotas**: R$ 72,024278254 por cota (8,0027 × R$ 9,00, a cotação do SNME11 no fechamento de 18/11/2026);
- o **valor total por cota**, considerado para o IR: R$ 75,04793638;
- o **custo médio de aquisição** do SNME11 recebido: R$ 9,00 por cota.

Ou seja, para a Receita a incorporação é uma alienação. Quem tinha preço médio acima de R$ 75,05 teve prejuízo, que compensa ganhos futuros em FIIs.

## 3. A regra nova

### 3.1 Candidatos

Na data da "Atualização" sem recibo, é candidato à origem todo FII que tem posição em aberto e não tem lançamento depois dessa data. A "Atualização" do próprio candidato no mesmo dia deixou de excluí-lo.

### 3.2 Sugestão

A ordem é implementada por `rankConversionSources` (`transactions/import/b3/conversion.ts`, puro), em três faixas:

1. **"Atualização" do próprio FII no mesmo dia** (`sameDay`). Se ele estiver sozinho na faixa, é a sugestão. Se houver outros, decidem o nome e o subtipo, como na faixa 3.
2. **Sinal forte:** fora do catálogo, ou Resgate em até 30 dias. É a regra de antes: ordena pela quantidade mais próxima, e o primeiro é a sugestão.
3. **O resto,** ordenado assim:
   - pelas palavras do nome do produto em comum com o destino (`productNameScore`), sem acento, sem caixa e sem as palavras de todo fundo; na prática sobra o gestor;
   - pelo mesmo subtipo no catálogo;
   - pela quantidade.

   Só há sugestão se o primeiro tiver alguma palavra do nome em comum e vencer o segundo.

Um candidato de uma faixa de baixo nunca tira a sugestão do único da faixa de cima. A "Atualização" da origem que cai depois da conversão, no mesmo dia, não vira outra conversão (`convertedOut` na simulação).

### 3.3 O valor da conversão

A pendência de conversão ganhou dois campos opcionais, que só valem juntos: o **valor de alienação por cota da origem** (`incv:…`) e o **custo por cota do destino** (`incc:…`). Os dois vêm do fato relevante. A prévia os mostra abaixo da origem escolhida.

- **Sem os dois valores,** nada muda: a origem sai pelo preço médio, o custo passa inteiro para o destino, e não há resultado.
- **Com os dois valores:**
  - a origem sai por quantidade × valor de alienação e realiza o resultado;
  - o destino entra por quantidade × custo;
  - os dois lançamentos `INCORPORACAO` ficam com `priceSource: "USUARIO"`, e o próximo envio reaproveita os dois preços do par gravado.
- **Quem conta como venda:** `countsAsSale` (`transactions/domain/positions.ts`) considera venda a saída de uma incorporação com resultado (|proceeds − custo| ≥ meio centavo). Ela entra nas Encerradas, no IR estimado e na apuração mensal do relatório de IR, onde o prejuízo vai para o saldo a compensar dos FIIs. Uma incorporação pelo preço médio continua de fora.
- **O preço estimado** não passa da origem para o destino de uma incorporação com valor: o destino tem custo próprio.
- **A Amortização de Caixa:** os R$ 3,02 por cota já estão no valor de alienação. Quando o dinheiro chegar à Movimentação como Resgate do SNFF11, a linha é troco da incorporação, só um aviso, mesmo num extrato que não traz a conversão: basta o par `INCORPORACAO` gravado em até 30 dias.

## 4. O caso real

- O SNFF11 vem sugerido. O SNCI11 e o SNAG11 (mesmo gestor) seguem na lista, abaixo dele. O XPML11, comprado em 26/11, fica fora.
- Com a origem confirmada e os valores R$ 75,04793638 e R$ 9,00 preenchidos:
  - o plano vende 2.000 SNFF11 a R$ 75,04793638 (R$ 150.095,87);
  - compra 16.005,4 SNME11 a R$ 9,00 (R$ 144.048,60);
  - o resultado do SNFF11 é 2.000 × (R$ 75,04793638 − preço médio).
- A fração de 0,4 cota deve ir a leilão numa Movimentação futura, e a regra de antes já a soma ao destino.

## 5. Testes

- `conversion.test.ts`:
  - o `productNameScore`;
  - a faixa `sameDay` vindo antes da faixa forte e do nome;
  - dois candidatos `sameDay`, decididos pelo nome ou sem sugestão;
  - a faixa de baixo não tirando a sugestão;
  - a regra de antes e os casos sem sinal.
- `plan.test.ts`:
  - o caso real: o SNFF11 sugerido, com a "Atualização" dele depois da conversão;
  - sem valores: o custo transferido, sem resultado;
  - com valores: a venda a R$ 75,05, o prejuízo, o SNME11 a R$ 9,00;
  - o envio seguinte reaproveitando os valores;
  - o Resgate de 27/11 num extrato sem a conversão;
  - os casos antigos MALL11 → PMLL11 e IRDM11 → IRIM11.
- `closed-positions.test.ts`: a incorporação pelo preço médio sem venda; com valor, uma venda com prejuízo.
- `monthly-apuration.test.ts`: a incorporação pelo preço médio de fora; com valor, o prejuízo entrando no saldo de novembro.

## 6. Fora do escopo

- **O período cortado pela Negociação:** o fim do período é a data do último negócio, e uma "Atualização" depois dela é descartada sem aviso.
- **Linhas de tipo não reconhecido:** a prévia ainda não as lista. Se a B3 mandar o dinheiro como "Amortização" em vez de "Resgate", a linha é ignorada, o que também está certo neste caso.
- **O IR retido na fonte pela administradora** sobre um ganho: o app não registra IRRF (passo 2 do relatório de IR).
- **Confirmar sem perguntar:** a prévia continua pedindo a confirmação.

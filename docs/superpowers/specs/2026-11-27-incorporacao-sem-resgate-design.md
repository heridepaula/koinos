# Incorporação sem Resgate (SNCI11 → SNME11)

- **Data:** 2026-11-27
- **Status:** implementado
- **Muda:** a origem das conversões da spec `2026-10-18-importacao-b3-design.md`, §5.4. O resto da §5.4 (quantidade de destino, lançamentos, grupo, confirmação) não muda.

## 1. O problema

O SNCI11 foi incorporado no SNME11. O dono enviou os três extratos, e a posição não mudou.

No extrato de Movimentação de 27/11/2026, a B3 só creditou as cotas novas:

| Data | Movimentação | Ativo | Quantidade |
| --- | --- | --- | --- |
| 23/11/2026 | Crédito "Atualização" | SNME11 | 16.005,4 |
| 23/11/2026 | Crédito "Atualização" | SNFF11 | 2.000 (igual à posição) |
| 25/11/2026 | Rendimento | SNCI11 | 1.000 (sobre a posição antiga) |

Não houve nenhuma linha de saída do SNCI11: nem Resgate nem débito.

O plano reconheceu a conversão candidata (`conv:SNME11:2026-11-23:16005.4`), mas com `candidates: []`. A regra antiga só aceitava como origem um FII **fora do catálogo** ou com **Resgate em até 30 dias**. O SNCI11 ainda está no catálogo da brapi e não teve Resgate. A prévia só oferecia "Não é conversão" e "deixar de fora", e não havia como escolher o SNCI11.

Os dois casos antigos tinham um desses sinais: o MALL11 saiu do catálogo e o IRDM11 teve Resgate.

## 2. A regra nova

### 2.1 Candidatos

Na data da "Atualização" sem recibo, é candidato à origem **todo FII** que:

- tem posição em aberto;
- não tem lançamento depois dessa data;
- não teve o próprio saldo confirmado pela B3 no mesmo dia, isto é, não tem uma "Atualização" de crédito nessa data. A B3 credita o saldo dos FIIs que continuam existindo, como o SNFF11 em 23/11. Quem foi incorporado não recebe essa linha.

O Resgate e o "fora do catálogo" deixam de ser exigência e passam a só pesar na sugestão.

### 2.2 Sugestão

A ordem é implementada por `rankConversionSources` (`transactions/import/b3/conversion.ts`, puro).

1. **Sinal forte.** Fora do catálogo, ou Resgate em até 30 dias. A regra de antes continua valendo: os fortes vêm primeiro, pela quantidade mais próxima, e o primeiro é a sugestão.
2. **Sem sinal forte**, os candidatos são ordenados por estes critérios:
   - as palavras do nome do produto em comum com o destino (`productNameScore`), sem acento, sem caixa e sem as palavras de todo fundo (FII, FDO, FUNDO, INV, IMOB, FIAGRO, DE…). Na prática, sobra o gestor: "SUNO RECEBÍVEIS…" e "SUNO MULTIESTRATÉGIA…" têm SUNO em comum;
   - o mesmo subtipo no catálogo (`fii`, `fi-agro`);
   - a quantidade mais próxima, só para ordenar. Numa incorporação a proporção não é 1:1 (1.000 → 16.005,4), então a quantidade não decide.

   Só há sugestão quando o primeiro tem pelo menos uma palavra do nome em comum com o destino e vence o segundo no nome ou, empatado no nome, no subtipo. Fora disso não há sugestão, e o dono escolhe na lista.

O nome do produto vem do extrato de Movimentação. O leitor passou a guardá-lo em `MovementRow.name`, o texto depois do primeiro " - ", e o plano pega o nome de cada código em qualquer linha do extrato (o Rendimento do SNCI11 traz o dele).

### 2.3 Confirmação

Não muda: a prévia sempre pede a confirmação, com a sugestão já marcada. A resposta fica no par de lançamentos `INCORPORACAO`, e os próximos uploads a reaproveitam.

## 3. O caso real, conferido com os extratos de 27/11/2026

- Com o SNME11 no catálogo como `fii`, o SNCI11 vem sugerido. Ele empata no nome com o SNAG11 (também Suno), e o subtipo desempata, porque o SNAG11 é `fi-agro`.
- Fica fora da lista o SNFF11 (saldo confirmado em 23/11), e também os FIIs com compra em 26/11.
- Confirmado o SNCI11, o plano lança a venda das 1.000 cotas pelo preço médio e a compra das 16.005,4 cotas de SNME11 pelo mesmo custo total. O grupo SNCI11 + SNME11 fica OK.
- Com o SNME11 fora do catálogo, o empate com o SNAG11 fica sem sugestão, mas o SNCI11 está na lista.
- A fração de 0,4 cota deve ir a leilão numa Movimentação futura. A regra de antes já soma um leilão da mesma família em até 60 dias.

## 4. Testes

- `conversion.test.ts`: o `productNameScore` sem acento e sem as palavras genéricas, o sinal forte com a regra de antes, o caso SNCI11 com o nome e o subtipo, o empate sem sugestão, nenhum nome em comum e a lista vazia.
- `plan.test.ts`, o primeiro teste do plano: o caso real (os candidatos, a sugestão, a pendência ainda aberta, os lançamentos e o custo depois de confirmada, e o SNME11 fora do catálogo), e os casos antigos MALL11 → PMLL11 e IRDM11 → IRIM11 (com o Resgate como troco e a fração somada).

## 5. Fora do escopo

- **O período cortado pela Negociação:** o fim do período é a data do último negócio, e uma "Atualização" depois dela é descartada sem aviso. Não afetou este caso (23/11 ficou dentro de 30/10 a 26/11).
- **Linhas de tipo não reconhecido:** a prévia ainda não as lista, embora a §5.2 da spec original prometa.
- **"RESGATE RENDA VARIÁVEL" do SNFF11** (R$ 3,02 por cota a receber, no extrato de Eventos): quando chegar à Movimentação como Resgate, a regra atual registra uma venda das 2.000 cotas. Precisa de uma regra própria se for uma amortização e as cotas continuarem na carteira.
- **Confirmar sem perguntar** quando há um só candidato forte: a spec continua mandando perguntar.

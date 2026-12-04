# Teto do fluxo de caixa pelos proventos

Data: 2026-12-01. Substitui a regra de 2026-11-29 ("o teto é a soma das entradas do mês").

## Intenção

O dono quer medir o mês contra o que a carteira paga: quanto dá para gastar vivendo dos proventos.
O caso que motivou: no dia 1º de dezembro nada tinha entrado, e a página mostrava "Nada entrou neste
mês ainda", sem ritmo, apesar de já haver gasto.

## Regra (escolhas do dono de 2026-12-01)

- **Mês aberto:** o teto é a média mensal dos proventos da B3 dos 12 meses fechados antes do mês
  (`averageMonthlyDividends`, a mesma da previsão). Em dezembro de 2026, cerca de R$ 7.812.
- **Mês fechado:** o teto é o provento da B3 recebido no mês (por data de pagamento). O resultado
  mostrado no topo é **proventos recebidos − consumo** (lucro ou prejuízo do mês).
- **Opção A (só a leitura):** o teto mexe no topo, no ritmo diário, no uso do teto e no semáforo. O
  caixa não muda: o replay continua somando todas as entradas (salário, reembolso, proventos), e a
  cobertura pela reserva, a sobra levada adiante, a virada e "Sobrou para investir" ficam como estão.

## Abordagens consideradas

- **A. Só a leitura (escolhida):** pequena e mantém o caixa igual ao extrato.
- **B. O fechamento inteiro:** o resultado do replay passaria a ser proventos − gastos e moveria a
  reserva e a sobra. Descartada: a reserva pagaria todo mês com o salário na conta, e o saldo do app
  se afastaria do banco.

## Decisões do construtor (propostas, o dono pode corrigir)

- A sobra do mês anterior **não** soma ao teto (`dailyPacing` sem `carryIn`): somar traria o salário
  de volta ao limite por esse caminho.
- A média usa todos os proventos guardados, mesmo os de antes do `startMonth`: ela só serve de régua.
- Sem proventos (média ou mês zerado), o teto é nulo e o topo diz "Sem proventos para servir de teto."
  com o gasto no detalhe.
- Frases do topo:
  - aberto, no ritmo: "Pode gastar R$ X por dia." / "Faltam N dias · R$ Y livres de R$ T, a média dos proventos";
  - aberto, estourado: "Passou R$ X da média dos proventos.";
  - fechado, lucro: "Os proventos pagaram os gastos e sobraram R$ X." / "Gastou R$ A de R$ P em proventos";
  - fechado, prejuízo: "Gastou R$ X a mais do que os proventos." / o mesmo detalhe.
- O rótulo do semáforo com o teto passado num mês fechado vira "Passou dos proventos".
- Os meses de previsão não mudam: já usam a média ou o anunciado pela B3.

## Fora do escopo

Classificar o salário e as TEDs da Caixa (o dono faz em "Entradas da conta"); mudar o replay, a
reserva ou a virada.

## Adendo de 2026-12-01: as parcelas no teto

**Pedido do dono, literal:**

- "dezembro não está contemplando as parcelas da fatura?"
- "Não esqueça que fatura fechada vale mais que parcelas e gastos no mês."
- "Mesmo assim, precisamos evidenciar na fatura quanto veio de gasto novo e quanto veio de parcelas já
  feitas."

**Regra (c), a escolhida:** o teto lê o mês pelas faturas, como o replay. O consumo do mês M é os
lançamentos manuais, mais os Pix e boletos por data, mais as faturas fechadas em M (`billLines`), mais,
só no mês corrente, a fatura aberta estimada de cada cartão (o lançado no ciclo aberto e as parcelas
antigas que ainda vão cair). Um mês fechado fica igual a `cashMonth.consumption`. O replay não mudou
(opção A). A fatura mostra o gasto novo, as parcelas já feitas e os outros da fatura, e o topo ganha a
mesma divisão.

**Exemplo de dupla contagem (BLACK fecha no dia 23; fatura `bn` de 23/11 com R$ 100 de 28/10, R$ 200 de
10/11 e a parcela 2/3 do COLCHAO de R$ 50 datada de 15/09; R$ 300 de 26/11 no ciclo aberto):**

| Mês | Hoje (por data) | (a) | (c) escolhida |
| --- | --- | --- | --- |
| Set | 3.000 + 50 = 3.050 | 3.050 | **3.000** |
| Out | 500 + 100 = 600 | 600 | **500** |
| Nov | 3.000 + 200 + 300 = 3.500 | 3.000 + 350 + 300 = 3.650 | **3.000 + 350 = 3.350** |
| Dez (em 01/12) | 0, sem parcela | 0 + 50 = 50 | **300 + 50 = 350** |
| Dez (em 24/12, `bd` fechada com 300 + 3/3) | 0 | 350 (a fatura real) | **350** (a fatura real) |
| Soma do cartão | 700, em meses errados | 1.000 | **700** |

**Perguntas do plano (§9), todas aprovadas pelo dono:**

1. O ritmo e o % do teto leem as faturas, não as compras por data; a página Gastos e o calendário seguem
   pela data da compra.
2. Em dezembro entram as compras desde o último fechamento; novembro não as conta.
3. Depois que um cartão fecha dentro do mês, as compras novas nele contam no mês seguinte, e o topo diz
   "R$ X já assumidos para <mês seguinte>" (sem a frase quando X = 0).
4. "Outros da fatura" é a terceira parte, separada do gasto novo e das parcelas.
5. A curva do ritmo trata o comprometido como as contas fixas.
6. A fatura aberta como linha nos lançamentos fica para depois.

O dono escolheu também `>=` para as compras PENDING sem fatura no dia do fechamento (as órfãs): entram
no ciclo aberto. Ver `docs/superpowers/plans/2026-12-01-parcelas-no-teto.md`.

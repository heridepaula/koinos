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

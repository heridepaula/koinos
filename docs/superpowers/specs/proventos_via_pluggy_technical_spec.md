# Especificação Técnica: Sincronização e Enriquecimento Automático de Proventos via API Pluggy

**Status:** Rascunho / Pronto para Execução  
**Data:** 30 de Novembro de 2026  
**Agente Alvo:** Claude Code com Opus (`--effort auto`)  
**Funcionalidade:** Substituição/Complementação da Carga de Proventos da B3 por Integração Open Finance Pluggy  
**Domínio:** `src/features/proventos` & `src/features/market-data`

---

## 1. Visão Geral e Objetivos

### 1.1. Problema
Atualmente, o lançamento de proventos e dividendos recebidos no Koinos depende da exportação e upload manual do extrato da B3 (arquivo Excel/CSV). Além de ser um processo manual, exige frequência do usuário para manter o dashboard e os relatórios de Imposto de Renda (IR) atualizados.

### 1.2. Solução Proposta
Automatizar a captação, categorização e registro de proventos/dividendos através da API da **Pluggy** (Open Finance). O pipeline deve sincronizar automaticamente as transações das contas de investimento/corretoras conectadas e garantir a integridade dos dados equivalentes ao extrato da B3:
1. **Ticker / Ativo** (ex: `BTLG11`, `PETR4`)
2. **Tipo de Provento** (`DIVIDENDO`, `JCP`, `RENDIMENTO`, `RESTITUICAO_CAPITAL`)
3. **Data de Pagamento**
4. **Data Com / Posição** (quando disponível ou inferida)
5. **Valor Total Creditado ($R\$$)**
6. **Quantidade de Cotas / Ações ($Q$)**
7. **Valor Unitário por Cota ($V_{\text{unit}}$)**

### 1.3. Desafio Técnico Principal
Diferente da B3, os conectores de algumas corretoras via Pluggy enviam no extrato apenas a descrição livre e o valor total creditado (ex: `description: "RENDIMENTO BTLG11"`, `amount: 150.00`), omitindo os campos de quantidade de cotas ($Q$) e valor por cota ($V_{\text{unit}}$). 

A presente especificação instrui o agente **Claude Code (Opus)** a executar uma **fase preliminar de testes empíricos com a API da Pluggy** usando o histórico dos meses anteriores como parâmetro, desenvolvendo um algoritmo de **enriquecimento multi-nível** para resolver 100% dessas lacunas.

---

## 2. Análise Comparativa de Schemas

### 2.1. Tabela de Mapeamento: Extrato B3 vs. Pluggy API

| Campo do Provento | Upload B3 (Extrato de Movimentação) | Endpoint Pluggy (`GET /investments/{id}/transactions` ou `/accounts/{id}/transactions`) | Estratégia no Pipeline Koinos |
| :--- | :--- | :--- | :--- |
| **Ticker** | Explicito na coluna "Produto" | Retornado em `description` ou `asset.code` | Extrator Regex + Normalizador de Alias |
| **Tipo Provento** | Rendimento, Dividendo, JCP, Bonificação | Campo `type` (`EARNING`, `DIVIDEND`, `INTEREST_ON_EQUITY`) | Mapeador por Enum + Match de Palavras-Chave |
| **Data Pagamento** | Data da movimentação | `date` ou `settlementDate` | Data ISO formatada (`YYYY-MM-DD`) |
| **Valor Total ($R\$$)**| Valor líquido/bruto creditado | `amount` ou `value` | Normalização para float com precisão de 2 casas |
| **Quantidade ($Q$)** | Quantidade exata na Data Com | `quantity` (pode vir `null` / `0` dependendo do conector) | **Enriquecimento Multi-Nível (Seção 4)** |
| **Valor Unitário ($V_{\text{unit}}$)**| Valor por cota | `unitPrice` / `price` (pode vir `null` / `0`) | **Cálculo Derivado ou Consulta a Market Data** |

---

## 3. Diretrizes de Execução para o Claude Code (Opus + Effort Auto)

> **MANDATO DE INVESTIGAÇÃO EMPÍRICA (API SANDBOX TEST)**  
> Antes de escrever o código de produção, o agente **DEVE** criar e executar um script Node/TypeScript de teste (`scripts/test-pluggy-proventos-sandbox.ts`) para consumir as APIs da Pluggy conectadas à conta de desenvolvimento e analisar o extrato real dos **meses anteriores (últimos 3 a 12 meses)**.

### 3.1. Roteiro de Teste Empírico Obrigatório
1. **Conexão e Autenticação:** Usar a biblioteca existente em `src/features/credit-cards/server/pluggy-client.ts` ou criar helper para os endpoints de investimentos.
2. **Varredura dos Meses Anteriores:** Buscar transações de investimento nos conectores cadastrados cobrindo o período dos últimos 12 meses:
   - Request: `GET /investments/{investmentId}/transactions`
   - Request: `GET /accounts/{accountId}/transactions` (para corretoras que lançam proventos no extrato bancário/conta gráfica).
3. **Catalogação de Padrões:** Filtrar e imprimir no log da sandbox:
   - Todas as transações com `type` contendo `EARNING`, `DIVIDEND`, `INTEREST_ON_EQUITY`, `YIELD` ou descrições com palavras-chave (`"DIVIDENDO"`, `"RENDIMENTO"`, `"JCP"`, `"PROVENTO"`).
   - Identificar quais corretoras (XP, BTG, Inter, NuInvest, Avenue, etc.) enviam `quantity` e `unitPrice` nativamente e quais enviam apenas `amount`.
   - Listar todas as variações de `description` para validar a cobertura do Regex de Ticker.

---

## 4. Pipeline de Obtenção, Enriquecimento e Deduplicação

```
               +----------------------------------+
               |  Ingestão Pluggy API             |
               |  (Investimentos + Extrato Conta) |
               +----------------------------------+
                                |
                                v
               +----------------------------------+
               |  1. Filtro & Extração de Ticker  |
               |  Regex: /[A-Z]{4}(3|4|11|11B)/g  |
               +----------------------------------+
                                |
                                v
               +----------------------------------+
               |  2. Mapeamento do Tipo           |
               |  (DIVIDENDO, JCP, RENDIMENTO)    |
               +----------------------------------+
                                |
                                v
               +----------------------------------+
               |  3. Enriquecimento Multi-Nível   |
               |  (Obtenção de Quantidade & Unit) |
               +----------------------------------+
                                |
                                v
               +----------------------------------+
               |  4. Validação & Deduplicação     |
               |  (Hash Idempotente contra DB)    |
               +----------------------------------+
                                |
                                v
               +----------------------------------+
               |  5. Gravação na Coleção          |
               |  `portfolio_proventos`           |
               +----------------------------------+
```

### 4.1. Etapa 1: Parsing e Regex de Tickers
A extração do Ticker a partir do texto livre da Pluggy (`description`) deve cobrir os seguintes casos:
- Regex principal: `/\b[A-Z]{4}(3|4|5|6|11|11B)\b/i`
- Tratamento de Alias (De-Para) para extratos truncados:
  ```typescript
  const TICKER_ALIASES: Record<string, string> = {
    'PETROBRAS PN': 'PETR4',
    'PETROBRAS ON': 'PETR3',
    'VALE ON': 'VALE3',
    'ITAUSA PN': 'ITSA4',
    'BANCO DO BRASIL': 'BBAS3',
    // Adicionar conforme descobertas no teste empírico (Sandbox)
  };
  ```

### 4.2. Etapa 2: Mapeamento de Tipos de Provento
Converte o `type` da Pluggy e/ou termos da descrição nos enums do Koinos:
- `"DIVIDEND"` ou termo `"DIVIDENDO"` $\rightarrow$ `DIVIDENDO`
- `"INTEREST_ON_EQUITY"` ou termo `"JCP"` ou `"JUROS SOBRE CAPITAL"` $\rightarrow$ `JCP`
- `"EARNING"` / `"YIELD"` ou termo `"RENDIMENTO"` / `"FII"` $\rightarrow$ `RENDIMENTO`
- Termos `"RESTITUICAO"` / `"AMORTIZACAO"` $\rightarrow$ `RESTITUICAO_CAPITAL`

---

### 4.3. Etapa 3: Algoritmo de Enriquecimento de Quantidade ($Q$) e Valor Unitário ($V_{\text{unit}}$)

Quando a Pluggy não fornece $Q$ ou $V_{\text{unit}}$, o pipeline deve aplicar a seguinte hierarquia de resolução **estritamente ordenada**:

#### **Nível 1: Dados Nativos do Conector Pluggy**
Se a transação contiver `quantity > 0` e `unitPrice > 0`:
$$Q = \text{Pluggy.quantity}$$
$$V_{\text{unit}} = \text{Pluggy.unitPrice}$$
$$\text{Valor Total} = Q \times V_{\text{unit}}$$

#### **Nível 2: Consulta à Posição Histórica da Carteira no Koinos (Data Com / Data de Pagamento)**
Se $Q$ estiver ausente, consultar a custódia do usuário gravada no banco de dados do Koinos para o ativo na data de referência (ou na data útil anterior mais próxima):
1. $Q = \text{getCustodiaUsuarioOnDate}(portfolioId, ticker, dataPagamento)$
2. Se $Q > 0$:
   $$V_{\text{unit}} = \frac{\text{Valor Total Creditado}}{Q}$$
   *Arredondar $V_{\text{unit}}$ para 8 casas decimais e validar se $Q \times V_{\text{unit}} \approx \text{Valor Total Creditado}$.*

#### **Nível 3: Cruzamento com Base de Dados de Mercado (Market Data / Fundamentus / Brapi)**
Se o usuário não possuía registro de custódia na data (ex: carteira recém-importada ou falta de histórico de compras):
1. Consultar a API/Tabela de anúncios de proventos do mercado para o `ticker` no mês correspondente à `dataPagamento`.
2. Encontrar o evento corporativo cujo valor unitário de mercado $V_{\text{anúncio}}$ e data de pagamento coincidam com o lançamento.
3. Derivar a quantidade por divisão e arredondamento inteiro:
   $$Q = \text{round}\left(\frac{\text{Valor Total Creditado}}{V_{\text{anúncio}}}\right)$$
   $$V_{\text{unit}} = V_{\text{anúncio}}$$

#### **Nível 4: Fallback de Segurança**
Se todos os 3 níveis anteriores falharem:
$$Q = 1$$
$$V_{\text{unit}} = \text{Valor Total Creditado}$$
*Marcar a flag `requiresReview: true` para que o usuário veja um aviso sutil na interface do Koinos sugerindo a conferência das cotas.*

---

### 4.4. Etapa 4: Idempotência e Prevenção de Duplicatas

Como o extrato da Pluggy e o upload da B3 podem coexistir durante a transição, cada provento deve gerar uma chave única de deduplicação (`dedupHash`):

$$\text{dedupHash} = \text{SHA256}(portfolioId + \text{"_"} + ticker + \text{"_"} + tipo + \text{"_"} + dataPagamento + \text{"_"} + \text{round}(\text{valorTotal}, 2))$$

#### Regras de Conciliação no MongoDB / PostgreSQL:
- Se já existir um provento cadastrado com a mesma `dedupHash`:
  - Se a origem existente for `B3_UPLOAD` ou `MANUAL` e a nova for `PLUGGY`: Atualizar o campo `pluggyTransactionId` e manter os dados já existentes.
  - Se a origem for `PLUGGY`: Atualizar o registro se houver dados mais precisos (upsert idempotente).

---

## 5. Arquitetura de Arquivos e Modificações no Código

O agent Claude Code deve estruturar a solução seguindo os padrões do Koinos:

```
src/features/proventos/
├── domain/
│   ├── provento-enrichment.ts        # Algoritmo dos Níveis 1, 2, 3 e 4
│   ├── provento-enrichment.test.ts   # Testes unitários do enriquecimento
│   ├── provento-parser.ts            # Extraction Regex de Tickers e Enum de Tipos
│   └── provento-parser.test.ts       # Testes unitários dos parsers
├── server/
│   ├── pluggy-proventos-sync.ts      # Serviço de sincronização de proventos via Pluggy
│   ├── pluggy-proventos-sync.test.ts # Testes de integração com mocks
│   └── proventos-repo.ts             # Upsert e deduplicação no banco de dados
scripts/
└── test-pluggy-proventos-sandbox.ts  # Script de validação empírica contra a API Pluggy
```

### 5.1. Novas Variáveis no Schema de Proventos
Atualizar o schema de proventos (`src/features/proventos/schemas.ts` ou model correspondente):
```typescript
export interface Provento {
  id: string;
  portfolioId: string;
  ticker: string;
  tipo: 'DIVIDENDO' | 'JCP' | 'RENDIMENTO' | 'RESTITUICAO_CAPITAL';
  dataPagamento: string; // ISO Date YYYY-MM-DD
  dataCom?: string;     // ISO Date YYYY-MM-DD (se inferido)
  valorTotal: number;
  quantidade: number;
  valorUnitario: number;
  origem: 'PLUGGY' | 'B3_UPLOAD' | 'MANUAL';
  pluggyTransactionId?: string;
  requiresReview?: boolean;
  createdAt: Date;
  updatedAt: Date;
}
```

---

## 6. Roteiro Passo a Passo para Implementação pelo Claude Code

### Passo 1: Execução da Sandbox Empírica
- Criar `scripts/test-pluggy-proventos-sandbox.ts`.
- Rodar `npx tsx scripts/test-pluggy-proventos-sandbox.ts`.
- Analisar os logs retornados para os meses passados, ajustando a lista de aliases e o regex de parsing com base em dados reais.

### Passo 2: Implementação da Camada de Domínio e Enriquecimento
- Desenvolver `provento-parser.ts` para converter respostas de extrato da Pluggy em objetos estruturados.
- Desenvolver `provento-enrichment.ts` implementando os 4 Níveis de resolução de $Q$ e $V_{\text{unit}}$.
- Escrever testes unitários abrangentes cobrindo todos os cenários (dados completos, sem quantidade, falha de custódia, etc.).

### Passo 3: Implementação da Sincronização e Repositório
- Desenvolver `pluggy-proventos-sync.ts` que consulta a Pluggy, executa o parser, enriquece via `provento-enrichment.ts` e salva via `proventos-repo.ts`.
- Garantir a criação da `dedupHash` para impedir duplicidades.

### Passo 4: Integração com Cron Jobs e Interface
- Incluir a sincronização de proventos no Cron Job diário (`src/app/api/cron/daily/route.ts` ou rota dedicada `/api/cron/proventos`).
- Adicionar botão de "Sincronizar via Pluggy" na página de Proventos (`src/app/(app)/proventos/page.tsx`).
- Exibir badge discreta indicando a origem do registro (`Pluggy` vs `B3`).

---

## 7. Critérios de Aceite e Testes de Sucesso

1. **Testes Nativos Passando:** Executar `npm test` e verificar 100% de aprovação nos testes unitários e de integração de `proventos`.
2. **Cobertura de Dados da B3:** Para os proventos sincronizados via Pluggy, **todos** os campos obrigatórios (`ticker`, `tipo`, `dataPagamento`, `valorTotal`, `quantidade`, `valorUnitario`) devem estar preenchidos sem nulos.
3. **Idempotência Garantida:** Rodar a sincronização duas vezes consecutivas nos meses passados não deve gerar proventos duplicados no banco.
4. **Resiliência a Conectores:** Se a Pluggy omitir $Q$ e $V_{\text{unit}}$, o sistema deve resgatar os valores via Posição Histórica (Nível 2) ou Dados de Mercado (Nível 3) com precisão comprovada.
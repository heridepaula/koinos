# Especificação Técnica: Integração e Otimização de Cartões de Crédito via Pluggy

**Projeto:** Koinos  
**Módulos Atingidos:** `src/features/cash-flow`, `src/features/portfolio`, `src/app/api/pluggy`  
**Data:** 28 de Novembro de 2026  
**Status:** Proposto (Escopo Reduzido: Apenas Cartões)

---

## 1. Visão Geral e Escopo

Esta especificação define a arquitetura para importação e sincronização automática de **dados de cartão de crédito** provenientes do **Banco Inter** e do **Cartão Amazon Bradesco (Bradescard)**.

### Escopo Incluído (In-Scope):
* **Tipos de Conta:** Apenas contas do tipo `CREDIT` (Cartões de Crédito).
* **Transações de Compra:** Lançamentos de despesa efetuados no cartão.
* **Reembolsos e Estornos:** Transações de crédito que anulam ou estornam compras anteriores.
* **Faturas Fechadas (Closed Bills):** Captura do resumo, valor total, data de vencimento e status das faturas consolidadas e fechadas.

### Fora de Escopo (Out-of-Scope nesta fase):
* Contas correntes, saldo bancário em conta, extrato de débito, investimentos e empréstimos.

---

## 2. Orçamento de Cotas e Limites (Quota Budget)

| Métrica / Recurso | Limite Open Finance / Pluggy | Orçamento Alocado no Koinos | Estratégia de Mitigação |
| --- | --- | --- | --- |
| **Atualização Forçada (`PATCH /items/{id}`)** | Max 20 req/min | Max 1 req a cada 6 horas por `itemId` | Debounce na UI + Rate limit na API |
| **Leitura de Transações (`GET /transactions`)** | 360 req/min | Executado via Webhook (`from = lastSyncedAt - 48h`) | Busca diferencial incremental |
| **Leitura de Faturas (`GET /accounts/{id}/bills`)** | 30 chamadas/mês por instituição | Max 1 consulta por dia por `accountId` | Processamento exclusivo de faturas com status `CLOSED` |
| **Atualização do Conector (Open Finance)** | ~8 atualizações/dia por Item | 2-3 atualizações diárias passivas | Arquitetura reativa via Webhooks |

---

## 3. Arquitetura da Solução

```
┌─────────────────┐        ┌───────────────────────┐        ┌─────────────────────┐
│  Banco Inter    │        │ Cartão Amazon Bradesco│        │    Pluggy Engine    │
│ (Cartão Crédito)│        │      (Bradescard)     │        │    (Open Finance)   │
└────────┬────────┘        └───────────┬───────────┘        └──────────┬──────────┘
         │                             │                               │
         └──────────────┬──────────────┘                               │
                        │ Sincronização Passiva (Banco -> Pluggy)      │
                        └─────────────────────────────────────────────►│
                                                                       │
                                                               Webhook Event
                                                         (item/updated | tx/created)
                                                                       │
                                                                       ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│ Koinos Webhook Handler (`/api/pluggy/webhook`)                                  │
│  1. Filtra contas de cartão (`account.type === 'CREDIT'`)                       │
│  2. Sincroniza Transações (Compras e Reembolsos)                                │
│  3. Sincroniza Faturas Fechadas (`bills.filter(b => b.state === 'CLOSED')`)      │
└────────────────────────────────────────┬────────────────────────────────────────┘
                                         │
                             Bulk Write / Idempotent Upsert
                                         │
                                         ▼
                 ┌───────────────────────────────────────────────┐
                 │ Coleções MongoDB:                             │
                 │  - `credit_card_transactions` (idempotente)   │
                 │  - `credit_card_bills` (faturas fechadas)     │
                 └───────────────────────────────────────────────┘
```

---

## 4. Estratégias de Otimização e Mapeamento

### 4.1. Filtragem Estrita no Connector Level
Durante o fluxo de sync, o Koinos ignora qualquer conta retornada pela Pluggy cujo tipo não seja `CREDIT`.

### 4.2. Classificação de Lançamentos: Compra vs. Reembolso
As transações retornadas pela API da Pluggy para cartões são classificadas segundo o sinal do valor (`tx.amount`):
* **Compra (`COMPRA`):** `tx.amount < 0` (Valor absoluto gravado como despesa `type = 'EXPENSE'`).
* **Reembolso/Estorno (`REEMBOLSO`):** `tx.amount > 0` (Gravado como `type = 'REFUND'`).

### 4.3. Processamento de Faturas Fechadas (`Closed Bills`)
* A API da Pluggy disponibiliza as faturas via `fetchBills(accountId)`.
* O Koinos processa apenas as faturas cujo atributo `state` (ou `status`) seja `CLOSED`.
* Faturas em aberto (`OPEN`) continuam sendo acompanhadas no nível de transações individuais para não duplicar valores no fluxo de caixa acumulado.

---

## 5. Modelo de Dados (Schemas TypeScript & MongoDB)

### 5.1. Schema: Transação de Cartão (`credit_card_transactions`)

Coleção para armazenar compras e estornos de cartão.

```typescript
export interface ICreditCardTransaction {
  _id?: string;
  userId: string;
  externalId: string;              // ID da Pluggy (tx.id) - ÍNDICE ÚNICO
  itemId: string;                  // ID do Item (Inter ou Bradesco)
  accountId: string;               // ID do Cartão na Pluggy
  billId?: string;                 // ID da Fatura vinculada (se disponível)
  sourceName: string;              // "Banco Inter" | "Cartão Amazon Bradesco"
  description: string;             // Descrição (ex: "AMAZON.COM.BR", "UBER *TRIP")
  amount: number;                  // Valor monetário absoluto (ex: 150.50)
  type: 'PURCHASE' | 'REFUND';     // PURCHASE = Compra, REFUND = Reembolso/Estorno
  date: Date;                      // Data em que a compra/reembolso ocorreu
  category: string;                // Categoria Pluggy (ex: "Alimentação", "Transporte")
  status: 'PENDING' | 'POSTED';    // PENDING = Lançamento futuro, POSTED = Confirmado
  updatedAt: Date;
  createdAt: Date;
}
```

### 5.2. Schema: Fatura Fechada (`credit_card_bills`)

Coleção para armazenar as faturas consolidadas que já fecharam.

```typescript
export interface ICreditCardBill {
  _id?: string;
  userId: string;
  externalId: string;              // ID da Fatura na Pluggy (bill.id) - ÍNDICE ÚNICO
  accountId: string;               // ID da conta do cartão na Pluggy
  sourceName: string;              // "Banco Inter" | "Cartão Amazon Bradesco"
  dueDate: Date;                   // Data de Vencimento da Fatura
  closeDate: Date;                 // Data de Fechamento da Fatura
  totalAmount: number;             // Valor Total da Fatura Fechada
  minimumPaymentAmount?: number;   // Pagamento Mínimo
  state: 'CLOSED';                 // Apenas faturas fechadas são mantidas nesta coleção
  updatedAt: Date;
  createdAt: Date;
}
```

### 5.3. Schema: Conexão Bancária (`bank_connections`)

```typescript
export interface IBankConnection {
  _id?: string;
  userId: string;
  itemId: string;
  connectorId: number;             // Inter = 2, Bradesco = 4
  institutionName: string;         // "Banco Inter" | "Cartão Amazon Bradesco"
  status: 'UPDATED' | 'UPDATING' | 'LOGIN_ERROR' | 'WAITING_USER_INPUT';
  lastSyncedAt: Date;
  updatedAt: Date;
}
```

---

## 6. Implementação da Sincronização (`sync-service.ts`)

```typescript
import { PluggyClient } from 'pluggy-sdk';
import { connectToDatabase } from '@/lib/mongodb';
import { IBankConnection } from '@/features/pluggy/domain/types';

const pluggyClient = new PluggyClient({
  clientId: process.env.PLUGGY_CLIENT_ID!,
  clientSecret: process.env.PLUGGY_CLIENT_SECRET!,
});

export async function processCreditCardSync(itemId: string) {
  const { db } = await connectToDatabase();

  const connection = await db.collection<IBankConnection>('bank_connections').findOne({ itemId });
  if (!connection) return;

  // Data limite incremental (último sync - 48h para cobrir atrasos de processamento do cartão)
  let fromDate: string | undefined;
  if (connection.lastSyncedAt) {
    const safeDate = new Date(connection.lastSyncedAt.getTime() - 48 * 60 * 60 * 1000);
    fromDate = safeDate.toISOString().split('T')[0];
  }

  // 1. Busca contas associadas e filtra APENAS cartões de crédito
  const { results: accounts } = await pluggyClient.fetchAccounts(itemId);
  const creditAccounts = accounts.filter((acc) => acc.type === 'CREDIT');

  for (const account of creditAccounts) {
    // 2. Sincroniza Transações de Compra e Reembolso
    const { results: transactions } = await pluggyClient.fetchTransactions(account.id, {
      from: fromDate,
      pageSize: 500,
    });

    if (transactions.length > 0) {
      const txOperations = transactions.map((tx) => {
        // tx.amount < 0 é Compra (Expense), tx.amount > 0 é Reembolso (Refund)
        const isRefund = tx.amount > 0;
        const transactionType = isRefund ? 'REFUND' : 'PURCHASE';

        return {
          updateOne: {
            filter: { externalId: tx.id },
            update: {
              $set: {
                userId: connection.userId,
                itemId,
                accountId: account.id,
                billId: tx.billId || undefined,
                sourceName: connection.institutionName,
                description: tx.description,
                amount: Math.abs(tx.amount),
                type: transactionType,
                date: new Date(tx.date),
                category: tx.category || 'Outros',
                status: tx.status === 'PENDING' ? 'PENDING' : 'POSTED',
                updatedAt: new Date(),
              },
              $setOnInsert: {
                createdAt: new Date(),
              },
            },
            upsert: true,
          },
        };
      });

      await db.collection('credit_card_transactions').bulkWrite(txOperations);
    }

    // 3. Sincroniza Faturas Fechadas (Bills)
    try {
      const { results: bills } = await pluggyClient.fetchBills(account.id);
      const closedBills = bills.filter((b) => b.state === 'CLOSED');

      if (closedBills.length > 0) {
        const billOperations = closedBills.map((bill) => ({
          updateOne: {
            filter: { externalId: bill.id },
            update: {
              $set: {
                userId: connection.userId,
                accountId: account.id,
                sourceName: connection.institutionName,
                dueDate: new Date(bill.dueDate),
                closeDate: new Date(bill.closeDate),
                totalAmount: bill.totalAmount,
                minimumPaymentAmount: bill.minimumPaymentAmount,
                state: 'CLOSED',
                updatedAt: new Date(),
              },
              $setOnInsert: {
                createdAt: new Date(),
              },
            },
            upsert: true,
          },
        }));

        await db.collection('credit_card_bills').bulkWrite(billOperations);
      }
    } catch (billError) {
      console.warn(`[Pluggy Sync] Faturas não suportadas para a conta ${account.id}:`, billError);
    }
  }

  // 4. Atualiza timestamp da conexão
  await db.collection('bank_connections').updateOne(
    { itemId },
    {
      $set: {
        lastSyncedAt: new Date(),
        status: 'UPDATED',
        updatedAt: new Date(),
      },
    }
  );
}
```

---

## 7. Webhook Handler (`/api/pluggy/webhook/route.ts`)

```typescript
import { NextResponse } from 'next/server';
import { processCreditCardSync } from '@/features/pluggy/server/sync-service';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { event, itemId } = body;

    // Dispara a sincronização de cartões em background
    if (event === 'item/updated' || event === 'transactions/created') {
      processCreditCardSync(itemId).catch((err) =>
        console.error(`[Pluggy Credit Card Sync Error] ItemId: ${itemId}`, err)
      );
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    return NextResponse.json({ error: 'Erro no processamento do webhook' }, { status: 400 });
  }
}
```

---

## 8. Critérios de Aceite e Testes

1. **Filtro de Contas:** Garantir que transações de débito ou conta corrente do Banco Inter sejam desconsideradas pelo filtro `acc.type === 'CREDIT'`.
2. **Reembolsos/Estornos:** Testar a compra e o estorno de um mesmo item (ex: cancelamento na Amazon), confirmando que o reembolso fica registrado com `type: 'REFUND'` e valor positivo no MongoDB.
3. **Idempotência de Faturas:** Verificar se a execução repetida de `fetchBills()` para a mesma fatura fechada não gera duplicatas na coleção `credit_card_bills`.
4. **Isolamento de Faturas Abertas:** Garantir que faturas em aberto (`OPEN`) não sejam gravadas na coleção de faturas fechadas para evitar conflitos no fluxo de caixa do Koinos.
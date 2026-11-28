# Especificação Técnica: Gerenciador de Fluxo de Caixa Incremental (Koinos Freedom Cash Flow)

**Data:** 27 de Novembro de 2026  
**Status:** Aprovado  
**Módulo Target:** `src/features/cash-flow`  
**Integrações Primárias:** `src/features/portfolio/server/dividends-view.ts`, `src/features/independence`

---

## 1. Visão Geral e Objetivos de Negócio

O **Koinos Freedom Cash Flow** é um módulo de gestão de fluxo de caixa pessoal orientado à independência financeira. Ao contrário dos gerenciadores financeiros tradicionais focados em micro-lançamentos manuais, o Koinos adota uma abordagem de **baixa fricção com macro-categorias**, integrando automaticamente a renda passiva (dividendos, JCP e rendimentos FIIs já apurados na B3) e calculando a capacidade real de aporte e a taxa de cobertura do custo de vida.

### Principais Pilares Funcionais
1. **Acúmulo Incremental de Saldos:** Saldos positivos ou negativos transitam de um mês para o outro ($B_{t-1}^{\text{residual}}$).
2. **Meta Diária de Gastos (*Daily Pacing Rate*):** Indicador dinâmico de quanto o usuário pode gastar por dia restante no mês sem estourar o orçamento teto.
3. **Integração com Reserva de Emergência:** Cobertura automática de déficits mensais com abatimento no saldo da reserva e notificação no dashboard.
4. **Algoritmo de Virada de Mês (*Month Turnover*):** Modal interativo na transição de mês permitindo direcionar o superávit para novos aportes na B3 (zerando a carteira do mês) ou acumulá-lo para o mês seguinte.
5. **Gestão Flexível de Categorias:** Suporte a categorias personalizadas (ex: fatura de cartão, escola, água, luz).
6. **Métricas de Liberdade (*Freedom Ratio* & Custo de Oportunidade):** Comparativo direto entre receitas passivas e despesas essenciais/estilo de vida.

---

## 2. Modelagem Matemática do Domínio

### 2.1. Balanço Mensal Incremental ($S_t$)

Para qualquer mês $t$, o saldo líquido antes da virada ($S_t$) é determinado por:

$$S_t = B_{t-1}^{\text{residual}} + \text{RendaAtiva}_t + \text{ProventosB3}_t - \text{Despesas}_t$$

Onde:
* $B_{t-1}^{\text{residual}}$: Saldo vindo do mês anterior (se o usuário optou por acumular).
* $\text{RendaAtiva}_t$: Soma das receitas manuais lançadas no mês (salário, pro-labore, freelas).
* $\text{ProventosB3}_t$: Soma automática dos proventos pagos e consolidados na carteira B3 no mês $t$.
* $\text{Despesas}_t$: Soma de todas as saídas registradas (essenciais, estilo de vida e contas).

### 2.2. Dedução da Reserva de Emergência (Cenário de Deficit)

Se o mês fechar no vermelho ($S_t < 0$):

$$\Delta R = |S_t|$$

$$R_{\text{emerg}, t} = \max\left(0, R_{\text{emerg}, t-1} - \Delta R\right)$$

$$B_t^{\text{residual}} = 0$$

O valor $\Delta R$ é abatido do saldo cadastrado da Reserva de Emergência e registrado no histórico mensal.

### 2.3. Meta Diária de Gastos (*Daily Pacing Rate*)

Dado o teto de gastos configurado ($\text{Teto}_t$), o dia atual do mês ($d$) e o total de dias do mês ($D$):

$$\text{SaldoDisponívelRestante}_t = (\text{Teto}_t + B_{t-1}^{\text{residual}}) - \text{DespesasRealizadas}_t$$

$$\text{DiasRestantes} = \max\left(1, D - d + 1\right)$$

$$\text{MetaDiária}_t = \begin{cases} 
\frac{\text{SaldoDisponívelRestante}_t}{\text{DiasRestantes}}, & \text{se } \text{SaldoDisponívelRestante}_t > 0 \\
0, & \text{se } \text{SaldoDisponívelRestante}_t \le 0
\end{cases}$$

$$\text{PercentualGasto}_t = \left( \frac{\text{DespesasRealizadas}_t}{\text{Teto}_t + B_{t-1}^{\text{residual}}} \right) \times 100$$

**Status de Ritmo:**
* `HEALTHY` (Saudável): $\text{PercentualGasto}_t \le \left(\frac{d}{D}\right) \times 100 + 10\%$ e $\text{SaldoDisponívelRestante}_t > 0$.
* `WARNING` (Atenção): $\text{PercentualGasto}_t > \left(\frac{d}{D}\right) \times 100 + 10\%$ e $\text{SaldoDisponívelRestante}_t > 0$.
* `EXCEEDED` (Estourado): $\text{SaldoDisponívelRestante}_t \le 0$.

### 2.4. Taxas de Cobertura (*Freedom Ratios*)

$$\text{FreedomRatio}_{\text{Total}} = \left( \frac{\text{ProventosB3}_t}{\text{Despesas}_t} \right) \times 100$$

$$\text{FreedomRatio}_{\text{Essencial}} = \left( \frac{\text{ProventosB3}_t}{\text{DespesasEssenciais}_t} \right) \times 100$$

---

## 3. Definições de Tipos TypeScript (`src/features/cash-flow/domain/types.ts`)

```typescript
export type TransactionType = 'income' | 'expense';
export type CategoryGroup = 'essential' | 'lifestyle' | 'active_income' | 'investment';
export type TurnoverAction = 'INVESTED' | 'CARRIED_OVER' | 'COVERED_BY_RESERVE' | 'NONE';

export interface CashFlowCategory {
  id: string;
  userId: string;
  name: string;
  group: CategoryGroup;
  icon?: string;
  color?: string;
  isDefault: boolean;
}

export interface CashFlowTransaction {
  id: string;
  userId: string;
  description: string;
  amount: number;
  type: TransactionType;
  categoryId: string;
  categoryName?: string;
  date: string; // ISO string YYYY-MM-DD
  isRecurring: boolean;
}

export interface CashFlowConfig {
  userId: string;
  emergencyReserveBalance: number;
  monthlyExpenseTarget: number;
  autoCoverDeficitFromReserve: boolean;
}

export interface PacingCalculationInput {
  monthlyTarget: number;
  startingCarryover: number;
  expensesToDate: number;
  currentDay: number;
  daysInMonth: number;
}

export interface PacingCalculationResult {
  remainingBudget: number;
  dailyTarget: number;
  daysLeft: number;
  status: 'HEALTHY' | 'WARNING' | 'EXCEEDED';
  percentSpent: number;
}

export interface MonthLedger {
  id: string;
  userId: string;
  yearMonth: string; // YYYY-MM
  status: 'OPEN' | 'CLOSED' | 'PENDING_TURNOVER';
  startingCarryover: number;
  activeIncomeTotal: number;
  passiveIncomeTotal: number;
  expensesTotal: number;
  endingBalance: number;
  turnoverAction: TurnoverAction;
  amountDrawnFromReserve: number;
}

export interface MonthlyCashFlowSummary {
  yearMonth: string;
  config: CashFlowConfig;
  ledger: MonthLedger;
  pacing: PacingCalculationResult;
  totalActiveIncome: number;
  totalPassiveIncome: number;
  totalEssentialExpenses: number;
  totalLifestyleExpenses: number;
  totalInvested: number;
  totalExpenses: number;
  netSavings: number;
  freedomRatio: number;
  essentialCoverageRatio: number;
  pendingTurnoverFromPreviousMonth?: {
    previousYearMonth: string;
    surplusAmount: number;
  };
}
```

---

## 4. Schemas do Banco de Dados MongoDB / Mongoose

### 4.1. Configuração (`src/features/cash-flow/server/cash-flow-config.model.ts`)

```typescript
import mongoose, { Schema, Document } from 'mongoose';

export interface ICashFlowConfig extends Document {
  userId: string;
  emergencyReserveBalance: number;
  monthlyExpenseTarget: number;
  autoCoverDeficitFromReserve: boolean;
}

const CashFlowConfigSchema = new Schema<ICashFlowConfig>(
  {
    userId: { type: String, required: true, unique: true, index: true },
    emergencyReserveBalance: { type: Number, required: true, default: 0 },
    monthlyExpenseTarget: { type: Number, required: true, default: 0 },
    autoCoverDeficitFromReserve: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const CashFlowConfigModel =
  mongoose.models.CashFlowConfig ||
  mongoose.model<ICashFlowConfig>('CashFlowConfig', CashFlowConfigSchema);
```

### 4.2. Categorias (`src/features/cash-flow/server/cash-flow-category.model.ts`)

```typescript
import mongoose, { Schema, Document } from 'mongoose';

export interface ICashFlowCategory extends Document {
  userId: string;
  name: string;
  group: 'essential' | 'lifestyle' | 'active_income' | 'investment';
  icon?: string;
  color?: string;
  isDefault: boolean;
}

const CashFlowCategorySchema = new Schema<ICashFlowCategory>(
  {
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    group: {
      type: String,
      enum: ['essential', 'lifestyle', 'active_income', 'investment'],
      required: true,
    },
    icon: { type: String, default: 'Tag' },
    color: { type: String, default: '#6b7280' },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

CashFlowCategorySchema.index({ userId: 1, name: 1 }, { unique: true });

export const CashFlowCategoryModel =
  mongoose.models.CashFlowCategory ||
  mongoose.model<ICashFlowCategory>('CashFlowCategory', CashFlowCategorySchema);
```

### 4.3. Fechamento Mensal / Ledger (`src/features/cash-flow/server/cash-flow-ledger.model.ts`)

```typescript
import mongoose, { Schema, Document } from 'mongoose';

export interface ICashFlowMonthLedger extends Document {
  userId: string;
  yearMonth: string;
  status: 'OPEN' | 'CLOSED' | 'PENDING_TURNOVER';
  startingCarryover: number;
  activeIncomeTotal: number;
  passiveIncomeTotal: number;
  expensesTotal: number;
  endingBalance: number;
  turnoverAction: 'INVESTED' | 'CARRIED_OVER' | 'COVERED_BY_RESERVE' | 'NONE';
  amountDrawnFromReserve: number;
}

const CashFlowMonthLedgerSchema = new Schema<ICashFlowMonthLedger>(
  {
    userId: { type: String, required: true, index: true },
    yearMonth: { type: String, required: true },
    status: {
      type: String,
      enum: ['OPEN', 'CLOSED', 'PENDING_TURNOVER'],
      default: 'OPEN',
    },
    startingCarryover: { type: Number, default: 0 },
    activeIncomeTotal: { type: Number, default: 0 },
    passiveIncomeTotal: { type: Number, default: 0 },
    expensesTotal: { type: Number, default: 0 },
    endingBalance: { type: Number, default: 0 },
    turnoverAction: {
      type: String,
      enum: ['INVESTED', 'CARRIED_OVER', 'COVERED_BY_RESERVE', 'NONE'],
      default: 'NONE',
    },
    amountDrawnFromReserve: { type: Number, default: 0 },
  },
  { timestamps: true }
);

CashFlowMonthLedgerSchema.index({ userId: 1, yearMonth: 1 }, { unique: true });

export const CashFlowMonthLedgerModel =
  mongoose.models.CashFlowMonthLedger ||
  mongoose.model<ICashFlowMonthLedger>('CashFlowMonthLedger', CashFlowMonthLedgerSchema);
```

### 4.4. Transações (`src/features/cash-flow/server/cash-flow-transaction.model.ts`)

```typescript
import mongoose, { Schema, Document } from 'mongoose';

export interface ICashFlowTransaction extends Document {
  userId: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  categoryId: string;
  date: Date;
  isRecurring: boolean;
}

const CashFlowTransactionSchema = new Schema<ICashFlowTransaction>(
  {
    userId: { type: String, required: true, index: true },
    description: { type: String, required: true },
    amount: { type: Number, required: true },
    type: { type: String, enum: ['income', 'expense'], required: true },
    categoryId: { type: String, required: true },
    date: { type: Date, required: true, index: true },
    isRecurring: { type: Boolean, default: false },
  },
  { timestamps: true }
);

CashFlowTransactionSchema.index({ userId: 1, date: -1 });

export const CashFlowTransactionModel =
  mongoose.models.CashFlowTransaction ||
  mongoose.model<ICashFlowTransaction>('CashFlowTransaction', CashFlowTransactionSchema);
```

---

## 5. Regras de Domínio e Motores de Cálculo (`src/features/cash-flow/domain/`)

### 5.1. Pacing (`src/features/cash-flow/domain/pacing.ts`)

```typescript
import { PacingCalculationInput, PacingCalculationResult } from './types';

export function calculateDailyPacing(input: PacingCalculationInput): PacingCalculationResult {
  const { monthlyTarget, startingCarryover, expensesToDate, currentDay, daysInMonth } = input;
  
  const totalAvailableBudget = Math.max(0, monthlyTarget + startingCarryover);
  const remainingBudget = totalAvailableBudget - expensesToDate;
  const daysLeft = Math.max(1, daysInMonth - currentDay + 1);
  
  const dailyTarget = remainingBudget > 0 ? Number((remainingBudget / daysLeft).toFixed(2)) : 0;
  const percentSpent = totalAvailableBudget > 0 
    ? Number(((expensesToDate / totalAvailableBudget) * 100).toFixed(1))
    : 100;

  let status: 'HEALTHY' | 'WARNING' | 'EXCEEDED' = 'HEALTHY';
  if (remainingBudget < 0) {
    status = 'EXCEEDED';
  } else if (percentSpent > (currentDay / daysInMonth) * 100 + 10) {
    status = 'WARNING';
  }

  return {
    remainingBudget,
    dailyTarget,
    daysLeft,
    status,
    percentSpent,
  };
}
```

### 5.2. Testes de Pacing (`src/features/cash-flow/domain/pacing.test.ts`)

```typescript
import { calculateDailyPacing } from './pacing';

describe('calculateDailyPacing', () => {
  test('deve calcular corretamente a meta diária no início do mês', () => {
    const result = calculateDailyPacing({
      monthlyTarget: 3000,
      startingCarryover: 0,
      expensesToDate: 0,
      currentDay: 1,
      daysInMonth: 30,
    });

    expect(result.dailyTarget).toBe(100);
    expect(result.remainingBudget).toBe(3000);
    expect(result.status).toBe('HEALTHY');
  });

  test('deve refletir acúmulo vindo do mês anterior', () => {
    const result = calculateDailyPacing({
      monthlyTarget: 3000,
      startingCarryover: 500,
      expensesToDate: 500,
      currentDay: 16,
      daysInMonth: 30,
    });

    // Total disponível = 3500. Restante = 3000. Dias restantes = 15.
    expect(result.dailyTarget).toBe(200);
    expect(result.remainingBudget).toBe(3000);
  });

  test('deve marcar como EXCEEDED quando despesas superam o orçamento', () => {
    const result = calculateDailyPacing({
      monthlyTarget: 2000,
      startingCarryover: 0,
      expensesToDate: 2500,
      currentDay: 10,
      daysInMonth: 30,
    });

    expect(result.remainingBudget).toBe(-500);
    expect(result.dailyTarget).toBe(0);
    expect(result.status).toBe('EXCEEDED');
  });
});
```

---

## 6. Serviços Server-side e Server Actions

### 6.1. Leitura e Consolidação Mensal (`src/features/cash-flow/server/cash-flow-service.ts`)

```typescript
import { getMonthlyDividendsSum } from '@/features/portfolio/server/dividends-view';
import { CashFlowConfigModel } from './cash-flow-config.model';
import { CashFlowCategoryModel } from './cash-flow-category.model';
import { CashFlowMonthLedgerModel } from './cash-flow-ledger.model';
import { CashFlowTransactionModel } from './cash-flow-transaction.model';
import { calculateDailyPacing } from '../domain/pacing';
import { MonthlyCashFlowSummary } from '../domain/types';

export async function getMonthlyCashFlowSummary(
  userId: string,
  yearMonth: string
): Promise<MonthlyCashFlowSummary> {
  // 1. Carrega ou cria config do usuário
  let config = await CashFlowConfigModel.findOne({ userId }).lean();
  if (!config) {
    config = await CashFlowConfigModel.create({
      userId,
      emergencyReserveBalance: 0,
      monthlyExpenseTarget: 0,
    });
  }

  // 2. Garante categorias padrão (Fatura, Escola, Água, Luz, etc.)
  await ensureDefaultCategories(userId);

  // 3. Processa viradas de mês pendentes (Turnover)
  const pendingTurnover = await checkPendingTurnover(userId, yearMonth);

  // 4. Carrega ledger do mês atual
  let ledger = await CashFlowMonthLedgerModel.findOne({ userId, yearMonth }).lean();
  if (!ledger) {
    // Busca carryover do mês anterior se não houver pendência
    const prevYearMonth = getPreviousYearMonth(yearMonth);
    const prevLedger = await CashFlowMonthLedgerModel.findOne({ userId, yearMonth: prevYearMonth }).lean();
    
    const startingCarryover = prevLedger && prevLedger.turnoverAction === 'CARRIED_OVER' 
      ? Math.max(0, prevLedger.endingBalance) 
      : 0;

    ledger = await CashFlowMonthLedgerModel.create({
      userId,
      yearMonth,
      status: 'OPEN',
      startingCarryover,
    });
  }

  // 5. Calcula proventos B3 do mês
  const passiveIncomeTotal = await getMonthlyDividendsSum(userId, yearMonth);

  // 6. Carrega transações do mês e agrupa por categoria
  const [year, month] = yearMonth.split('-').map(Number);
  const startDate = new Date(Date.UTC(year, month - 1, 1));
  const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59));

  const transactions = await CashFlowTransactionModel.find({
    userId,
    date: { $gte: startDate, $lte: endDate },
  }).lean();

  const categories = await CashFlowCategoryModel.find({ userId }).lean();
  const categoryMap = new Map(categories.map(c => [c._id.toString(), c]));

  let activeIncomeTotal = 0;
  let essentialExpenses = 0;
  let lifestyleExpenses = 0;
  let investedTotal = 0;
  let totalExpenses = 0;

  for (const t of transactions) {
    const cat = categoryMap.get(t.categoryId);
    if (t.type === 'income') {
      activeIncomeTotal += t.amount;
    } else {
      totalExpenses += t.amount;
      if (cat?.group === 'essential') essentialExpenses += t.amount;
      else if (cat?.group === 'lifestyle') lifestyleExpenses += t.amount;
      else if (cat?.group === 'investment') investedTotal += t.amount;
    }
  }

  // 7. Atualiza ledger com totais calculados
  const endingBalance = (ledger.startingCarryover || 0) + activeIncomeTotal + passiveIncomeTotal - totalExpenses;
  
  await CashFlowMonthLedgerModel.updateOne(
    { userId, yearMonth },
    {
      activeIncomeTotal,
      passiveIncomeTotal,
      expensesTotal: totalExpenses,
      endingBalance,
    }
  );

  // 8. Trata deficit automático se o mês for passado/encerrado
  if (endingBalance < 0 && config.autoCoverDeficitFromReserve && ledger.amountDrawnFromReserve === 0) {
    const deficit = Math.abs(endingBalance);
    if (config.emergencyReserveBalance > 0) {
      const drawn = Math.min(deficit, config.emergencyReserveBalance);
      await CashFlowConfigModel.updateOne({ userId }, { $inc: { emergencyReserveBalance: -drawn } });
      await CashFlowMonthLedgerModel.updateOne({ userId, yearMonth }, { amountDrawnFromReserve: drawn, turnoverAction: 'COVERED_BY_RESERVE' });
    }
  }

  // 9. Calcula Pacing Diário
  const now = new Date();
  const currentDay = now.getUTCDate();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const pacing = calculateDailyPacing({
    monthlyTarget: config.monthlyExpenseTarget,
    startingCarryover: ledger.startingCarryover || 0,
    expensesToDate: totalExpenses,
    currentDay,
    daysInMonth,
  });

  const freedomRatio = totalExpenses > 0 ? Number(((passiveIncomeTotal / totalExpenses) * 100).toFixed(1)) : 0;
  const essentialCoverageRatio = essentialExpenses > 0 ? Number(((passiveIncomeTotal / essentialExpenses) * 100).toFixed(1)) : 0;

  return {
    yearMonth,
    config: JSON.parse(JSON.stringify(config)),
    ledger: JSON.parse(JSON.stringify(ledger)),
    pacing,
    totalActiveIncome: activeIncomeTotal,
    totalPassiveIncome: passiveIncomeTotal,
    totalEssentialExpenses: essentialExpenses,
    totalLifestyleExpenses: lifestyleExpenses,
    totalInvested: investedTotal,
    totalExpenses,
    netSavings: endingBalance,
    freedomRatio,
    essentialCoverageRatio,
    pendingTurnoverFromPreviousMonth: pendingTurnover,
  };
}

async function ensureDefaultCategories(userId: string) {
  const count = await CashFlowCategoryModel.countDocuments({ userId });
  if (count === 0) {
    const defaults = [
      { name: 'Fatura de Cartão', group: 'lifestyle', icon: 'CreditCard', isDefault: true },
      { name: 'Escola / Educação', group: 'essential', icon: 'GraduationCap', isDefault: true },
      { name: 'Água e Luz', group: 'essential', icon: 'Zap', isDefault: true },
      { name: 'Moradia / Aluguel', group: 'essential', icon: 'Home', isDefault: true },
      { name: 'Alimentação', group: 'essential', icon: 'ShoppingCart', isDefault: true },
      { name: 'Lazer e Viagens', group: 'lifestyle', icon: 'Smile', isDefault: true },
      { name: 'Salário / Pro-labore', group: 'active_income', icon: 'Briefcase', isDefault: true },
    ];
    await CashFlowCategoryModel.insertMany(defaults.map(d => ({ ...d, userId })));
  }
}

function getPreviousYearMonth(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 2, 1));
  return date.toISOString().slice(0, 7);
}

async function checkPendingTurnover(userId: string, currentYearMonth: string) {
  const prevYM = getPreviousYearMonth(currentYearMonth);
  const prevLedger = await CashFlowMonthLedgerModel.findOne({ userId, yearMonth: prevYM }).lean();
  
  if (prevLedger && prevLedger.endingBalance > 0 && prevLedger.turnoverAction === 'NONE') {
    return {
      previousYearMonth: prevYM,
      surplusAmount: prevLedger.endingBalance,
    };
  }
  return undefined;
}
```

### 6.2. Server Actions (`src/features/cash-flow/actions.ts`)

```typescript
'use server';

import { revalidatePath } from 'next/cache';
import { getAuthenticatedUserId } from '@/features/auth/server';
import { CashFlowTransactionModel } from './server/cash-flow-transaction.model';
import { CashFlowCategoryModel } from './server/cash-flow-category.model';
import { CashFlowConfigModel } from './server/cash-flow-config.model';
import { CashFlowMonthLedgerModel } from './server/cash-flow-ledger.model';
import { CategoryGroup, TransactionType } from './domain/types';

export async function addTransactionAction(data: {
  description: string;
  amount: number;
  type: TransactionType;
  categoryId: string;
  date: string;
  isRecurring?: boolean;
}) {
  const userId = await getAuthenticatedUserId();
  await CashFlowTransactionModel.create({
    userId,
    ...data,
    date: new Date(data.date),
  });
  revalidatePath('/fluxo-de-caixa');
}

export async function deleteTransactionAction(transactionId: string) {
  const userId = await getAuthenticatedUserId();
  await CashFlowTransactionModel.deleteOne({ _id: transactionId, userId });
  revalidatePath('/fluxo-de-caixa');
}

export async function createCategoryAction(data: {
  name: string;
  group: CategoryGroup;
  icon?: string;
  color?: string;
}) {
  const userId = await getAuthenticatedUserId();
  await CashFlowCategoryModel.create({
    userId,
    ...data,
    isDefault: false,
  });
  revalidatePath('/fluxo-de-caixa');
}

export async function updateConfigAction(data: {
  emergencyReserveBalance?: number;
  monthlyExpenseTarget?: number;
}) {
  const userId = await getAuthenticatedUserId();
  await CashFlowConfigModel.updateOne({ userId }, { $set: data }, { upsert: true });
  revalidatePath('/fluxo-de-caixa');
}

export async function processMonthTurnoverAction(previousYearMonth: string, action: 'INVEST' | 'CARRY_OVER') {
  const userId = await getAuthenticatedUserId();
  const prevLedger = await CashFlowMonthLedgerModel.findOne({ userId, yearMonth: previousYearMonth });
  
  if (!prevLedger || prevLedger.endingBalance <= 0) return;

  if (action === 'INVEST') {
    prevLedger.turnoverAction = 'INVESTED';
    await prevLedger.save();
  } else {
    prevLedger.turnoverAction = 'CARRIED_OVER';
    await prevLedger.save();
    
    // Atualiza o mês seguinte com o startingCarryover
    const [y, m] = previousYearMonth.split('-').map(Number);
    const nextYM = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
    
    await CashFlowMonthLedgerModel.updateOne(
      { userId, yearMonth: nextYM },
      { startingCarryover: prevLedger.endingBalance },
      { upsert: true }
    );
  }
  revalidatePath('/fluxo-de-caixa');
}
```

---

## 7. Componentes de Interface Visual (`src/features/cash-flow/components/`)

### 7.1. Card de Meta Diária (`src/features/cash-flow/components/daily-pacing-card.tsx`)

```tsx
'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Calendar, AlertTriangle, CheckCircle2, AlertOctagon } from 'lucide-react';
import { PacingCalculationResult } from '../domain/types';

export function DailyPacingCard({ pacing }: { pacing: PacingCalculationResult }) {
  return (
    <Card className="bg-slate-900 border-slate-800">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-slate-400">Meta Diária de Gastos</CardTitle>
        <Calendar className="h-4 w-4 text-emerald-400" />
      </CardHeader>
      <CardContent>
        <div className="text-3xl font-bold text-white">
          R$ {pacing.dailyTarget.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          <span className="text-xs text-slate-400 font-normal"> / dia</span>
        </div>
        
        <div className="mt-3 flex items-center justify-between text-xs">
          <span className="text-slate-400">
            Disponível: <strong className="text-slate-200">R$ {pacing.remainingBudget.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong> ({pacing.daysLeft} dias restantes)
          </span>
          {pacing.status === 'HEALTHY' && (
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 bg-emerald-500/10">
              <CheckCircle2 className="w-3 h-3 mr-1" /> No Ritmo
            </Badge>
          )}
          {pacing.status === 'WARNING' && (
            <Badge variant="outline" className="border-amber-500/40 text-amber-400 bg-amber-500/10">
              <AlertTriangle className="w-3 h-3 mr-1" /> Atenção ao Ritmo
            </Badge>
          )}
          {pacing.status === 'EXCEEDED' && (
            <Badge variant="outline" className="border-rose-500/40 text-rose-400 bg-rose-500/10">
              <AlertOctagon className="w-3 h-3 mr-1" /> Orçamento Estourado
            </Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
```

### 7.2. Modal de Virada de Mês (`src/features/cash-flow/components/month-turnover-modal.tsx`)

```tsx
'use client';

import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { TrendingUp, ArrowRightLeft } from 'lucide-react';
import { processMonthTurnoverAction } from '../actions';

interface MonthTurnoverModalProps {
  isOpen: boolean;
  surplusAmount: number;
  previousYearMonth: string;
}

export function MonthTurnoverModal({ isOpen, surplusAmount, previousYearMonth }: MonthTurnoverModalProps) {
  const [loading, setLoading] = useState(false);

  const handleAction = async (action: 'INVEST' | 'CARRY_OVER') => {
    setLoading(true);
    await processMonthTurnoverAction(previousYearMonth, action);
    setLoading(false);
  };

  return (
    <Dialog open={isOpen}>
      <DialogContent className="bg-slate-900 border-slate-800 text-white sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="text-xl text-emerald-400">Virada de Mês - Sobrou Dinheiro!</DialogTitle>
          <DialogDescription className="text-slate-400">
            No mês de <strong className="text-white">{previousYearMonth}</strong>, você acumulou um superávit de{' '}
            <strong className="text-emerald-400">R$ {surplusAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong>.
            Como deseja utilizar esse valor?
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-4 py-4">
          <button
            disabled={loading}
            onClick={() => handleAction('INVEST')}
            className="flex items-start gap-4 p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 transition-all text-left group disabled:opacity-50"
          >
            <div className="p-3 rounded-lg bg-emerald-500/20 text-emerald-400 group-hover:scale-110 transition-transform">
              <TrendingUp className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-semibold text-white">Enviar para Investimentos (Zerar Carteira)</h4>
              <p className="text-xs text-slate-300 mt-1">
                Adiciona o valor como aporte B3 no histórico e inicia o mês atual com saldo zero.
              </p>
            </div>
          </button>

          <button
            disabled={loading}
            onClick={() => handleAction('CARRY_OVER')}
            className="flex items-start gap-4 p-4 rounded-xl border border-slate-700 bg-slate-800/50 hover:bg-slate-800 transition-all text-left group disabled:opacity-50"
          >
            <div className="p-3 rounded-lg bg-slate-700 text-slate-300 group-hover:scale-110 transition-transform">
              <ArrowRightLeft className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-semibold text-white">Acumular para o Mês Atual</h4>
              <p className="text-xs text-slate-400 mt-1">
                Soma o superávit ao teto de despesas deste mês para aumentar sua meta diária de gastos.
              </p>
            </div>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

---

## 8. Rota Principal (`src/app/(app)/fluxo-de-caixa/page.tsx`)

```tsx
import { getAuthenticatedUserId } from '@/features/auth/server';
import { getMonthlyCashFlowSummary } from '@/features/cash-flow/server/cash-flow-service';
import { DailyPacingCard } from '@/features/cash-flow/components/daily-pacing-card';
import { MonthTurnoverModal } from '@/features/cash-flow/components/month-turnover-modal';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ShieldAlert, Zap, TrendingUp, DollarSign } from 'lucide-react';

export default async function CashFlowPage() {
  const userId = await getAuthenticatedUserId();
  const currentYearMonth = new Date().toISOString().slice(0, 7);
  const summary = await getMonthlyCashFlowSummary(userId, currentYearMonth);

  return (
    <div className="space-y-6 p-6">
      {/* Modal de Virada de Mês (se houver superávit pendente) */}
      {summary.pendingTurnoverFromPreviousMonth && (
        <MonthTurnoverModal
          isOpen={true}
          surplusAmount={summary.pendingTurnoverFromPreviousMonth.surplusAmount}
          previousYearMonth={summary.pendingTurnoverFromPreviousMonth.previousYearMonth}
        />
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Fluxo de Caixa Incremental</h1>
          <p className="text-sm text-slate-400">Controle diário, proventos B3 e reserva de emergência</p>
        </div>
      </div>

      {/* Grid de Cards Principais */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <DailyPacingCard pacing={summary.pacing} />

        <Card className="bg-slate-900 border-slate-800">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-slate-400">Proventos B3 (Mês)</CardTitle>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-400">
              R$ {summary.totalPassiveIncome.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Cobre <strong className="text-slate-200">{summary.freedomRatio}%</strong> das despesas totais
            </p>
          </CardContent>
        </Card>

        <Card className="bg-slate-900 border-slate-800">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-slate-400">Reserva de Emergência</CardTitle>
            <ShieldAlert className="h-4 w-4 text-sky-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-white">
              R$ {summary.config.emergencyReserveBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-slate-400 mt-1">Pronta para cobrir eventuais déficits</p>
          </CardContent>
        </Card>

        <Card className="bg-slate-900 border-slate-800">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-slate-400">Cobertura Essencial</CardTitle>
            <Zap className="h-4 w-4 text-amber-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-400">
              {summary.essentialCoverageRatio}%
            </div>
            <p className="text-xs text-slate-400 mt-1">Dos custos fixos essenciais pagos por proventos</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
```

---

## 9. Plano de Execução para Claude Code

Execute os passos a seguir em sequência na raiz do repositório:

1. **Criar Estrutura de Pastas de Domínio:**
   * `src/features/cash-flow/domain/types.ts`
   * `src/features/cash-flow/domain/pacing.ts`
   * `src/features/cash-flow/domain/pacing.test.ts`
2. **Criar Modelos Mongoose (`src/features/cash-flow/server/`):**
   * `cash-flow-config.model.ts`
   * `cash-flow-category.model.ts`
   * `cash-flow-ledger.model.ts`
   * `cash-flow-transaction.model.ts`
3. **Criar Serviço Server-side e Actions:**
   * `src/features/cash-flow/server/cash-flow-service.ts`
   * `src/features/cash-flow/actions.ts`
4. **Criar Componentes da Interface:**
   * `src/features/cash-flow/components/daily-pacing-card.tsx`
   * `src/features/cash-flow/components/month-turnover-modal.tsx`
5. **Criar Rota do App:**
   * `src/app/(app)/fluxo-de-caixa/page.tsx`
6. **Adicionar Item no Menu Lateral:**
   * Incluir a aba **"Fluxo de Caixa"** no layout de navegação de `src/app/(app)/layout.tsx`.
7. **Validação:**
   * Executar `npm run test -- src/features/cash-flow` para garantir 100% de cobertura nos testes de pacing e domínio financeiro.
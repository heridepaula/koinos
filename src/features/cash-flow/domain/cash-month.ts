import { monthKeyOfTradeDate, monthRange } from "@/shared/lib/time";
import { B3_DIVIDENDS } from "./constants";
import { fromCents, toCents } from "./money";
import type { CardLine } from "./card-month";
import type { CashEntry, CategoryDef, CategoryGroup, DividendCredit } from "./types";

// O mês a mês do fluxo de caixa (spec §5.2 e §5.3): uma conta pura, refeita a cada leitura desde o
// início do controle. Nada é gravado; um lançamento atrasado refaz a corrente sozinho.

export type CategoryTotal = { key: string; amount: number };

export type CashMonth = {
  month: string;
  /** Antes do mês atual de São Paulo: só ele pode ser coberto pela reserva. */
  closed: boolean;
  /** A sobra do mês anterior (negativa quando o déficit não foi coberto). */
  carryIn: number;
  b3Dividends: number;
  b3Count: number;
  /** Entradas fora do grupo reserva, com os proventos da B3. */
  inflows: number;
  /** Saídas fora do grupo reserva (o reinvestimento entra aqui). */
  outflows: number;
  /** Resgates lançados: da reserva para a conta. */
  reserveIn: number;
  /** O que foi guardado: da conta para a reserva. */
  reserveOut: number;
  /** A cobertura automática do déficit, só em mês fechado. */
  covered: number;
  /** carryIn + inflows − outflows + reserveIn − reserveOut, antes da cobertura. */
  result: number;
  /** result + covered: o que passa para o mês seguinte. */
  carryOut: number;
  reserveBegin: number;
  reserveEnd: number;
  /** Essencial + estilo de vida − os reembolsos que os abatem, piso 0. */
  consumption: number;
  /** Essencial − os reembolsos que o abatem, piso 0. */
  essentialNet: number;
  /** O consumo bruto em categorias de conta fixa. */
  fixedConsumption: number;
  /** Proventos da B3 + o grupo passiva. */
  passive: number;
  /** O grupo investimento (saídas). */
  invested: number;
  /** O gasto das faturas de cartão que fecharam no mês (já dentro das saídas). */
  cardBills: number;
  cardBillsCount: number;
  /** As saídas da conta corrente (Pix e boletos, spec cartões §12), já dentro das saídas. */
  bank: number;
  /** Por categoria (os proventos como `proventos-b3`), do maior para o menor. */
  totals: CategoryTotal[];
};

/** Uma fatura fechada do cartão: entra no mês do fechamento, por categoria (spec cartões §6.1). */
export type CardBillCharge = { closedOn: Date; lines: readonly CardLine[] };

/** Uma saída da conta corrente: conta no dia dela, como um lançamento de saída. */
export type BankOutflow = { date: Date; category: string; amount: number };

/** Uma entrada da conta corrente com categoria (spec cartões §15): conta como lançamento de entrada. */
export type BankInflow = { date: Date; category: string; amount: number };

export type ReplayInput = {
  startMonth: string;
  untilMonth: string;
  currentMonth: string;
  entries: readonly CashEntry[];
  dividends: readonly DividendCredit[];
  categories: ReadonlyMap<string, CategoryDef>;
  reserveStart: number;
  autoCoverDeficit: boolean;
  cardBills?: readonly CardBillCharge[];
  bankOutflows?: readonly BankOutflow[];
  bankInflows?: readonly BankInflow[];
};

/** As somas de um mês, em centavos. */
type Sums = {
  b3: number;
  b3Count: number;
  inflows: number;
  outflows: number;
  reserveIn: number;
  reserveOut: number;
  essential: number;
  lifestyle: number;
  offsetEssential: number;
  offsetLifestyle: number;
  fixed: number;
  passive: number;
  invested: number;
  cardBills: number;
  cardBillsCount: number;
  bank: number;
  totals: Map<string, number>;
};

const emptySums = (): Sums => ({
  b3: 0,
  b3Count: 0,
  inflows: 0,
  outflows: 0,
  reserveIn: 0,
  reserveOut: 0,
  essential: 0,
  lifestyle: 0,
  offsetEssential: 0,
  offsetLifestyle: 0,
  fixed: 0,
  passive: 0,
  invested: 0,
  cardBills: 0,
  cardBillsCount: 0,
  bank: 0,
  totals: new Map(),
});

const addTotal = (sums: Sums, key: string, cents: number) =>
  sums.totals.set(key, (sums.totals.get(key) ?? 0) + cents);

/** Soma um lançamento. Sem a categoria (ou com o sentido trocado), vale pelo sentido gravado. */
function addEntry(sums: Sums, entry: CashEntry, categories: ReadonlyMap<string, CategoryDef>) {
  const cents = toCents(entry.amount);
  const found = categories.get(entry.category);
  const category = found && found.direction === entry.direction ? found : undefined;
  const group: CategoryGroup =
    category?.group ?? (entry.direction === "IN" ? "eventual" : "estilo");
  addTotal(sums, entry.category, cents);
  if (entry.direction === "IN") {
    if (group === "reserva") {
      sums.reserveIn += cents;
      return;
    }
    sums.inflows += cents;
    if (group === "passiva") sums.passive += cents;
    const target = category?.offsets ? categories.get(category.offsets) : undefined;
    if (target?.group === "essencial") sums.offsetEssential += cents;
    else if (target?.group === "estilo") sums.offsetLifestyle += cents;
    return;
  }
  if (group === "reserva") {
    sums.reserveOut += cents;
    return;
  }
  sums.outflows += cents;
  if (group === "investimento") sums.invested += cents;
  if (group === "essencial") sums.essential += cents;
  if (group === "estilo") sums.lifestyle += cents;
  if ((group === "essencial" || group === "estilo") && category?.fixed) sums.fixed += cents;
}

/** Uma linha do cartão é uma saída daquela categoria (pode ser negativa, com estornos). */
function addCardLine(sums: Sums, line: CardLine, categories: ReadonlyMap<string, CategoryDef>) {
  addEntry(sums, cardLineEntry(line), categories);
}

const cardLineEntry = (line: CardLine): CashEntry => ({
  id: "",
  direction: "OUT",
  category: line.category,
  amount: line.amount,
  date: new Date(0),
  description: null,
  recurring: false,
  source: "MANUAL",
  turnoverOf: null,
});

const consumptionOf = (s: Sums) =>
  Math.max(0, s.essential + s.lifestyle - s.offsetEssential - s.offsetLifestyle);

/**
 * O consumo de um conjunto de lançamentos e linhas do cartão, pela mesma conta do replay. O ritmo
 * usa `ceilingSpending` (faturas fechadas e a aberta estimada); as compras por data alimentam só
 * Gastos, o calendário e `cards.purchases`.
 */
export function spendingOf(input: {
  entries: readonly CashEntry[];
  lines: readonly CardLine[];
  categories: ReadonlyMap<string, CategoryDef>;
}): { consumption: number; essentialNet: number; fixed: number } {
  const sums = emptySums();
  for (const entry of input.entries) addEntry(sums, entry, input.categories);
  for (const line of input.lines) addCardLine(sums, line, input.categories);
  return {
    consumption: fromCents(consumptionOf(sums)),
    essentialNet: fromCents(Math.max(0, sums.essential - sums.offsetEssential)),
    fixed: fromCents(sums.fixed),
  };
}

/** Os meses de `startMonth` a `untilMonth`, com a sobra e a reserva passando de um para o outro. */
export function cashFlowMonths(input: ReplayInput): CashMonth[] {
  const months = monthRange(input.startMonth, input.untilMonth);
  const sums = new Map(months.map((month) => [month, emptySums()]));
  for (const credit of input.dividends) {
    const month = sums.get(monthKeyOfTradeDate(credit.paidAt));
    if (!month) continue;
    const cents = toCents(credit.amount);
    month.b3 += cents;
    month.b3Count += 1;
    month.inflows += cents;
    month.passive += cents;
    addTotal(month, B3_DIVIDENDS, cents);
  }
  for (const entry of input.entries) {
    const month = sums.get(monthKeyOfTradeDate(entry.date));
    if (month) addEntry(month, entry, input.categories);
  }
  for (const bill of input.cardBills ?? []) {
    const month = sums.get(monthKeyOfTradeDate(bill.closedOn));
    if (!month) continue;
    month.cardBillsCount += 1;
    for (const line of bill.lines) {
      addCardLine(month, line, input.categories);
      month.cardBills += toCents(line.amount);
    }
  }
  for (const outflow of input.bankOutflows ?? []) {
    const month = sums.get(monthKeyOfTradeDate(outflow.date));
    if (!month) continue;
    addCardLine(month, outflow, input.categories);
    month.bank += toCents(outflow.amount);
  }
  for (const inflow of input.bankInflows ?? []) {
    const month = sums.get(monthKeyOfTradeDate(inflow.date));
    if (!month) continue;
    addEntry(
      month,
      {
        id: "",
        direction: "IN",
        category: inflow.category,
        amount: inflow.amount,
        date: inflow.date,
        description: null,
        recurring: false,
        source: "MANUAL",
        turnoverOf: null,
      },
      input.categories,
    );
  }

  let carry = 0;
  let reserve = toCents(input.reserveStart);
  return months.map((month) => {
    const s = sums.get(month)!;
    const closed = month < input.currentMonth;
    const result = carry + s.inflows - s.outflows + s.reserveIn - s.reserveOut;
    // A cobertura usa o que a reserva tem depois dos movimentos lançados no mês, nunca negativo.
    const available = reserve + s.reserveOut - s.reserveIn;
    const covered =
      closed && input.autoCoverDeficit && result < 0
        ? Math.min(-result, Math.max(0, available))
        : 0;
    const cashMonth: CashMonth = {
      month,
      closed,
      carryIn: fromCents(carry),
      b3Dividends: fromCents(s.b3),
      b3Count: s.b3Count,
      inflows: fromCents(s.inflows),
      outflows: fromCents(s.outflows),
      reserveIn: fromCents(s.reserveIn),
      reserveOut: fromCents(s.reserveOut),
      covered: fromCents(covered),
      result: fromCents(result),
      carryOut: fromCents(result + covered),
      reserveBegin: fromCents(reserve),
      reserveEnd: fromCents(available - covered),
      consumption: fromCents(consumptionOf(s)),
      essentialNet: fromCents(Math.max(0, s.essential - s.offsetEssential)),
      fixedConsumption: fromCents(s.fixed),
      passive: fromCents(s.passive),
      invested: fromCents(s.invested),
      cardBills: fromCents(s.cardBills),
      cardBillsCount: s.cardBillsCount,
      bank: fromCents(s.bank),
      totals: [...s.totals]
        .map(([key, cents]) => ({ key, amount: fromCents(cents) }))
        .sort((a, b) => b.amount - a.amount || a.key.localeCompare(b.key)),
    };
    carry = result + covered;
    reserve = available - covered;
    return cashMonth;
  });
}

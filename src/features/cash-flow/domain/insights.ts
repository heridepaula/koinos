import type { CashMonth, CategoryTotal } from "./cash-month";
import { B3_DIVIDENDS } from "./constants";
import { fromCents, toCents } from "./money";
import type { Pacing } from "./pacing";
import { netInflowsCents } from "./ratios";
import { B3_CATEGORY } from "./categories";
import type { CategoryDef, CategoryGroup, Direction } from "./types";

// As leituras rápidas da tela do fluxo de caixa (spec 2026-11-28-fluxo-de-caixa-redesign §3): o que
// o mês produziu, para onde o dinheiro foi, o semáforo, a tendência e o ralo. Tudo derivado dos
// meses do replay, em centavos inteiros; nada aqui muda o saldo.

/** Os grupos de consumo: o que conta como gasto (investimento e reserva ficam de fora). */
export const CONSUMPTION_GROUPS: readonly CategoryGroup[] = ["essencial", "estilo"];
/** Os grupos de patrimônio: o dinheiro que saiu da conta e continua do dono. */
export const WEALTH_GROUPS: readonly CategoryGroup[] = ["investimento", "reserva"];

/** As entradas do mês sem o reembolso que já abateu o consumo. */
export function netInflows(month: CashMonth): number {
  return fromCents(netInflowsCents(month));
}

/**
 * O que o mês produziu para investir: entradas − consumo. É o número do topo da tela. Aportar uma
 * sobra antiga não o deixa negativo, porque o investimento não é consumo.
 */
export function monthCapacity(month: CashMonth): number {
  return fromCents(netInflowsCents(month) - toCents(month.consumption));
}

/** Capacidade ÷ entradas: quanto do que entrou não foi consumido; nulo sem entrada. */
export function monthSavingsRate(month: CashMonth): number | null {
  const inflows = netInflowsCents(month);
  return inflows > 0 ? (inflows - toCents(month.consumption)) / inflows : null;
}

export type DestinationKey = "consumo" | "parcelas" | "investido" | "reserva" | "sobra";

export type Destination = {
  /** As entradas do mês sem o reembolso que abateu o consumo. */
  inflows: number;
  /** As partes positivas, nesta ordem; a fração é sobre a soma delas. */
  segments: { key: DestinationKey; amount: number; share: number }[];
  /** Quanto o mês gastou e aplicou além do que entrou (saiu do saldo acumulado ou da reserva). */
  shortfall: number;
};

/**
 * Para onde foi o dinheiro que entrou no mês: consumo, investido, guardado na reserva e o que ficou
 * na conta. Um resgate da reserva entra como fonte e aumenta o que ficou. As partes somam as
 * entradas; quando o mês usou mais do que entrou, a diferença fica em `shortfall`.
 *
 * `carried` separa dos gastos as parcelas de compras de meses anteriores (pedido do dono de
 * 2026-11-29): o que o mês gastou de fato fica em "consumo", o que veio assumido fica em "parcelas".
 */
export function destinationSplit(month: CashMonth, carried = 0): Destination {
  const inflows = netInflowsCents(month);
  const total = toCents(month.consumption);
  const parcelas = Math.min(Math.max(0, toCents(carried)), total);
  const consumption = total - parcelas;
  const invested = toCents(month.invested);
  const reserve = toCents(month.reserveOut) - toCents(month.reserveIn);
  const leftover = inflows - total - invested - reserve;
  const parts: { key: DestinationKey; cents: number }[] = [
    { key: "consumo", cents: consumption },
    { key: "parcelas", cents: parcelas },
    { key: "investido", cents: invested },
    { key: "reserva", cents: Math.max(0, reserve) },
    { key: "sobra", cents: Math.max(0, leftover) },
  ];
  const visible = parts.filter((part) => part.cents > 0);
  const base = visible.reduce((sum, part) => sum + part.cents, 0);
  return {
    inflows: fromCents(inflows),
    segments: visible.map((part) => ({
      key: part.key,
      amount: fromCents(part.cents),
      share: part.cents / base,
    })),
    shortfall: fromCents(Math.max(0, -leftover)),
  };
}

export type IncomeKey = "saldo" | "trabalho" | "passiva" | "reembolso" | "eventual" | "reserva";

export type IncomeSplit = {
  /** As entradas do mês e o que veio da reserva (o resgate menos o que foi guardado, se positivo). */
  total: number;
  segments: { key: IncomeKey; amount: number; share: number }[];
};

/**
 * De onde veio o dinheiro do mês (pedido do dono de 2026-11-29): as entradas por grupo (trabalho,
 * renda passiva com os proventos da B3, reembolsos e eventuais) e o que saiu da reserva para a conta.
 * O total é a mesma base das saídas de `destinationSplit`: as duas linhas ficam na mesma escala.
 */
export function incomeSplit(
  month: CashMonth,
  categories: ReadonlyMap<string, CategoryDef>,
): IncomeSplit {
  const cents = new Map<IncomeKey, number>();
  for (const total of month.totals) {
    const category = total.key === B3_DIVIDENDS ? B3_CATEGORY : categories.get(total.key);
    if (category?.direction !== "IN" || category.group === "reserva") continue;
    const key: IncomeKey =
      category.group === "trabalho" ||
      category.group === "passiva" ||
      category.group === "reembolso"
        ? category.group
        : "eventual";
    cents.set(key, (cents.get(key) ?? 0) + toCents(total.amount));
  }
  // O que não tem categoria conhecida também é entrada: entra em eventuais, e a soma fecha.
  const known = [...cents.values()].reduce((sum, value) => sum + value, 0);
  const missing = netInflowsCents(month) - known;
  if (missing > 0) cents.set("eventual", (cents.get("eventual") ?? 0) + missing);
  // A sobra que veio do mês anterior (o "manter como saldo" da virada) também é dinheiro do mês.
  const carried = toCents(month.carryIn);
  if (carried > 0) cents.set("saldo", carried);
  const fromReserve = toCents(month.reserveIn) - toCents(month.reserveOut);
  if (fromReserve > 0) cents.set("reserva", fromReserve);
  const order: IncomeKey[] = ["saldo", "trabalho", "passiva", "reembolso", "eventual", "reserva"];
  const parts = order
    .map((key) => ({ key, cents: cents.get(key) ?? 0 }))
    .filter((p) => p.cents > 0);
  const base = parts.reduce((sum, part) => sum + part.cents, 0);
  return {
    total: fromCents(base),
    segments: parts.map((part) => ({
      key: part.key,
      amount: fromCents(part.cents),
      share: part.cents / base,
    })),
  };
}

export type HealthTone = "gain" | "warn" | "loss";

/**
 * O semáforo do mês. O teto é o dos proventos (spec 2026-12-01). Com teto no mês atual, manda o ritmo. Sem ele, manda a capacidade: negativa
 * num mês fechado é vermelho; no mês aberto é atenção, porque a renda pode ainda não ter caído.
 */
export function monthHealth(input: {
  capacity: number;
  closed: boolean;
  pacing: Pacing | null;
  budgetUse: number | null;
}): { tone: HealthTone; label: string } {
  const { capacity, closed, pacing, budgetUse } = input;
  if (pacing?.status === "EXCEEDED") return { tone: "loss", label: "Teto estourado" };
  if (pacing?.status === "WARNING") return { tone: "warn", label: "Gastos acima do ritmo" };
  if (capacity < 0) {
    return closed
      ? { tone: "loss", label: "Gastou mais do que entrou" }
      : { tone: "warn", label: "Até agora, gastou mais do que entrou" };
  }
  if (closed && budgetUse !== null && budgetUse > 1) {
    return { tone: "warn", label: "Passou dos proventos" };
  }
  if (pacing) return { tone: "gain", label: "Gastos no ritmo" };
  return { tone: "gain", label: closed ? "Entrou mais do que gastou" : "No verde até agora" };
}

export type HistoryPoint = {
  month: string;
  closed: boolean;
  inflows: number;
  consumption: number;
  fixed: number;
  invested: number;
  passive: number;
  capacity: number;
  savingsRate: number | null;
  /** Por categoria, do maior para o menor (os proventos como `proventos-b3`). */
  totals: CategoryTotal[];
};

/** A série dos últimos `size` meses até o mês visto (inclusive), do mais velho ao mais novo. */
export function cashFlowHistory(
  months: readonly CashMonth[],
  untilMonth: string,
  size = 12,
): HistoryPoint[] {
  return months
    .filter((month) => month.month <= untilMonth)
    .toSorted((a, b) => a.month.localeCompare(b.month))
    .slice(-size)
    .map((month) => ({
      month: month.month,
      closed: month.closed,
      inflows: netInflows(month),
      consumption: month.consumption,
      fixed: Math.min(month.fixedConsumption, month.consumption),
      invested: month.invested,
      passive: month.passive,
      capacity: monthCapacity(month),
      savingsRate: monthSavingsRate(month),
      totals: month.totals,
    }));
}

const amountOf = (totals: readonly CategoryTotal[] | undefined, key: string) =>
  toCents(totals?.find((total) => total.key === key)?.amount ?? 0);

export type CategoryDelta = {
  key: string;
  amount: number;
  /** O valor do mês anterior; nulo quando não há mês anterior no controle. */
  previous: number | null;
  delta: number | null;
};

/**
 * As categorias de `groups` no mês visto, do maior para o menor, com a variação contra o mês
 * anterior. Uma categoria que só existiu no mês anterior não aparece: a lista é do mês.
 */
export function categoryDeltas(input: {
  current: readonly CategoryTotal[];
  previous: readonly CategoryTotal[] | null;
  categories: ReadonlyMap<string, CategoryDef>;
  groups: readonly CategoryGroup[];
  /** As saídas (padrão) ou as entradas; nas entradas, os proventos da B3 entram como categoria. */
  direction?: Direction;
}): CategoryDelta[] {
  const { current, previous, categories, groups } = input;
  const direction = input.direction ?? "OUT";
  const categoryOf = (key: string) => (key === B3_DIVIDENDS ? B3_CATEGORY : categories.get(key));
  return current
    .filter((total) => {
      const category = categoryOf(total.key);
      return (
        category?.direction === direction && groups.includes(category.group) && total.amount !== 0
      );
    })
    .map((total) => {
      const now = toCents(total.amount);
      const before = previous === null ? null : amountOf(previous, total.key);
      return {
        key: total.key,
        amount: fromCents(now),
        previous: before === null ? null : fromCents(before),
        delta: before === null ? null : fromCents(now - before),
      };
    })
    .toSorted((a, b) => b.amount - a.amount);
}

/** O ralo só aparece com uma alta de pelo menos R$ 100 e 25% sobre a média. */
export const LEAK_MIN_INCREASE = 100;
export const LEAK_MIN_RATIO = 1.25;
/** Quantos meses anteriores formam a média do ralo. */
export const LEAK_WINDOW = 3;

export type Leak = {
  key: string;
  amount: number;
  average: number;
  increase: number;
  months: number;
};

/**
 * O ralo do mês: a categoria de consumo que mais subiu contra a média dos até 3 meses anteriores do
 * controle. Nulo sem mês anterior ou sem uma alta que passe dos limites.
 */
export function topLeak(input: {
  history: readonly HistoryPoint[];
  categories: ReadonlyMap<string, CategoryDef>;
}): Leak | null {
  const { history, categories } = input;
  const viewed = history.at(-1);
  const before = history.slice(0, -1).slice(-LEAK_WINDOW);
  if (!viewed || before.length === 0) return null;
  let best: Leak | null = null;
  for (const row of categoryDeltas({
    current: viewed.totals,
    previous: null,
    categories,
    groups: CONSUMPTION_GROUPS,
  })) {
    const now = toCents(row.amount);
    const average =
      before.reduce((sum, point) => sum + amountOf(point.totals, row.key), 0) / before.length;
    const increase = now - average;
    if (increase < toCents(LEAK_MIN_INCREASE) || now < average * LEAK_MIN_RATIO) continue;
    if (best === null || increase > toCents(best.increase)) {
      best = {
        key: row.key,
        amount: fromCents(now),
        average: fromCents(Math.round(average)),
        increase: fromCents(Math.round(increase)),
        months: before.length,
      };
    }
  }
  return best;
}

export type Variability = {
  /** A parte fixa do consumo nos meses fechados; nula sem consumo. */
  fixedShare: number | null;
  /** A média mensal do consumo variável nos meses fechados. */
  variableAverage: number;
  /** O desvio-padrão do consumo variável; nulo com menos de 2 meses fechados. */
  variableSpread: number | null;
  months: number;
};

/** Quanto do consumo é fixo e quanto o variável oscila, só nos meses fechados da série. */
export function variability(history: readonly HistoryPoint[]): Variability {
  const closed = history.filter((point) => point.closed);
  const consumption = closed.reduce((sum, point) => sum + toCents(point.consumption), 0);
  const fixed = closed.reduce((sum, point) => sum + toCents(point.fixed), 0);
  const variable = closed.map((point) => toCents(point.consumption) - toCents(point.fixed));
  const average =
    variable.length > 0 ? variable.reduce((sum, value) => sum + value, 0) / variable.length : 0;
  const spread =
    variable.length >= 2
      ? Math.sqrt(
          variable.reduce((sum, value) => sum + (value - average) ** 2, 0) / variable.length,
        )
      : null;
  return {
    fixedShare: consumption > 0 ? fixed / consumption : null,
    variableAverage: fromCents(Math.round(average)),
    variableSpread: spread === null ? null : fromCents(Math.round(spread)),
    months: closed.length,
  };
}

/** Um valor por mês de uma categoria na série (zero onde não houve). */
export function categorySeries(
  history: readonly HistoryPoint[],
  key: string,
): { month: string; amount: number }[] {
  return history.map((point) => ({
    month: point.month,
    amount: fromCents(amountOf(point.totals, key)),
  }));
}

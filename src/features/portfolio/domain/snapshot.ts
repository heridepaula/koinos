import { assetClassOf, isQuoteStale, marketSession, type AssetClass } from "@/features/market-data";
import {
  aportePriorities,
  classifyRisk,
  CURRENT_ENGINE,
  ENGINE_VERSIONS,
  stockPriorities,
  type CascadeAsset,
  type StockBuyAsset,
} from "@/features/smart-buy";
import {
  calculatedCeiling,
  ceilingCheck,
  effectiveWeights,
  isSuspiciousCeiling,
  marginToCeiling,
  suggestCategory,
  type CalculatedCeiling,
  type CeilingCheck,
} from "@/features/strategy";
import { monthlyContributions, replayLedger, type DividendEntry } from "@/features/transactions";
import { byClass, type ClassFilter } from "@/shared/lib/class-filter";
import { addMonths, currentMonthKey, monthRange } from "@/shared/lib/time";
import { buildAlerts } from "./alerts";
import { dayMovers } from "./day-movers";
import { allocationByAsset, allocationByCategory } from "./allocation";
import { closedPositions, type ClosedLedgerEntry } from "./closed-positions";
import { adjustedResult, dividendPace, dividendsByTicker } from "./dividends";
import type {
  ClosedPositionRow,
  PortfolioSnapshot,
  PortfolioSummary,
  PositionRow,
  PriceInfo,
  StrategyRow,
  TargetConfig,
} from "./types";

const DAY_MS = 86_400_000;
const DIVIDEND_RECENCY_MS = 62 * DAY_MS;
/** Proventos buscados há mais que isso não valem para o freio: uma queda do Yahoo não suspende FII. */
const DIVIDENDS_FRESH_DAYS = 10;
const CONTRIBUTION_MONTHS = 24;

export type SnapshotInput = {
  now: Date;
  transactions: readonly ClosedLedgerEntry[];
  targets: readonly TargetConfig[];
  /** Proventos recebidos: só afetam o resultado ajustado, não a cascata nem a renda estimada. */
  dividends: readonly DividendEntry[];
  prices: ReadonlyMap<string, PriceInfo>;
  /** Classe de cada ticker pelo catálogo; o que faltar sai pelo código (spec ações, §4). */
  classes: ReadonlyMap<string, AssetClass | null>;
  /** Visão do snapshot (spec etapa 2): decide a estratégia de `strategy` e os alertas. Padrão: Geral. */
  view?: ClassFilter;
  /**
   * NTN-B real em fração (mediana de 60 pregões; 7,675% = 0,07675), só informativa: alimenta o aviso
   * de divergência do teto (spec divergencia-teto). Null ou ausente: sem aviso. Não entra na cascata.
   */
  ntnbRealRate?: number | null;
};

/**
 * A entrada do snapshot só com a classe pedida (spec etapa 2 das ações, §5). Cada classe tem a sua
 * Carteira Alvo: na visão Ações, só os alvos de ações.
 */
/** A variação do dia sobre o valor de ontem (o de hoje menos a variação); null sem base. */
const changeOver = (change: number, value: number) =>
  value - change > 0 ? change / (value - change) : null;

export function scopeToClass(input: SnapshotInput, filter: ClassFilter): SnapshotInput {
  if (filter === "TODOS") return input;
  // A mesma regra do buildSnapshot: o que faltar no mapa sai pelo código.
  const classOf = (ticker: string) =>
    input.classes.has(ticker) ? (input.classes.get(ticker) ?? null) : assetClassOf(ticker, null);
  return {
    ...input,
    transactions: byClass(input.transactions, classOf, filter),
    dividends: byClass(input.dividends, classOf, filter),
    targets: byClass(input.targets, classOf, filter),
    view: filter,
  };
}

export function buildSnapshot({
  now,
  transactions,
  targets,
  dividends,
  prices,
  classes,
  view = "TODOS",
  ntnbRealRate = null,
}: SnapshotInput): PortfolioSnapshot {
  const { positions } = replayLedger(transactions);
  const classOf = (ticker: string): AssetClass | null =>
    classes.has(ticker) ? (classes.get(ticker) ?? null) : assetClassOf(ticker, null);
  // A cascata é só de FIIs e as ações têm o motor próprio (stockSmartBuy); cada classe tem a sua
  // Carteira Alvo.
  const isStock = (ticker: string) => classOf(ticker) === "ACAO";
  const received = dividendsByTicker(dividends);
  const open = positions.filter((position) => position.quantity > 0);
  const openByTicker = new Map(open.map((position) => [position.ticker, position]));
  const targetByTicker = new Map(targets.map((target) => [target.ticker, target]));

  const priceOf = (ticker: string) => prices.get(ticker)?.price ?? null;
  const valueOf = (ticker: string) => {
    const position = openByTicker.get(ticker);
    if (!position) return 0;
    return position.quantity * (priceOf(ticker) ?? position.averagePrice);
  };

  type StrategyClass = "FII" | "ACAO";
  const classKey = (ticker: string): StrategyClass => (isStock(ticker) ? "ACAO" : "FII");

  // Estratégia de uma classe: os membros, os pesos que fecham 100% dentro dela e o valor. As duas
  // classes reescalam as % e avisam quando a soma não fecha (spec tabelas-unificadas, §3.3).
  const strategyOf = (cls: StrategyClass) => {
    const members = targets.filter(
      (target) => target.inStrategy && classKey(target.ticker) === cls,
    );
    const { weights, sumOfSuggested, warning } = effectiveWeights(
      members.map((member) => ({
        ticker: member.ticker,
        suggestedPercent: member.suggestedPercent,
      })),
    );
    const value = members.reduce((sum, member) => sum + valueOf(member.ticker), 0);
    return {
      members,
      weights,
      sumOfSuggested,
      weightsWarning: warning,
      strategyValue: value,
      weightOf: (ticker: string) => (value > 0 ? valueOf(ticker) / value : 0),
    };
  };
  const strategies = { FII: strategyOf("FII"), ACAO: strategyOf("ACAO") } as const;

  // Entrada do motor 3.0: P/VP e perfil do FII (usebolsai, cron das 2h), proventos (Yahoo) e os
  // baldes de risco. Sem dado, cada tensor fica neutro.
  // Os proventos só valem quando a busca é recente (spec koinos-3-1, §4.2).
  const isDividendsFresh = (info: PriceInfo | undefined) =>
    info?.dividendsFetchedAt != null &&
    now.getTime() - info.dividendsFetchedAt.getTime() <= DIVIDENDS_FRESH_DAYS * DAY_MS;
  const toCascadeAsset = (
    member: (typeof strategies.FII.members)[number],
    weights: Map<string, number>,
  ): CascadeAsset => {
    const position = openByTicker.get(member.ticker);
    const info = prices.get(member.ticker);
    const fii = info?.fii ?? null;
    const { macro, sector } = classifyRisk({
      fundType: fii?.fundType ?? null,
      segment: fii?.segment ?? null,
      paperPct: fii?.paperPct ?? null,
      realEstatePct: fii?.realEstatePct ?? null,
      category: member.category,
    });
    // Dias desde o último provento (só conta com proventos recentes, ver isDividendsFresh).
    const dividendsFresh = isDividendsFresh(info);
    const daysSinceLastDividend =
      info?.lastDividend && dividendsFresh
        ? Math.floor((now.getTime() - info.lastDividend.exDate.getTime()) / DAY_MS)
        : null;
    return {
      ticker: member.ticker,
      rank: member.rank,
      ceiling: member.ceilingPrice,
      weight: weights.get(member.ticker) ?? 0,
      price: priceOf(member.ticker),
      quantity: position?.quantity ?? 0,
      averagePrice: position?.averagePrice ?? null,
      priceToBook: info?.priceToBook ?? null,
      lastDividend: info?.lastDividend?.amount ?? null,
      dividends12m: info?.dividends12m ?? null,
      dividendPayments12m: info?.dividendPayments12m ?? null,
      daysSinceLastDividend,
      vacancy: fii?.vacancyPct != null ? fii.vacancyPct / 100 : null,
      macro,
      sector,
      // Viés da casa de análise: Aguardar tira o FII deste aporte (spec tabelas-unificadas, §3.1).
      bias: member.bias ?? null,
    };
  };
  const cascadeInput = strategies.FII.members.map((member) =>
    toCascadeAsset(member, strategies.FII.weights),
  );
  // Aviso de divergência do teto: só FIIs da estratégia (têm a macro calculada), com proventos
  // recentes e a taxa da NTN-B. Papel soma o IPCA assumido; as demais classes, não. Só informativo.
  const cascadeByTicker = new Map(cascadeInput.map((asset) => [asset.ticker, asset]));
  const ceilingInputOf = (ticker: string) => {
    const asset = cascadeByTicker.get(ticker);
    if (!asset) return null;
    return {
      income12m: isDividendsFresh(prices.get(ticker)) ? asset.dividends12m : null,
      paper: asset.macro === "Papel",
      ntnbRealRate,
    };
  };
  const ceilingCheckOf = (ticker: string, ceiling: number | null): CeilingCheck | null => {
    const input = ceilingInputOf(ticker);
    return input ? ceilingCheck({ ceiling, ...input }) : null;
  };
  /** O teto calculado sempre que há dado, dentro ou fora do limite (a página do ativo o mostra). */
  const calculatedCeilingOf = (ticker: string): CalculatedCeiling | null => {
    const input = ceilingInputOf(ticker);
    return input ? calculatedCeiling(input) : null;
  };
  // Smart Buy de ações (spec smart-buy-acoes, §3): os membros da estratégia de ações com o peso
  // efetivo, reescalado para 100% como nos FIIs (spec tabelas-unificadas, §3.3). Na ordem das
  // linhas (rank, ticker): o motor lista os de fora na ordem da entrada.
  const stockBuyInput: StockBuyAsset[] = strategies.ACAO.members
    .map((member) => ({
      ticker: member.ticker,
      rank: member.rank,
      ceiling: member.ceilingPrice,
      price: priceOf(member.ticker),
      quantity: openByTicker.get(member.ticker)?.quantity ?? 0,
      weight: strategies.ACAO.weights.get(member.ticker) ?? 0,
      bias: member.bias ?? null,
      // Só para o impacto do aporte (spec impacto-do-aporte); o motor não lê.
      averagePrice: openByTicker.get(member.ticker)?.averagePrice ?? null,
      lastDividend: prices.get(member.ticker)?.lastDividend?.amount ?? null,
      dividends12m: prices.get(member.ticker)?.dividends12m ?? null,
    }))
    .sort(
      (a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.ticker.localeCompare(b.ticker),
    );
  // Patrimônio de cada classe, para repartir o aporte entre elas.
  const classValues = { FII: 0, ACAO: 0 };
  for (const position of open) classValues[classKey(position.ticker)] += valueOf(position.ticker);
  // A coluna Prioridade: a fila da cascata nos FIIs e a do motor de ações nas ações, pela versão
  // atual do motor (spec koinos-3-1, §3).
  const engine = ENGINE_VERSIONS[CURRENT_ENGINE];
  const priorities = new Map([
    ...aportePriorities(cascadeInput, engine),
    ...stockPriorities(stockBuyInput, engine),
  ]);

  // Resumo.
  const patrimony = open.reduce((sum, position) => sum + valueOf(position.ticker), 0);
  const invested = open.reduce((sum, position) => sum + position.totalCost, 0);
  let dayChange = 0;
  const classDayChange = { FII: 0, ACAO: 0 };
  let dyWeighted = 0;
  let dyBase = 0;
  let monthlyIncome = 0;
  for (const position of open) {
    const info = prices.get(position.ticker);
    const value = valueOf(position.ticker);
    if (info?.changePercent != null && info.price !== null) {
      const change = value - value / (1 + info.changePercent);
      dayChange += change;
      classDayChange[classKey(position.ticker)] += change;
    }
    if (info?.dy12m != null) {
      dyWeighted += value * info.dy12m;
      dyBase += value;
    }
    if (
      info?.lastDividend &&
      now.getTime() - info.lastDividend.exDate.getTime() <= DIVIDEND_RECENCY_MS
    ) {
      monthlyIncome += position.quantity * info.lastDividend.amount;
    }
  }
  // Resultado ajustado da carteira: inclui os proventos de todos os FIIs, abertos ou encerrados.
  const realizedPnL = positions.reduce((sum, position) => sum + position.realizedPnL, 0);
  const dividendsReceived = [...received.values()].reduce((sum, value) => sum + value, 0);
  const portfolioAdjusted = adjustedResult(patrimony - invested, dividendsReceived, realizedPnL);
  const pace = dividendPace(now, dividends);
  const summary: PortfolioSummary = {
    patrimony,
    invested,
    pnl: patrimony - invested,
    pnlPct: invested > 0 ? (patrimony - invested) / invested : null,
    realizedPnL,
    dividendsReceived,
    dividendPace: pace,
    pnlWithDividends: portfolioAdjusted.withDividends,
    totalResult: portfolioAdjusted.total,
    dayChange,
    dayChangePct: changeOver(dayChange, patrimony),
    dayChangeByClass:
      view === "TODOS" && classValues.FII > 0 && classValues.ACAO > 0
        ? {
            FII: {
              value: classDayChange.FII,
              pct: changeOver(classDayChange.FII, classValues.FII),
            },
            ACAO: {
              value: classDayChange.ACAO,
              pct: changeOver(classDayChange.ACAO, classValues.ACAO),
            },
          }
        : null,
    dy12m: dyBase > 0 ? dyWeighted / dyBase : null,
    monthlyIncome,
    yieldOnCost: invested > 0 ? (monthlyIncome * 12) / invested : null,
    incomeVsAverage:
      monthlyIncome > 0 && pace.monthlyAverage12m > 0
        ? monthlyIncome / pace.monthlyAverage12m - 1
        : null,
    positionsCount: open.length,
  };

  // Tabela de posições.
  const positionRows: PositionRow[] = open
    .map((position) => {
      const info = prices.get(position.ticker);
      const target = targetByTicker.get(position.ticker);
      const price = info?.price ?? null;
      const value = valueOf(position.ticker);
      const stock = isStock(position.ticker);
      const strategy = strategies[classKey(position.ticker)];
      const inStrategy = target?.inStrategy ?? false;
      const pnl = value - position.totalCost;
      const dividendsOf = received.get(position.ticker) ?? 0;
      const adjusted = adjustedResult(pnl, dividendsOf, position.realizedPnL);
      return {
        ticker: position.ticker,
        assetClass: classOf(position.ticker),
        name: info?.name ?? null,
        logoUrl: info?.logoUrl ?? null,
        // A categoria da ação é sempre Ação (a classe); a do FII vem da Carteira Alvo.
        category: stock ? "ACAO" : (target?.category ?? null),
        quantity: position.quantity,
        averagePrice: position.averagePrice,
        totalCost: position.totalCost,
        price,
        currentValue: value,
        pnl,
        pnlPct: position.totalCost > 0 ? (value - position.totalCost) / position.totalCost : null,
        dividends: dividendsOf,
        pnlWithDividends: adjusted.withDividends,
        totalResult: adjusted.total,
        realizedPnL: position.realizedPnL,
        changePercent: info?.changePercent ?? null,
        dy12m: info?.dy12m ?? null,
        portfolioWeight: patrimony > 0 ? value / patrimony : 0,
        inStrategy,
        rank: target?.rank ?? null,
        ceilingPrice: target?.ceilingPrice ?? null,
        marginToCeiling: marginToCeiling(target?.ceilingPrice ?? null, price),
        suspiciousCeiling: isSuspiciousCeiling(target?.ceilingPrice ?? null, price),
        strategyWeight: inStrategy ? strategy.weightOf(position.ticker) : null,
        targetWeight: inStrategy ? (strategy.weights.get(position.ticker) ?? 0) : null,
        priority: inStrategy ? (priorities.get(position.ticker) ?? null) : null,
      };
    })
    .sort((a, b) => b.currentValue - a.currentValue);

  // Carteira Alvo: tudo o que está em carteira ou configurado, por classe, menos o que o dono
  // removeu (`hidden`, mesmo em carteira). As cotações vencidas contam todos os ativos.
  const quoteTickers = [
    ...new Set([...open.map((p) => p.ticker), ...targets.map((t) => t.ticker)]),
  ];
  const rowsOf = (cls: StrategyClass): StrategyRow[] => {
    const strategy = strategies[cls];
    return quoteTickers
      .filter((ticker) => classKey(ticker) === cls && !targetByTicker.get(ticker)?.hidden)
      .map((ticker) => {
        const target = targetByTicker.get(ticker);
        const info = prices.get(ticker);
        const price = info?.price ?? null;
        const inStrategy = target?.inStrategy ?? false;
        return {
          ticker,
          name: info?.name ?? null,
          logoUrl: info?.logoUrl ?? null,
          configured: Boolean(target),
          held: openByTicker.has(ticker),
          quantity: openByTicker.get(ticker)?.quantity ?? 0,
          inStrategy,
          rank: target?.rank ?? null,
          ceilingPrice: target?.ceilingPrice ?? null,
          suggestedPercent: target?.suggestedPercent ?? null,
          category: cls === "ACAO" ? "ACAO" : (target?.category ?? null),
          bias: target?.bias ?? null,
          suggestedCategory: cls === "ACAO" ? "ACAO" : suggestCategory(info?.subType ?? null),
          price,
          marginToCeiling: marginToCeiling(target?.ceilingPrice ?? null, price),
          suspiciousCeiling: isSuspiciousCeiling(target?.ceilingPrice ?? null, price),
          ceilingCheck:
            cls === "FII" && inStrategy
              ? ceilingCheckOf(ticker, target?.ceilingPrice ?? null)
              : null,
          calculatedCeiling: cls === "FII" && inStrategy ? calculatedCeilingOf(ticker) : null,
          strategyWeight: inStrategy ? strategy.weightOf(ticker) : null,
          targetWeight: inStrategy ? (strategy.weights.get(ticker) ?? 0) : null,
          priority: inStrategy ? (priorities.get(ticker) ?? null) : null,
        };
      })
      .sort(
        (a, b) =>
          Number(b.inStrategy) - Number(a.inStrategy) ||
          (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
          a.ticker.localeCompare(b.ticker),
      );
  };
  const viewClass: StrategyClass = view === "ACAO" ? "ACAO" : "FII";
  const alertClasses: StrategyClass[] = view === "TODOS" ? ["FII", "ACAO"] : [viewClass];
  const rowsByClass = { FII: rowsOf("FII"), ACAO: rowsOf("ACAO") };

  // Encerradas: as posições zeradas e os FIIs que só aparecem pelos proventos (sem lançamento),
  // para o total de proventos do resumo fechar com a soma das linhas das duas tabelas.
  const ledgerTickers = new Set(positions.map((position) => position.ticker));
  const timeOf = (date: Date | null) => date?.getTime() ?? 0;
  const closed: ClosedPositionRow[] = [
    ...closedPositions(transactions, classes).map((position) => {
      const dividendsOf = received.get(position.ticker) ?? 0;
      return {
        ticker: position.ticker,
        assetClass: classOf(position.ticker),
        realizedPnL: position.realizedPnL,
        dividends: dividendsOf,
        // Posição zerada: não há resultado de cotação, só vendas e proventos.
        totalResult: adjustedResult(0, dividendsOf, position.realizedPnL).total,
        closedAt: position.closedAt,
      };
    }),
    ...[...received]
      .filter(([ticker]) => !ledgerTickers.has(ticker))
      .map(([ticker, amount]) => ({
        ticker,
        assetClass: classOf(ticker),
        realizedPnL: 0,
        dividends: amount,
        totalResult: adjustedResult(0, amount, 0).total,
        closedAt: null,
      })),
  ].sort((a, b) => timeOf(b.closedAt) - timeOf(a.closedAt) || a.ticker.localeCompare(b.ticker));

  const nowMonth = currentMonthKey(now);
  const fetchedTimes = quoteTickers
    .map((ticker) => prices.get(ticker)?.quoteFetchedAt?.getTime())
    .filter((time): time is number => time !== undefined);
  const lastFetchedAt = fetchedTimes.length > 0 ? new Date(Math.max(...fetchedTimes)) : null;

  return {
    summary,
    positions: positionRows,
    dayMovers: dayMovers(positionRows),
    closed,
    strategy: {
      rows: rowsByClass[viewClass],
      strategyValue: strategies[viewClass].strategyValue,
      sumOfSuggested: strategies[viewClass].sumOfSuggested,
      weightsWarning: strategies[viewClass].weightsWarning,
    },
    cascadeInput,
    stockBuyInput,
    stockMeta: rowsByClass.ACAO.map((row) => ({
      ticker: row.ticker,
      name: row.name,
      logoUrl: row.logoUrl,
    })),
    classValues,
    allocation: {
      byCategory: allocationByCategory(positionRows),
      byAsset: allocationByAsset(positionRows),
    },
    contributions: monthlyContributions(
      transactions,
      monthRange(addMonths(nowMonth, -(CONTRIBUTION_MONTHS - 1)), nowMonth),
    ),
    alerts: buildAlerts({
      positions: positionRows,
      strategies: alertClasses.map((cls) => ({
        rows: rowsByClass[cls],
        weightsWarning: strategies[cls].weightsWarning,
        tag: cls === "ACAO" && view === "TODOS" ? { id: "acoes", label: "ações" } : null,
        receivesAporte: cls === "FII",
      })),
    }),
    quotes: {
      staleCount: quoteTickers.filter((ticker) =>
        isQuoteStale(prices.get(ticker)?.quoteFetchedAt, now),
      ).length,
      lastFetchedAt,
      market: marketSession(now, lastFetchedAt),
    },
  };
}

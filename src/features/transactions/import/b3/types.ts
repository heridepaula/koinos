import type { AssetClass } from "@/features/market-data";
import type {
  DividendEntry,
  DividendKind,
  LedgerEntry,
  PriceSource,
  TransactionKind,
  TransactionSource,
  TransactionType,
} from "../../domain/types";
import type { RowError } from "../parse-planilha";

export type B3FileKind = "NEGOCIACAO" | "MOVIMENTACAO" | "EVENTOS" | "PLANILHA";

/** Uma linha do extrato de Negociação (já com o código normal no lugar do fracionário). */
export type B3Trade = {
  row: number;
  date: Date;
  type: TransactionType;
  ticker: string;
  quantity: number;
  unitPrice: number;
};

export type NegociacaoData = {
  trades: B3Trade[];
  /** Linhas fora do mercado à vista (opções, termo...). */
  otherMarkets: number;
  rowErrors: RowError[];
  firstDate: Date | null;
  lastDate: Date | null;
};

/** Uma linha do extrato de Movimentação, sem interpretação. */
export type MovementRow = {
  row: number;
  credit: boolean;
  date: Date;
  /** Tipo da movimentação, como a B3 escreve (ex.: "Recibo de Subscrição"). */
  kind: string;
  /** Código do produto (antes de " - "), ex.: SNCI13 ou "Tesouro Selic 2027". */
  code: string;
  /** Nome do produto (depois do primeiro " - "), ex.: "SUNO RECEBÍVEIS IMOBILIÁRIOS FDO DE INV IMOB". */
  name?: string | null;
  quantity: number | null;
  unitPrice: number | null;
  value: number | null;
};

export type MovimentacaoData = {
  rows: MovementRow[];
  rowErrors: RowError[];
  firstDate: Date | null;
  lastDate: Date | null;
};

/** Uma linha do extrato de Eventos ("Proventos a Receber"), sem interpretação. */
export type EventoRow = {
  row: number;
  /** Código do produto (antes de " - "), ex.: BTLG11 ou PETR4. */
  code: string;
  /** Tipo do evento, como a B3 escreve (ex.: "RENDIMENTO", "Reembolso - DIVIDENDO"). */
  eventType: string;
  /** Previsão de pagamento; null quando a B3 ainda não informou ("-"). */
  payDate: Date | null;
  quantity: number | null;
  unitPrice: number | null;
  value: number | null;
};

export type EventosData = { rows: EventoRow[]; rowErrors: RowError[] };

/** Tipo do ativo no catálogo da brapi; null quando o código não está no catálogo. */
export type AssetTypeInfo = { type: string | null; subType: string | null };

/** Lançamento atual da carteira, como o plano precisa enxergar. */
export type ExistingTransaction = LedgerEntry & {
  source: TransactionSource;
  kind: TransactionKind;
  priceSource: PriceSource | null;
  relatedTicker: string | null;
  notes: string | null;
};

/** Provento gravado, como a diferença da atualização precisa enxergar. */
export type ExistingDividend = DividendEntry & { id: string };

/** Lançamento que o plano manda gravar (sempre com `source: "B3"`). */
export type PlannedTransaction = {
  ticker: string;
  type: TransactionType;
  quantity: number;
  unitPrice: number;
  fees: number;
  date: Date;
  kind: TransactionKind;
  priceSource: PriceSource | null;
  relatedTicker: string | null;
  notes: string | null;
};

export type B3ImportAnswers = {
  /**
   * Preço por pendência (`sub:…`, `prev:…`, o custo da bonificação, `bon:…`, que aceita 0, e os
   * valores de uma incorporação, `incv:…` e `incc:…`, com o resto do id da conversão).
   */
  prices?: Readonly<Record<string, number>>;
  /** Pendências cujo preço é uma estimativa (carga feita pelo script). */
  estimated?: readonly string[];
  /** Origem de cada conversão (`conv:…`): o ticker de origem ou "NONE" (não é conversão). */
  conversions?: Readonly<Record<string, string>>;
  /** FIIs que ficam de fora: o que já existe deles continua como está. */
  exclude?: readonly string[];
};

export type PendingItem =
  | {
      id: string;
      type: "PRECO_SUBSCRICAO";
      ticker: string;
      date: Date;
      quantity: number;
      price: number | null;
      priceSource: PriceSource | null;
    }
  | {
      id: string;
      type: "POSICAO_ANTERIOR";
      ticker: string;
      date: Date;
      quantity: number;
      price: number | null;
      priceSource: PriceSource | null;
    }
  | {
      id: string;
      /** Custo atribuído por ação de uma bonificação (spec ações etapa 1, §5.4). Aceita 0. */
      type: "CUSTO_BONIFICACAO";
      ticker: string;
      /** Dia do evento (a linha "Bonificação em Ativos"). */
      date: Date;
      /** Ações creditadas, mais as que voltaram a mais do aluguel. */
      quantity: number;
      price: number | null;
      priceSource: PriceSource | null;
    }
  | {
      id: string;
      type: "CONVERSAO";
      ticker: string;
      date: Date;
      quantity: number;
      /** Origem respondida (ou "NONE"); null enquanto ninguém confirmou. */
      source: string | null;
      suggestion: string | null;
      candidates: string[];
      /**
       * Valor de alienação por cota da origem e custo por cota do destino, do fato relevante
       * (`incv:…` e `incc:…`, opcionais e sempre juntos). Com eles, a saída da origem realiza o
       * resultado; sem eles, o custo da origem passa inteiro ao destino. null sem resposta.
       */
      salePrice: number | null;
      costPrice: number | null;
    };

export type TickerStatus = "OK" | "PENDENTE" | "FORA";

export type TickerPlan = {
  ticker: string;
  /** FII ou ação (spec ações etapa 1, §4). */
  assetClass: AssetClass;
  /** FIIs ligados por incorporação entram ou ficam de fora juntos. */
  group: string[];
  status: TickerStatus;
  reasons: string[];
  quantity: number;
  averagePrice: number;
  realizedPnL: number;
  counts: Partial<Record<TransactionKind, number>>;
  /** Código fora do catálogo da brapi (ex.: FII que saiu da bolsa). */
  outOfCatalog: boolean;
  /** Lançamentos atuais no período que a B3 não confirma (FII sem nenhuma linha nos extratos). */
  unconfirmed: number;
};

export type DividendCheckItem = {
  ticker: string;
  month: string;
  official: number;
  rebuilt: number;
  reason: string | null;
};

export type DividendCheck = {
  months: number;
  matched: number;
  explained: DividendCheckItem[];
  unexplained: DividendCheckItem[];
};

/** Provento que o plano manda gravar (sempre com `source: "B3"`). */
export type PlannedDividend = DividendEntry;

export type PlannedDividends = {
  /** Período do extrato de Movimentação: os proventos destes FIIs nele são trocados. */
  period: { start: Date; end: Date };
  /**
   * FIIs cujos proventos dentro de `period` são trocados: os do plano com status OK e os que só
   * aparecem pelos proventos. Os FORA, os PENDENTE e os deixados de fora mantêm o que já têm.
   */
  tickers: string[];
  inserts: PlannedDividend[];
};

/** Provento anunciado pela B3 e ainda não pago (extrato de Eventos). */
export type PlannedForecast = {
  ticker: string;
  kind: DividendKind;
  /** Previsão de pagamento; null quando a B3 ainda não informou. */
  payDate: Date | null;
  quantity: number | null;
  perShare: number | null;
  amount: number;
};

/** A foto do "a receber" da B3 no dia do envio: cada envio troca a foto inteira. */
export type PlannedUpcoming = { asOf: Date; items: PlannedForecast[] };

/** "A receber" cuja quantidade não bate com a posição da carteira (só aviso). */
export type ForecastMismatch = { ticker: string; quantity: number | null; held: number };

export type B3ImportPlan = {
  period: { start: Date; end: Date };
  /** Data das posições anteriores ao extrato (véspera da data mais antiga dos arquivos). */
  priorDate: Date;
  tickers: TickerPlan[];
  pending: PendingItem[];
  inserts: PlannedTransaction[];
  removeIds: string[];
  removedBySource: Partial<Record<TransactionSource, number>>;
  ignored: { reason: string; codes: string[] }[];
  warnings: string[];
  check: DividendCheck;
  dividends: PlannedDividends;
  /** A foto do "a receber" (extrato de Eventos); null quando ele não foi enviado. */
  upcoming: PlannedUpcoming | null;
  forecastMismatches: ForecastMismatch[];
  totals: Partial<Record<TransactionKind, number>>;
};

/** Uma linha trocada pela B3: a gravada e a do extrato (null quando a B3 não mostra mais). */
export type Replacement<Before, After> = { before: Before; after: After | null };

/** Lançamento gravado que a B3 substitui, como a prévia mostra (sem ids internos). */
export type StoredLedgerRow = PlannedTransaction & { source: TransactionSource };

/** Prévia que vai para a tela (spec atualizacao-b3, §7), sem ids internos. */
export type B3ImportPreview = Pick<
  B3ImportPlan,
  "period" | "priorDate" | "tickers" | "pending" | "ignored" | "warnings" | "check"
> & {
  files: B3FileKind[];
  entries: {
    added: PlannedTransaction[];
    replaced: Replacement<StoredLedgerRow, PlannedTransaction>[];
    unchanged: number;
  };
  dividends: {
    period: PlannedDividends["period"];
    added: PlannedDividend[];
    replaced: Replacement<PlannedDividend, PlannedDividend>[];
    unchanged: number;
  };
  /** A foto nova do "a receber"; `changed` diz se os itens diferem dos gravados. */
  upcoming: PlannedUpcoming & { total: number; changed: boolean };
  forecastMismatches: ForecastMismatch[];
  /**
   * Nada a gravar: lançamentos, proventos e "a receber" já estão iguais aos extratos. Nunca com
   * pendência aberta: o FII pendente fica fora da comparação até ser respondido.
   */
  nothingNew: boolean;
  /** Algum FII ainda depende de resposta. */
  blocked: boolean;
};

export type B3UpdateCounts = { added: number; replaced: number; unchanged: number };

/** O que a atualização gravou: as mesmas contagens que a prévia mostrou. */
export type B3ImportResult = {
  entries: B3UpdateCounts;
  dividends: B3UpdateCounts;
  upcoming: { items: number; changed: boolean };
};

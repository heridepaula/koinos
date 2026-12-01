import type { CategoryIconKey } from "./icon-keys";

// Tipos do fluxo de caixa (spec 2026-11-27-fluxo-de-caixa-design.md). Valores em reais, no centavo.

/** Entrada (dinheiro que chega à conta) ou saída (dinheiro que sai dela). */
export type Direction = "IN" | "OUT";

/**
 * Grupos de entrada: trabalho, renda passiva, reembolso (abate um gasto), eventual e reserva
 * (resgate). O grupo reserva não é entrada nem gasto: só move dinheiro entre a reserva e a conta.
 */
export type InGroup = "trabalho" | "passiva" | "reembolso" | "eventual" | "reserva";

/** Grupos de saída: essencial e estilo de vida (o consumo), investimento e reserva (guardar). */
export type OutGroup = "essencial" | "estilo" | "investimento" | "reserva";

export type CategoryGroup = InGroup | OutGroup;

/** Uma categoria, padrão (do código) ou própria (do banco, com chave `c-<hex>`). */
export type CategoryDef = {
  key: string;
  name: string;
  direction: Direction;
  group: CategoryGroup;
  icon: CategoryIconKey;
  /** Conta fixa (aluguel, escola): entra no teto, mas não puxa o ritmo do dia para "Atenção". */
  fixed: boolean;
  /** A chave da saída que esta entrada abate no consumo (o reembolso do convênio abate a saúde). */
  offsets: string | null;
  /** Não pode ser escondida: Reinvestimento e as duas da reserva. */
  required: boolean;
  custom: boolean;
  /** Padrão escondida pelo dono: some do seletor, os lançamentos antigos continuam com ela. */
  hidden: boolean;
  /** Própria arquivada: some do seletor, os lançamentos antigos continuam com ela. */
  archived: boolean;
  /** Exemplos do que entra nela. */
  help: string | null;
};

/** De onde veio o lançamento: digitado pelo dono ou criado pelo "novo aporte" da virada. */
export type EntrySource = "MANUAL" | "TURNOVER";

/** Um lançamento. A data é o dia de São Paulo à meia-noite UTC, como as datas de negócio. */
export type CashEntry = {
  id: string;
  direction: Direction;
  category: string;
  amount: number;
  date: Date;
  description: string | null;
  /** "Repete todo mês": vira sugestão no mês seguinte quando o dia dele chega. */
  recurring: boolean;
  source: EntrySource;
  /** O mês fechado cuja sobra virou este aporte (só na origem TURNOVER). */
  turnoverOf: string | null;
};

/** A configuração do controle, uma por carteira. */
export type CashFlowSettings = {
  /** Primeiro mês do controle (AAAA-MM): nada antes dele conta, nem os proventos. */
  startMonth: string;
  /** Sem uso desde 2026-11-29: o teto vem dos proventos da B3 (`view.budget`, spec 2026-12-01). */
  monthlyBudget: number | null;
  /** Saldo da reserva de emergência no começo do `startMonth`. */
  reserveStart: number;
  /** A reserva cobre o déficit de um mês fechado. */
  /** Sem uso desde 2026-11-29: a reserva sempre cobre o mês fechado no vermelho. */
  autoCoverDeficit: boolean;
  /** Chaves das categorias padrão escondidas. */
  hiddenCategories: string[];
  /** Último mês cuja virada o dono resolveu (AAAA-MM), ou nulo. */
  reviewedThrough: string | null;
};

/** Um crédito de provento da B3 (dos extratos), pela data de pagamento. */
export type DividendCredit = { paidAt: Date; amount: number };

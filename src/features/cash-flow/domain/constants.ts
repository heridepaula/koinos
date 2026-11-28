// Limites e chaves do fluxo de caixa (spec 2026-11-27-fluxo-de-caixa-design.md).

/** Valor máximo de um lançamento, do teto e da reserva. */
export const AMOUNT_MAX = 10_000_000;
export const DESCRIPTION_MAX = 120;
export const CATEGORY_NAME_MAX = 40;
export const CUSTOM_CATEGORIES_MAX = 60;

/** Folga do ritmo diário antes do "Atenção": 10 pontos percentuais (§5.5). */
export const PACE_TOLERANCE = 0.1;

/** Meses fechados da janela dos índices de liberdade (§5.6). */
export const RATIO_WINDOW = 12;

/** Prefixo da chave de uma categoria própria: `c-` + o id do documento. */
export const CUSTOM_PREFIX = "c-";

/** A linha automática dos proventos da B3 nos totais por categoria. */
export const B3_DIVIDENDS = "proventos-b3";

/** AAAA-MM. */
export const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Categorias padrão que não podem ser escondidas. */
export const REQUIRED_CATEGORIES = [
  "reinvestimento",
  "guardar-reserva",
  "resgate-reserva",
] as const;

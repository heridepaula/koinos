// As parcelas em forma visual (design 2026-12-04-parcelas-visuais): a barra do mês e a tira de
// casinhas por compra. Só contas de exibição, sobre números que `ceilingSpending` e a fatura já
// calculam; nenhuma regra do teto muda aqui.

export type Installment = { number: number; total: number };

/** "3/10" → { number: 3, total: 10 }; nulo se o texto não for uma parcela válida. */
export function parseInstallment(text: string | null): Installment | null {
  if (text === null) return null;
  const match = /^(\d+)\/(\d+)$/.exec(text.trim());
  if (!match) return null;
  const number = Number(match[1]);
  const total = Number(match[2]);
  if (number < 1 || total < 1 || number > total) return null;
  return { number, total };
}

/** As casinhas de uma compra parcelada: já pagas, a do mês e as que faltam. */
export type InstallmentCells = { paid: number; current: 1; left: number };

export function installmentCells(text: string | null): InstallmentCells | null {
  const parsed = parseInstallment(text);
  if (!parsed) return null;
  return { paid: parsed.number - 1, current: 1, left: parsed.total - parsed.number };
}

/** Os trechos de uma barra, de 0 a 1 cada, que somam no máximo 1. */
export type BarShares = {
  /** Parcelas que já caíram na fatura. */
  launched: number;
  /** Parcelas que ainda vão cair (listradas). */
  pending: number;
  /** Compras feitas depois do fechamento da fatura anterior, que já estão nas faturas do mês. */
  earlier: number;
  /** Compra feita no mês. */
  fresh: number;
  /** O que ainda sobra do teto (vazio). */
  free: number;
  /** O consumo passou do teto: a barra está cheia e não há livre. */
  over: boolean;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/**
 * A barra do mês: o teto inteiro é a barra. Passando do teto, a base vira o consumo, para os trechos
 * seguirem somando 1 e o excesso aparecer como `over`.
 */
export function monthBarShares(input: {
  /** O teto do mês (a média dos proventos, ou os proventos do mês fechado); 0 ou nulo sem teto. */
  ceiling: number | null;
  installments: number;
  pending: number;
  newSpend: number;
  /** Do gasto novo, o que foi comprado antes do mês e já está nas faturas dele: ganha o seu trecho. */
  earlier?: number;
}): BarShares | null {
  const spent = input.installments + input.newSpend;
  const earlier = Math.min(Math.max(0, input.earlier ?? 0), input.newSpend);
  const base = Math.max(input.ceiling ?? 0, spent);
  if (base <= 0) return null;
  const pending = Math.min(input.pending, input.installments);
  const launched = input.installments - pending;
  return {
    launched: clamp01(launched / base),
    pending: clamp01(pending / base),
    earlier: clamp01(earlier / base),
    fresh: clamp01((input.newSpend - earlier) / base),
    free: clamp01((base - spent) / base),
    over: input.ceiling !== null && spent > input.ceiling,
  };
}

/** A fatura em partes: as parcelas já feitas, o gasto novo e o que o banco cobrou sem detalhar. */
export type BillBarShares = { installments: number; fresh: number; other: number };

export function billBarShares(input: {
  installments: number;
  newSpend: number;
  other: number;
}): BillBarShares | null {
  const other = Math.max(0, input.other);
  const total = input.installments + input.newSpend + other;
  if (total <= 0) return null;
  return {
    installments: input.installments / total,
    fresh: input.newSpend / total,
    other: other / total,
  };
}

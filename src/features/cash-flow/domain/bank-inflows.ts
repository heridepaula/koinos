import type { CardTransaction } from "@/features/credit-cards";
import type { CardRule } from "./card-categories";
import type { CardItemView } from "./card-month";
import type { CategoryDef } from "./types";

// As entradas da conta corrente (spec cartões §15, escolhas do dono de 2026-11-28): a leitura dos
// cartões guarda os Pix e TED recebidos, e cada pagador ganha uma categoria de entrada ou fica
// ignorado. Só o plano de saúde entra sozinho, como "Reembolso do convênio": uma entrada do mês, ao
// lado dos proventos e do salário, sem abater gasto nenhum. O salário continua lançado à mão (o
// dono não quis importar), e tudo o mais começa ignorado até o dono escolher.

/** A regra que deixa um pagador de fora. */
export const INFLOW_IGNORED = "ignorar";

/** Os planos de saúde: o reembolso entra sozinho (nos dados do dono, a Amil, por TED). */
const HEALTH_PLAN =
  /\bAMIL\b|SULAMERICA|SUL AMERICA|BRADESCO SAUDE|UNIMED|PORTO SEGURO SAUDE|NOTRE ?DAME|HAPVIDA|CARE PLUS|OMINT|ALLIANZ SAUDE|PREVENT SENIOR|GOLDEN CROSS|MEDSENIOR|\bCASSI\b/;

/** Transferência entre contas do titular e investimentos (Pluggy): nunca é renda. */
const NOT_INCOME = /^(03|04)/;

const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

/** Uma categoria que pode receber uma entrada da conta: de entrada, fora a reserva, ativa. */
export function isInflowCategory(category: CategoryDef | undefined): boolean {
  return (
    category !== undefined &&
    category.direction === "IN" &&
    category.group !== "reserva" &&
    !category.archived
  );
}

/** A categoria de uma entrada: a regra da entrada, a do pagador, o plano de saúde, ou ignorada. */
export function inflowCategoryOf(
  tx: Pick<CardTransaction, "id" | "merchantKey" | "description">,
  rules: readonly CardRule[],
  categories: ReadonlyMap<string, CategoryDef>,
): string {
  const usable = (rule: CardRule | undefined) =>
    rule && (rule.category === INFLOW_IGNORED || isInflowCategory(categories.get(rule.category)))
      ? rule.category
      : null;
  const own = usable(rules.find((rule) => rule.scope === "TX" && rule.key === tx.id));
  if (own) return own;
  const payer =
    tx.merchantKey === ""
      ? null
      : usable(rules.find((rule) => rule.scope === "MERCHANT" && rule.key === tx.merchantKey));
  if (payer) return payer;
  return HEALTH_PLAN.test(plain(tx.description)) ? "reembolso-convenio" : INFLOW_IGNORED;
}

/**
 * As entradas da conta que o fluxo de caixa mostra: Pix e TED recebidos, fora as transferências
 * entre contas do titular e os investimentos. Do mais novo ao mais velho; `category` é a categoria
 * em que conta, ou `INFLOW_IGNORED`.
 */
export function bankInflows(input: {
  transactions: readonly CardTransaction[];
  rules: readonly CardRule[];
  categories: ReadonlyMap<string, CategoryDef>;
}): CardItemView[] {
  return input.transactions
    .filter(
      (tx) =>
        tx.accountType === "BANK" &&
        tx.amount > 0 &&
        (tx.operationType === "PIX" || tx.operationType === "TED") &&
        !tx.selfTransfer &&
        !NOT_INCOME.test(tx.categoryId ?? ""),
    )
    .map((tx) => ({
      id: tx.id,
      day: tx.date,
      description: tx.description,
      amount: tx.amount,
      category: inflowCategoryOf(tx, input.rules, input.categories),
      installment: null,
      kind: "CHARGE" as const,
      merchantKey: tx.merchantKey,
      passThrough: false,
    }))
    .sort((a, b) => b.day.getTime() - a.day.getTime() || a.id.localeCompare(b.id));
}

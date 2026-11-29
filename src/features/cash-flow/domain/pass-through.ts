import type { CardTransaction } from "@/features/credit-cards";
import type { CardRule } from "./card-categories";
import { toCents } from "./money";

// O repasse (spec cartões §13, pedido do dono de 2026-11-28): uma compra no cartão feita para outra
// pessoa, que devolveu o dinheiro, e o dono adiantou esse valor na fatura. O dinheiro saiu e voltou:
// não é gasto dele. Ela sai das linhas da fatura, do gasto da fatura e das compras do mês.

/** Regra de uma compra (`TX`): esta compra é repasse. */
export const PASS_THROUGH = "repasse";
/**
 * Regra de um estabelecimento (`MERCHANT`): uma compra dele é repasse quando a fatura recebeu um
 * adiantamento do mesmo valor, no mesmo cartão, até 1 dia antes ou depois.
 */
export const PASS_THROUGH_PREPAID = "repasse-adiantado";

const DAY_MS = 86_400_000;
/** Até quantos dias o adiantamento pode estar da compra (12/02 e 13/02 nos dados do dono). */
export const PREPAID_MATCH_DAYS = 1;

export function isPassThroughRule(category: string): boolean {
  return category === PASS_THROUGH || category === PASS_THROUGH_PREPAID;
}

/**
 * As compras que são repasse. A regra da compra decide primeiro: `repasse` marca, qualquer outra
 * categoria desmarca (o dono corrigiu). Sem ela, a regra `repasse-adiantado` do estabelecimento
 * marca a compra que casa com um pagamento da fatura de mesmo valor, cada pagamento uma vez só, da
 * compra mais velha para a mais nova.
 */
export function passThroughIds(
  transactions: readonly CardTransaction[],
  rules: readonly CardRule[],
): Set<string> {
  const ids = new Set<string>();
  const ruleOf = (scope: CardRule["scope"], key: string) =>
    rules.find((rule) => rule.scope === scope && rule.key === key);
  const payments = transactions
    .filter((tx) => tx.accountType !== "BANK" && tx.kind === "PAYMENT")
    .map((tx) => ({
      accountId: tx.accountId,
      cents: toCents(Math.abs(tx.amount)),
      time: tx.date.getTime(),
      used: false,
    }));
  const purchases = transactions
    .filter((tx) => tx.accountType !== "BANK" && tx.kind === "CHARGE")
    .toSorted((a, b) => a.date.getTime() - b.date.getTime() || a.id.localeCompare(b.id));
  for (const tx of purchases) {
    const own = ruleOf("TX", tx.id);
    if (own) {
      if (own.category === PASS_THROUGH) ids.add(tx.id);
      continue;
    }
    if (
      tx.merchantKey === "" ||
      ruleOf("MERCHANT", tx.merchantKey)?.category !== PASS_THROUGH_PREPAID
    ) {
      continue;
    }
    const cents = toCents(Math.abs(tx.amount));
    const payment = payments
      .filter(
        (p) =>
          !p.used &&
          p.accountId === tx.accountId &&
          p.cents === cents &&
          Math.abs(p.time - tx.date.getTime()) <= PREPAID_MATCH_DAYS * DAY_MS,
      )
      .toSorted(
        (a, b) => Math.abs(a.time - tx.date.getTime()) - Math.abs(b.time - tx.date.getTime()),
      )[0];
    if (payment) {
      payment.used = true;
      ids.add(tx.id);
    }
  }
  return ids;
}

import type { CategoryTotal } from "./cash-month";
import { B3_CATEGORY, GROUP_LABELS, GROUPS_BY_DIRECTION } from "./categories";
import { B3_DIVIDENDS } from "./constants";
import { fromCents, toCents } from "./money";
import type { CategoryDef, CategoryGroup, Direction } from "./types";

// "Para onde foi" (spec §9.2, item 5): os totais do mês por grupo, de um lado (entradas ou saídas).
// A reserva aparece, mas fica fora do total do lado: ela só move dinheiro entre a reserva e a conta,
// então o total é o mesmo das entradas (ou saídas) do card do saldo.

export type BreakdownRow = {
  category: CategoryDef;
  amount: number;
  /** A parte da linha no total do lado; nula na reserva, que fica fora dele. */
  share: number | null;
};

export type BreakdownGroup = {
  group: CategoryGroup;
  label: string;
  total: number;
  /** Falso na reserva: o subtotal aparece, mas não soma no total do lado. */
  counted: boolean;
  /** Do maior para o menor. */
  rows: BreakdownRow[];
};

export type BreakdownSide = {
  /** As entradas (ou saídas) do mês sem a reserva: o mesmo número do card do saldo. */
  total: number;
  groups: BreakdownGroup[];
};

const counts = (group: CategoryGroup) => group !== "reserva";

/**
 * Onde a conferência com a carteira aparece (§5.7): sob o Reinvestimento lançado ou, sem ele, numa
 * nota quando a carteira registrou compras ou vendas no mês; nula sem nada a conferir.
 */
export function ledgerCheckSpot(check: {
  purchases: number;
  sales: number;
  reinvested: number;
}): "row" | "note" | null {
  if (check.reinvested > 0) return "row";
  return check.purchases > 0 || check.sales > 0 ? "note" : null;
}

export function breakdownSide(
  totals: readonly CategoryTotal[],
  categories: ReadonlyMap<string, CategoryDef>,
  direction: Direction,
): BreakdownSide {
  const rows = totals.flatMap((total) => {
    const category = total.key === B3_DIVIDENDS ? B3_CATEGORY : categories.get(total.key);
    return category && category.direction === direction
      ? [{ category, cents: toCents(total.amount) }]
      : [];
  });
  const side = rows
    .filter((row) => counts(row.category.group))
    .reduce((sum, row) => sum + row.cents, 0);
  const groups = GROUPS_BY_DIRECTION[direction].flatMap((group) => {
    const ofGroup = rows.filter((row) => row.category.group === group);
    if (ofGroup.length === 0) return [];
    const counted = counts(group);
    return [
      {
        group,
        label: GROUP_LABELS[group],
        total: fromCents(ofGroup.reduce((sum, row) => sum + row.cents, 0)),
        counted,
        rows: ofGroup.map((row) => ({
          category: row.category,
          amount: fromCents(row.cents),
          share: !counted ? null : side > 0 ? row.cents / side : 0,
        })),
      },
    ];
  });
  return { total: fromCents(side), groups };
}

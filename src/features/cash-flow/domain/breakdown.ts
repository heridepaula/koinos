import type { CategoryTotal } from "./cash-month";
import { B3_CATEGORY, GROUP_LABELS, GROUPS_BY_DIRECTION } from "./categories";
import { B3_DIVIDENDS } from "./constants";
import { fromCents, toCents } from "./money";
import type { CategoryDef, CategoryGroup, Direction } from "./types";

// "Para onde foi" (spec §9.2, item 5): os totais do mês por grupo, de um lado (entradas ou saídas).

export type BreakdownRow = { category: CategoryDef; amount: number; share: number };

export type BreakdownGroup = {
  group: CategoryGroup;
  label: string;
  total: number;
  /** Do maior para o menor; `share` é a parte da linha no total do lado. */
  rows: BreakdownRow[];
};

export function breakdownGroups(
  totals: readonly CategoryTotal[],
  categories: ReadonlyMap<string, CategoryDef>,
  direction: Direction,
): BreakdownGroup[] {
  const rows = totals.flatMap((total) => {
    const category = total.key === B3_DIVIDENDS ? B3_CATEGORY : categories.get(total.key);
    return category && category.direction === direction
      ? [{ category, cents: toCents(total.amount) }]
      : [];
  });
  const side = rows.reduce((sum, row) => sum + row.cents, 0);
  return GROUPS_BY_DIRECTION[direction].flatMap((group) => {
    const ofGroup = rows.filter((row) => row.category.group === group);
    if (ofGroup.length === 0) return [];
    return [
      {
        group,
        label: GROUP_LABELS[group],
        total: fromCents(ofGroup.reduce((sum, row) => sum + row.cents, 0)),
        rows: ofGroup.map((row) => ({
          category: row.category,
          amount: fromCents(row.cents),
          share: side > 0 ? row.cents / side : 0,
        })),
      },
    ];
  });
}

import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatPercent } from "@/shared/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { breakdownGroups, type BreakdownGroup } from "../domain/breakdown";
import type { CategoryDef, Direction } from "../domain/types";
import type { ConfiguredCashFlowView } from "../domain/view";
import { CategoryTile } from "./category-tile";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

function Side({
  title,
  groups,
  ledgerCheck,
}: {
  title: string;
  groups: BreakdownGroup[];
  ledgerCheck: ConfiguredCashFlowView["ledgerCheck"];
}) {
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  return (
    <section className="grid content-start gap-4">
      <h3 className="flex items-baseline justify-between gap-4 text-headline">
        {title}
        <span className="tabular-nums">{money(total)}</span>
      </h3>
      {groups.length === 0 ? (
        <p className="text-footnote text-muted-foreground">Nada neste mês.</p>
      ) : null}
      {groups.map((group) => (
        <div key={group.group} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-4 border-b border-border/70 pb-1 text-footnote font-medium text-muted-foreground">
            <span>{group.label}</span>
            <span className="tabular-nums">{money(group.total)}</span>
          </div>
          <ul className="grid">
            {group.rows.map((row) => (
              <li key={row.category.key} className="grid gap-0.5 py-1.5">
                <div className="flex items-center gap-3 text-sm">
                  <CategoryTile
                    icon={row.category.icon}
                    group={row.category.group}
                    b3={row.category.key === "proventos-b3"}
                  />
                  <span className="min-w-0 flex-1 truncate">{row.category.name}</span>
                  <span className="text-footnote text-muted-foreground tabular-nums">
                    {formatPercent(row.share, 0)}
                  </span>
                  <span className="w-28 text-right font-medium tabular-nums">
                    {money(row.amount)}
                  </span>
                </div>
                {row.category.key === "reinvestimento" ? (
                  <p className="pl-9 text-footnote text-muted-foreground">
                    Na carteira: compras {money(ledgerCheck.purchases)} − vendas{" "}
                    {money(ledgerCheck.sales)}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** "Para onde foi" (spec §9.2, item 5): entradas e saídas do mês por grupo e categoria. */
export function BreakdownCard({
  view,
}: {
  view: Pick<ConfiguredCashFlowView, "cashMonth" | "categories" | "ledgerCheck">;
}) {
  const categories = new Map<string, CategoryDef>(
    view.categories.map((category) => [category.key, category]),
  );
  const side = (direction: Direction) =>
    breakdownGroups(view.cashMonth.totals, categories, direction);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Para onde foi</CardTitle>
        <CardDescription>
          O mês por categoria. Reserva e investimento aparecem, mas não contam como gasto.
        </CardDescription>
      </CardHeader>
      <CardContent className="@container">
        <div className="grid gap-8 @min-[720px]:grid-cols-2">
          <Side title="Entradas" groups={side("IN")} ledgerCheck={view.ledgerCheck} />
          <Side title="Saídas" groups={side("OUT")} ledgerCheck={view.ledgerCheck} />
        </div>
      </CardContent>
    </Card>
  );
}

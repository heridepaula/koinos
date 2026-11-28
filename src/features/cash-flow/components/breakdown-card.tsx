import type { ReactNode } from "react";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatPercent } from "@/shared/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { breakdownSide, ledgerCheckSpot, type BreakdownSide } from "../domain/breakdown";
import { B3_DIVIDENDS } from "../domain/constants";
import type { CategoryDef, Direction } from "../domain/types";
import type { ConfiguredCashFlowView } from "../domain/view";
import { CategoryTile } from "./category-tile";

type LedgerCheck = ConfiguredCashFlowView["ledgerCheck"];

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

/** A conferência com a carteira (§5.7): as compras e as vendas em dinheiro que ela registrou. */
const ledgerText = (check: LedgerCheck) => (
  <>
    Na carteira: compras {money(check.purchases)} − vendas {money(check.sales)}
  </>
);

function Side({
  title,
  side,
  ledgerCheck,
  note,
}: {
  title: string;
  side: BreakdownSide;
  ledgerCheck: LedgerCheck;
  /** Uma nota no fim do lado: a conferência, quando o mês não tem Reinvestimento lançado. */
  note?: ReactNode;
}) {
  return (
    <section className="grid content-start gap-4">
      <h3 className="flex items-baseline justify-between gap-4 text-headline">
        {title}
        <span className="tabular-nums">{money(side.total)}</span>
      </h3>
      {side.groups.length === 0 ? (
        <p className="text-footnote text-muted-foreground">Nada neste mês.</p>
      ) : null}
      {side.groups.map((group) => (
        <div key={group.group} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-4 border-b border-border/70 pb-1 text-footnote font-medium text-muted-foreground">
            <span>
              {group.label}
              {group.counted ? null : " · fora do total"}
            </span>
            <span className="tabular-nums">{money(group.total)}</span>
          </div>
          <ul className="grid">
            {group.rows.map((row) => (
              <li key={row.category.key} className="grid gap-0.5 py-1.5">
                <div className="flex items-center gap-3 text-sm">
                  <CategoryTile
                    icon={row.category.icon}
                    group={row.category.group}
                    b3={row.category.key === B3_DIVIDENDS}
                  />
                  <span className="min-w-0 flex-1 truncate">{row.category.name}</span>
                  {row.share === null ? null : (
                    <span className="text-footnote text-muted-foreground tabular-nums">
                      {formatPercent(row.share, 0)}
                    </span>
                  )}
                  <span className="w-28 text-right font-medium tabular-nums">
                    {money(row.amount)}
                  </span>
                </div>
                {row.category.key === "reinvestimento" ? (
                  <p className="pl-9 text-footnote text-muted-foreground">
                    {ledgerText(ledgerCheck)}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {note ? <p className="text-footnote text-muted-foreground">{note}</p> : null}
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
    breakdownSide(view.cashMonth.totals, categories, direction);
  // Sem Reinvestimento lançado, a conferência vira uma nota no fim das saídas, como lembrete.
  const ledgerNote =
    ledgerCheckSpot(view.ledgerCheck) === "note" ? (
      <>Nenhum Reinvestimento lançado neste mês. {ledgerText(view.ledgerCheck)}.</>
    ) : undefined;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Para onde foi</CardTitle>
        <CardDescription>
          O mês por categoria. Investimento e reserva não contam como gasto, e a reserva fica fora
          do total: ela só move dinheiro entre a reserva e a conta.
        </CardDescription>
      </CardHeader>
      <CardContent className="@container">
        <div className="grid gap-8 @min-[720px]:grid-cols-2">
          <Side title="Entradas" side={side("IN")} ledgerCheck={view.ledgerCheck} />
          <Side
            title="Saídas"
            side={side("OUT")}
            ledgerCheck={view.ledgerCheck}
            note={ledgerNote}
          />
        </div>
      </CardContent>
    </Card>
  );
}

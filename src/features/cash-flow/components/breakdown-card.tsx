"use client";

import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  ChevronRightIcon,
  TrendingUpIcon,
} from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatMonth } from "@/shared/lib/format";
import { addMonths } from "@/shared/lib/time";
import { cn } from "@/shared/lib/utils";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { ledgerCheckSpot } from "../domain/breakdown";
import {
  categoryDeltas,
  CONSUMPTION_GROUPS,
  topLeak,
  WEALTH_GROUPS,
  type CategoryDelta,
} from "../domain/insights";
import { topVillains } from "../domain/spend-items";
import type { CategoryDef } from "../domain/types";
import type { ConfiguredCashFlowView } from "../domain/view";
import { CategoryTile } from "./category-tile";
import { InfoButton } from "./info-button";

type LedgerCheck = ConfiguredCashFlowView["ledgerCheck"];

/** Quantas categorias de gasto aparecem no card; o resto fica em "Ver todas". */
const TOP_SPENDING = 5;

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

/** A conferência com a carteira (§5.7): as compras e as vendas em dinheiro que ela registrou. */
const ledgerText = (check: LedgerCheck) => (
  <>
    Na carteira: compras {money(check.purchases)} − vendas {money(check.sales)}
  </>
);

/** A variação de um gasto contra o mês anterior: subir é vermelho, cair é verde (com seta). */
function SpendDelta({ delta }: { delta: number | null }) {
  if (delta === null || Math.abs(delta) < 0.005) return null;
  const up = delta > 0;
  const Icon = up ? ArrowUpRightIcon : ArrowDownRightIcon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-footnote font-medium tabular-nums",
        up ? "text-loss" : "text-gain",
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      <Sensitive>
        {up ? "+" : "−"}
        {formatBRL(Math.abs(delta))}
      </Sensitive>
      <span className="sr-only">
        {up ? " a mais que no mês anterior" : " a menos que no mês anterior"}
      </span>
    </span>
  );
}

type Props = {
  view: Pick<
    ConfiguredCashFlowView,
    "month" | "cashMonth" | "categories" | "ledgerCheck" | "history" | "byPurchase"
  >;
};

/**
 * "Para onde foi" (spec redesign §4.4): as 5 categorias de gasto que mais pesaram, com a variação
 * contra o mês anterior e o ralo, e o patrimônio (investimento e reserva) à parte. Cada linha leva à
 * página Gastos com a categoria já aberta (spec 2026-11-29-pagina-gastos-design).
 */
export function BreakdownCard({ view }: Props) {
  const categories = useMemo(
    () => new Map<string, CategoryDef>(view.categories.map((category) => [category.key, category])),
    [view.categories],
  );
  const pageHref = (open?: string) =>
    `/fluxo-de-caixa/gastos?mes=${view.month}${open ? `&abrir=${open}` : ""}`;
  const previousOf = (history: typeof view.history) => {
    const point = history.at(-2);
    return point && point.month === addMonths(view.month, -1) ? point.totals : null;
  };
  const previous = previousOf(view.history);
  // Os gastos pela data da compra, como o topo e a página Gastos (comitê de 2026-11-29); o
  // patrimônio segue o replay do mês.
  const purchases = view.byPurchase.history;
  const consumption = purchases.at(-1)?.consumption ?? 0;
  const spending = categoryDeltas({
    current: purchases.at(-1)?.totals ?? [],
    previous: previousOf(purchases),
    categories,
    groups: CONSUMPTION_GROUPS,
  });
  const wealth = categoryDeltas({
    current: view.cashMonth.totals,
    previous,
    categories,
    groups: WEALTH_GROUPS,
  });
  const top = spending.slice(0, TOP_SPENDING);
  const rest = spending.slice(TOP_SPENDING);
  const widest = top[0]?.amount ?? 0;
  const leak = topLeak({ history: purchases, categories });
  const leakName = leak ? categories.get(leak.key)?.name : undefined;
  const ledgerNote = ledgerCheckSpot(view.ledgerCheck) === "note";
  // O maior vilão de cada categoria (comitê de 2026-11-29: os vilões entraram nas categorias).
  const villainOf = (key: string) =>
    topVillains({
      items: view.byPurchase.items.filter((item) => item.category === key),
      categories,
      consumption,
      limit: 1,
    })[0];

  const row = (item: CategoryDelta, bar: boolean) => {
    const category = categories.get(item.key);
    if (!category) return null;
    const villain = bar ? villainOf(item.key) : undefined;
    return (
      <li key={item.key}>
        <Link
          href={pageHref(item.key)}
          className="grid w-full gap-1.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <span className="flex items-center gap-3 text-sm">
            <CategoryTile icon={category.icon} group={category.group} />
            <span className="grid min-w-0 flex-1">
              <span className="truncate">{category.name}</span>
              {villain && villain.label !== category.name ? (
                <span className="truncate text-footnote text-muted-foreground">
                  Mais em {villain.label} · {money(villain.total)}
                </span>
              ) : null}
            </span>
            <SpendDelta delta={item.delta} />
            <span className="w-28 text-right font-medium tabular-nums">{money(item.amount)}</span>
            <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          </span>
          {bar && widest > 0 ? (
            <span aria-hidden="true" className="mr-6 ml-9 block h-1.5 rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-chart-4"
                style={{ width: `${Math.max(0, item.amount / widest) * 100}%` }}
              />
            </span>
          ) : null}
        </Link>
      </li>
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Para onde foi</CardTitle>
        <CardDescription>
          {previous
            ? `Os maiores gastos, contra ${formatMonth(addMonths(view.month, -1))}.`
            : "Os maiores gastos do mês."}
        </CardDescription>
        <CardAction>
          <InfoButton title="Para onde foi" label="Sobre o card Para onde foi">
            <p>
              Gastos são o essencial e o estilo de vida. Investimento e reserva ficam em Patrimônio:
              o dinheiro saiu da conta, mas continua seu.
            </p>
            <p>
              A seta compara com o mês anterior: vermelha quando o gasto subiu, verde quando caiu. O
              aviso de ralo aparece quando uma categoria passa a média dos 3 meses anteriores em
              pelo menos R$ 100 e 25%.
            </p>
          </InfoButton>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-6">
        {leak && leakName ? (
          <p className="flex items-start gap-2 rounded-xl bg-warn/8 px-3 py-2.5 text-footnote dark:bg-warn/10">
            <TrendingUpIcon className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden="true" />
            <span>
              <span className="font-semibold">{leakName}</span> está {money(leak.increase)} acima da
              média {leak.months === 1 ? "do mês anterior" : `dos ${leak.months} meses anteriores`}{" "}
              ({money(leak.average)}).
            </span>
          </p>
        ) : null}

        <section className="grid gap-2">
          <h3 className="flex items-baseline justify-between gap-4 px-2 text-headline">
            Gastos
            <span className="tabular-nums">{money(consumption)}</span>
          </h3>
          {top.length === 0 ? (
            <p className="px-2 text-footnote text-muted-foreground">Nenhum gasto neste mês.</p>
          ) : (
            <ul className="grid">
              {top.map((item) => row(item, true))}
              {/* Comitê de 2026-11-29: o resto das categorias é a última linha da lista, não um
                  botão à parte; leva à página Para onde foi. */}
              {rest.length > 0 ? (
                <li>
                  <Link
                    href={pageHref()}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <span className="flex size-6 items-center justify-center text-footnote font-medium">
                      +{rest.length}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      Outras {rest.length} {rest.length === 1 ? "categoria" : "categorias"}
                    </span>
                    <span className="w-28 text-right font-medium tabular-nums">
                      {money(rest.reduce((sum, item) => sum + item.amount, 0))}
                    </span>
                    <ChevronRightIcon className="size-4" aria-hidden="true" />
                  </Link>
                </li>
              ) : null}
            </ul>
          )}
        </section>

        {wealth.length > 0 || ledgerNote ? (
          <section className="grid gap-2">
            <h3 className="px-2 text-headline">Patrimônio</h3>
            {wealth.length > 0 ? (
              <ul className="grid">{wealth.map((item) => row(item, false))}</ul>
            ) : null}
            {ledgerNote ? (
              <p className="px-2 text-footnote text-muted-foreground">
                Nenhum Reinvestimento lançado neste mês. {ledgerText(view.ledgerCheck)}.
              </p>
            ) : null}
          </section>
        ) : null}
      </CardContent>
    </Card>
  );
}

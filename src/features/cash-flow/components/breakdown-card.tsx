"use client";

import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  ChevronRightIcon,
  TrendingUpIcon,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatMonth, formatPercent, formatTradeDate } from "@/shared/lib/format";
import { addMonths } from "@/shared/lib/time";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/shared/ui/responsive-dialog";
import { breakdownSide, ledgerCheckSpot, type BreakdownSide } from "../domain/breakdown";
import { B3_DIVIDENDS } from "../domain/constants";
import {
  categoryDeltas,
  categorySeries,
  CONSUMPTION_GROUPS,
  topLeak,
  WEALTH_GROUPS,
  type CategoryDelta,
} from "../domain/insights";
import type { CashEntry, CategoryDef, Direction } from "../domain/types";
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
    "month" | "cashMonth" | "categories" | "ledgerCheck" | "history" | "entries"
  >;
};

/**
 * "Para onde foi" (spec redesign §4.4): as 5 categorias de gasto que mais pesaram, com a variação
 * contra o mês anterior e o ralo, e o patrimônio (investimento e reserva) à parte. Cada linha abre o
 * detalhe da categoria; "Ver todas" abre o mês inteiro, entradas e saídas.
 */
export function BreakdownCard({ view }: Props) {
  const categories = useMemo(
    () => new Map<string, CategoryDef>(view.categories.map((category) => [category.key, category])),
    [view.categories],
  );
  const [allOpen, setAllOpen] = useState(false);
  // A categoria fica guardada ao fechar, para o conteúdo não sumir durante a animação de saída.
  const [detail, setDetail] = useState<CategoryDelta | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const previousPoint = view.history.at(-2);
  const previous =
    previousPoint && previousPoint.month === addMonths(view.month, -1)
      ? previousPoint.totals
      : null;
  const deltas = (groups: typeof CONSUMPTION_GROUPS) =>
    categoryDeltas({ current: view.cashMonth.totals, previous, categories, groups });
  const spending = deltas(CONSUMPTION_GROUPS);
  const wealth = deltas(WEALTH_GROUPS);
  const top = spending.slice(0, TOP_SPENDING);
  const widest = top[0]?.amount ?? 0;
  const leak = topLeak({ history: view.history, categories });
  const leakName = leak ? categories.get(leak.key)?.name : undefined;
  const ledgerNote = ledgerCheckSpot(view.ledgerCheck) === "note";

  const row = (item: CategoryDelta, bar: boolean) => {
    const category = categories.get(item.key);
    if (!category) return null;
    return (
      <li key={item.key}>
        <button
          type="button"
          onClick={() => {
            setDetail(item);
            setDetailOpen(true);
          }}
          className="grid w-full gap-1.5 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <span className="flex items-center gap-3 text-sm">
            <CategoryTile icon={category.icon} group={category.group} />
            <span className="min-w-0 flex-1 truncate">{category.name}</span>
            <SpendDelta delta={item.delta} />
            <span className="w-28 text-right font-medium tabular-nums">{money(item.amount)}</span>
            <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          </span>
          {bar && widest > 0 ? (
            <span aria-hidden="true" className="mr-6 ml-9 block h-1.5 rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-chart-2"
                style={{ width: `${Math.max(0, item.amount / widest) * 100}%` }}
              />
            </span>
          ) : null}
        </button>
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
            <span className="tabular-nums">{money(view.cashMonth.consumption)}</span>
          </h3>
          {top.length === 0 ? (
            <p className="px-2 text-footnote text-muted-foreground">Nenhum gasto neste mês.</p>
          ) : (
            <ul className="grid">{top.map((item) => row(item, true))}</ul>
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

        <Button variant="outline" className="w-fit" onClick={() => setAllOpen(true)}>
          Ver o mês inteiro
          {spending.length > TOP_SPENDING ? ` (${spending.length} categorias de gasto)` : ""}
        </Button>
      </CardContent>

      <AllDialog view={view} categories={categories} open={allOpen} onOpenChange={setAllOpen} />
      <CategoryDialog
        view={view}
        item={detail}
        category={detail ? categories.get(detail.key) : undefined}
        open={detailOpen}
        onOpenChange={setDetailOpen}
      />
    </Card>
  );
}

function Side({ title, side, note }: { title: string; side: BreakdownSide; note?: ReactNode }) {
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
            {group.rows.map((item) => (
              <li key={item.category.key} className="flex items-center gap-3 py-1.5 text-sm">
                <CategoryTile
                  icon={item.category.icon}
                  group={item.category.group}
                  b3={item.category.key === B3_DIVIDENDS}
                />
                <span className="min-w-0 flex-1 truncate">{item.category.name}</span>
                {item.share === null ? null : (
                  <span className="text-footnote text-muted-foreground tabular-nums">
                    {formatPercent(item.share, 0)}
                  </span>
                )}
                <span className="w-28 text-right font-medium tabular-nums">
                  {money(item.amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {note ? <p className="text-footnote text-muted-foreground">{note}</p> : null}
    </section>
  );
}

/** O mês inteiro por grupo e categoria, as duas colunas de antes, sob demanda. */
function AllDialog({
  view,
  categories,
  open,
  onOpenChange,
}: Props & {
  categories: ReadonlyMap<string, CategoryDef>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const side = (direction: Direction) =>
    breakdownSide(view.cashMonth.totals, categories, direction);
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-3xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{formatMonth(view.month)} por categoria</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            A reserva aparece com o subtotal, fora do total: ela só move dinheiro entre a reserva e
            a conta.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="@container">
          <div className="grid gap-8 @min-[640px]:grid-cols-2">
            <Side title="Entradas" side={side("IN")} />
            <Side title="Saídas" side={side("OUT")} />
          </div>
        </ResponsiveDialogBody>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

/** Uma categoria em detalhe: o valor, os 6 meses e os lançamentos dela no mês. */
function CategoryDialog({
  view,
  item,
  category,
  open,
  onOpenChange,
}: Props & {
  item: CategoryDelta | null;
  category: CategoryDef | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const series = item ? categorySeries(view.history.slice(-6), item.key) : [];
  const highest = Math.max(0, ...series.map((point) => point.amount));
  const entries: CashEntry[] = item
    ? view.entries.filter((entry) => entry.category === item.key)
    : [];
  const entriesSum = entries.reduce((sum, entry) => sum + entry.amount, 0);
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        {item && category ? (
          <>
            <ResponsiveDialogHeader>
              <ResponsiveDialogTitle>
                <span className="flex items-center gap-2">
                  <CategoryTile icon={category.icon} group={category.group} />
                  {category.name}
                </span>
              </ResponsiveDialogTitle>
              <ResponsiveDialogDescription>{formatMonth(view.month)}</ResponsiveDialogDescription>
            </ResponsiveDialogHeader>
            <ResponsiveDialogBody className="grid content-start gap-6">
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="text-title-1 tabular-nums">{money(item.amount)}</span>
                <SpendDelta delta={item.delta} />
              </div>

              {series.length > 1 ? (
                <section className="grid gap-2">
                  <h3 className="text-footnote font-medium text-muted-foreground">
                    Últimos {series.length} meses
                  </h3>
                  <ul className="grid gap-1.5">
                    {series.toReversed().map((point) => (
                      <li
                        key={point.month}
                        className="grid grid-cols-[5.5rem_1fr_7rem] items-center gap-3 text-footnote"
                      >
                        <span className="text-muted-foreground first-letter:uppercase">
                          {formatMonth(point.month)}
                        </span>
                        <span aria-hidden="true" className="h-1.5 rounded-full bg-muted">
                          <span
                            className={cn(
                              "block h-full rounded-full",
                              point.month === view.month ? "bg-chart-2" : "bg-chart-2/50",
                            )}
                            style={{
                              width: `${highest > 0 ? Math.max(0, point.amount / highest) * 100 : 0}%`,
                            }}
                          />
                        </span>
                        <span className="text-right font-medium tabular-nums">
                          {money(point.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {item.key === "reinvestimento" ? (
                <p className="text-footnote text-muted-foreground">
                  {ledgerText(view.ledgerCheck)}.
                </p>
              ) : null}

              <section className="grid gap-2">
                <h3 className="text-footnote font-medium text-muted-foreground">
                  Lançamentos do mês
                </h3>
                {entries.length === 0 ? (
                  <p className="text-footnote text-muted-foreground">
                    Nenhum lançamento à mão: o valor veio do cartão ou da conta.
                  </p>
                ) : (
                  <ul className="grid gap-1">
                    {entries.map((entry) => (
                      <li key={entry.id} className="flex items-center gap-3 text-sm">
                        <span className="w-12 shrink-0 text-footnote text-muted-foreground tabular-nums">
                          {formatTradeDate(entry.date).slice(0, 5)}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {entry.description ?? category.name}
                        </span>
                        <span className="font-medium tabular-nums">{money(entry.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {entries.length > 0 && Math.abs(entriesSum - item.amount) >= 0.005 ? (
                  <p className="text-footnote text-muted-foreground">
                    O resto veio do cartão ou dos Pix e boletos da conta.
                  </p>
                ) : null}
              </section>
            </ResponsiveDialogBody>
          </>
        ) : null}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

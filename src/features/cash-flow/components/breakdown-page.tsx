"use client";

import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  ChevronDownIcon,
  TrendingUpIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsArrayOf, parseAsString, useQueryState } from "nuqs";
import { useEffect, useMemo, useState } from "react";
import { Stat } from "@/shared/components/metric";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatMonth, formatPercent } from "@/shared/lib/format";
import { addMonths } from "@/shared/lib/time";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import type { CardItemView } from "../domain/card-month";
import { B3_CATEGORY, GROUP_LABELS, GROUPS_BY_DIRECTION } from "../domain/categories";
import { B3_DIVIDENDS } from "../domain/constants";
import {
  categoryDeltas,
  categorySeries,
  destinationSplit,
  incomeSplit,
  monthCapacity,
  topLeak,
  type CategoryDelta,
} from "../domain/insights";
import { groupBook, merchantGroup } from "../domain/merchant-groups";
import { itemsOfCategory, type SpendItem } from "../domain/spend-items";
import type { CashEntry, CategoryDef, CategoryGroup, Direction } from "../domain/types";
import type { ConfiguredCashFlowView } from "../domain/view";
import { CardCategoryDialog } from "./card-category-dialog";
import { CategoryTile } from "./category-tile";
import { DestinationBar } from "./destination-bar";
import { dividendsHref } from "./format";
import { EntryDialog } from "./entry-dialog";
import { SpendItemList } from "./spend-item-list";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

type Section = {
  id: string;
  title: string;
  direction: Direction;
  groups: readonly CategoryGroup[];
};

/** As três seções da página (spec 2026-11-29-para-onde-foi-pagina §2), nesta ordem. */
const SECTIONS: readonly Section[] = [
  { id: "gastos", title: "Gastos", direction: "OUT", groups: ["essencial", "estilo"] },
  { id: "patrimonio", title: "Patrimônio", direction: "OUT", groups: ["investimento", "reserva"] },
  { id: "entradas", title: "Entradas", direction: "IN", groups: GROUPS_BY_DIRECTION.IN },
];

type PageView = Pick<
  ConfiguredCashFlowView,
  | "month"
  | "cashMonth"
  | "categories"
  | "ledgerCheck"
  | "history"
  | "spendItems"
  | "incomeItems"
  | "entries"
  | "cards"
  | "merchantGroups"
  | "carriedInstallments"
>;

/**
 * "Para onde foi" em página própria (spec 2026-11-29-para-onde-foi-pagina): gastos, patrimônio e
 * entradas por grupo e categoria; cada categoria abre ali mesmo, várias ao mesmo tempo, com os 6
 * meses e os lançamentos. O que está aberto fica na URL (`?abrir=`), e tudo começa fechado.
 */
export function BreakdownPage({ view }: { view: PageView }) {
  const router = useRouter();
  const categories = useMemo(
    () => new Map<string, CategoryDef>(view.categories.map((category) => [category.key, category])),
    [view.categories],
  );
  const categoryOf = (key: string) => (key === B3_DIVIDENDS ? B3_CATEGORY : categories.get(key));
  const [open, setOpen] = useQueryState(
    "abrir",
    parseAsArrayOf(parseAsString).withDefault([]).withOptions({ history: "replace" }),
  );
  const opened = new Set(open);
  const setOpened = (keys: Iterable<string>) => {
    const next = [...new Set(keys)];
    void setOpen(next.length > 0 ? next : null);
  };

  // Chegando pelo link de uma categoria, ela já vem aberta e rola até ela.
  const [firstOpen] = useState(() => open[0] ?? null);
  useEffect(() => {
    if (firstOpen)
      document.getElementById(`categoria-${firstOpen}`)?.scrollIntoView({ block: "start" });
  }, [firstOpen]);

  const previousPoint = view.history.at(-2);
  const previous =
    previousPoint && previousPoint.month === addMonths(view.month, -1)
      ? previousPoint.totals
      : null;
  const leak = topLeak({ history: view.history, categories });
  const book = useMemo(() => groupBook(view.merchantGroups.rules), [view.merchantGroups.rules]);
  const month = view.cashMonth;
  const wealth = month.invested + month.reserveOut - month.reserveIn;

  // O que cada linha abre: a compra do cartão (categoria, repasse e grupo) ou o lançamento à mão.
  const cardItems = useMemo(() => {
    const map = new Map<string, CardItemView>();
    for (const bill of view.cards.bills)
      for (const item of bill.items) map.set(`CARTAO:${item.id}`, item);
    return map;
  }, [view.cards.bills]);
  const entries = useMemo(
    () =>
      new Map<string, CashEntry>(view.entries.map((entry) => [`LANCAMENTO:${entry.id}`, entry])),
    [view.entries],
  );
  const groupLabels = useMemo(
    () =>
      [
        ...new Set(
          [...cardItems.values()].map((item) => merchantGroup(item.description, book).label),
        ),
      ].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [cardItems, book],
  );
  const [card, setCard] = useState<CardItemView | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [entry, setEntry] = useState<CashEntry | null>(null);
  const [entryOpen, setEntryOpen] = useState(false);
  const selectable = (item: SpendItem) =>
    cardItems.has(item.id) || entries.has(item.id) || item.source === "B3";
  const select = (item: SpendItem) => {
    if (item.source === "B3") {
      router.push(dividendsHref(view.month));
      return;
    }
    const purchase = cardItems.get(item.id);
    if (purchase) {
      setCard(purchase);
      setCardOpen(true);
      return;
    }
    const manual = entries.get(item.id);
    if (manual) {
      setEntry(manual);
      setEntryOpen(true);
    }
  };

  return (
    <div className="grid gap-8">
      <section className="grid gap-4" aria-label="Resumo do mês">
        <dl className="grid grid-cols-2 gap-4">
          <Stat
            label="Patrimônio"
            value={
              <span className="grid">
                {money(wealth)}
                {wealth === 0 && view.ledgerCheck.purchases > 0 ? (
                  <span className="text-footnote font-normal text-muted-foreground">
                    A carteira comprou {money(view.ledgerCheck.purchases)} no mês, sem
                    Reinvestimento lançado.
                  </span>
                ) : null}
              </span>
            }
          />
          <Stat
            label="Sobrou para investir"
            value={
              <span className={cn(monthCapacity(month) < 0 && "text-loss")}>
                {money(monthCapacity(month))}
              </span>
            }
          />
        </dl>
        <DestinationBar
          destination={destinationSplit(month, view.carriedInstallments)}
          income={incomeSplit(month, categories)}
        />
      </section>

      {SECTIONS.map((section) => {
        const rows = categoryDeltas({
          current: month.totals,
          previous,
          categories,
          groups: section.groups,
          direction: section.direction,
        });
        if (rows.length === 0) return null;
        const items = section.direction === "OUT" ? view.spendItems : view.incomeItems;
        const total = rows.reduce((sum, row) => sum + row.amount, 0);
        const widest = rows[0]?.amount ?? 0;
        const keys = rows.map((row) => row.key);
        const allOpen = keys.every((key) => opened.has(key));
        return (
          <section key={section.id} className="grid gap-3" aria-labelledby={`secao-${section.id}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-2">
              <h2 id={`secao-${section.id}`} className="text-title-3">
                {section.title}{" "}
                <span className="text-muted-foreground tabular-nums">{money(total)}</span>
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setOpened(
                    allOpen ? open.filter((key) => !keys.includes(key)) : [...open, ...keys],
                  )
                }
              >
                {allOpen ? "Fechar tudo" : "Abrir tudo"}
              </Button>
            </div>

            {section.id === "gastos" && leak ? (
              <p className="flex items-start gap-2 rounded-xl bg-warn/8 px-3 py-2.5 text-footnote dark:bg-warn/10">
                <TrendingUpIcon className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden="true" />
                <span>
                  <span className="font-semibold">{categoryOf(leak.key)?.name}</span> está{" "}
                  {money(leak.increase)} acima da média{" "}
                  {leak.months === 1 ? "do mês anterior" : `dos ${leak.months} meses anteriores`}.
                </span>
              </p>
            ) : null}

            {section.groups.map((group) => {
              const ofGroup = rows.filter((row) => categoryOf(row.key)?.group === group);
              if (ofGroup.length === 0) return null;
              const subtotal = ofGroup.reduce((sum, row) => sum + row.amount, 0);
              return (
                <div key={group} className="grid gap-1">
                  <div className="flex items-baseline justify-between gap-4 px-2 text-footnote font-medium text-muted-foreground">
                    <span>{GROUP_LABELS[group]}</span>
                    <span className="tabular-nums">
                      {money(subtotal)}
                      {total > 0 ? ` · ${formatPercent(subtotal / total, 0)}` : ""}
                    </span>
                  </div>
                  <ul className="grid">
                    {ofGroup.map((row) => (
                      <CategoryRow
                        key={row.key}
                        row={row}
                        category={categoryOf(row.key)}
                        direction={section.direction}
                        share={total > 0 ? row.amount / total : null}
                        widest={widest}
                        open={opened.has(row.key)}
                        onToggle={() =>
                          setOpened(
                            opened.has(row.key)
                              ? open.filter((key) => key !== row.key)
                              : [...open, row.key],
                          )
                        }
                        view={view}
                        items={itemsOfCategory(items, row.key)}
                        categories={categories}
                        onSelect={select}
                        selectable={selectable}
                      />
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
        );
      })}

      <CardCategoryDialog
        item={card}
        open={cardOpen}
        onOpenChange={setCardOpen}
        categories={categories}
        book={book}
        groupLabels={groupLabels}
      />
      <EntryDialog
        open={entryOpen}
        onOpenChange={setEntryOpen}
        entry={entry}
        defaultDate=""
        categories={categories}
      />
    </div>
  );
}

/** A seta contra o mês anterior: no gasto, subir é vermelho; na entrada, subir é verde. */
function Delta({ delta, direction }: { delta: number | null; direction: Direction }) {
  if (delta === null || Math.abs(delta) < 0.005) return null;
  const up = delta > 0;
  const good = direction === "IN" ? up : !up;
  const Icon = up ? ArrowUpRightIcon : ArrowDownRightIcon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-footnote font-medium tabular-nums",
        good ? "text-gain" : "text-loss",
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

function CategoryRow({
  row,
  category,
  direction,
  share,
  widest,
  open,
  onToggle,
  view,
  items,
  categories,
  onSelect,
  selectable,
}: {
  row: CategoryDelta;
  category: CategoryDef | undefined;
  direction: Direction;
  share: number | null;
  widest: number;
  open: boolean;
  onToggle: () => void;
  view: PageView;
  items: SpendItem[];
  categories: ReadonlyMap<string, CategoryDef>;
  onSelect: (item: SpendItem) => void;
  selectable: (item: SpendItem) => boolean;
}) {
  const panelId = `painel-${row.key}`;
  return (
    <li id={`categoria-${row.key}`} className="scroll-mt-24">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="grid w-full gap-1.5 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex min-w-0 flex-1 items-center gap-3">
            {category ? (
              <CategoryTile
                icon={category.icon}
                group={category.group}
                b3={row.key === B3_DIVIDENDS}
                size="md"
              />
            ) : null}
            <span className="min-w-0 truncate text-sm font-medium">
              {category?.name ?? row.key}
            </span>
            {share !== null ? (
              <span className="text-footnote text-muted-foreground tabular-nums">
                {formatPercent(share, 0)}
              </span>
            ) : null}
          </span>
          <span className="ml-auto flex items-center gap-3">
            <Delta delta={row.delta} direction={direction} />
            <span className="text-sm font-medium tabular-nums">{money(row.amount)}</span>
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "size-4 text-muted-foreground transition-transform ease-snappy",
                open && "rotate-180",
              )}
            />
          </span>
        </span>
        {widest > 0 ? (
          <span aria-hidden="true" className="mr-7 ml-12 block h-1.5 rounded-full bg-muted">
            <span
              className={cn(
                "block h-full rounded-full",
                direction === "IN" ? "bg-chart-3" : "bg-chart-4",
              )}
              style={{ width: `${Math.max(0, row.amount / widest) * 100}%` }}
            />
          </span>
        ) : null}
      </button>
      {/* Só monta o conteúdo aberto: a página começa leve mesmo com 200 gastos no mês. */}
      {open ? (
        <div id={panelId} className="mb-3 ml-6 grid gap-5 border-l border-border/70 pt-2 pl-4">
          <CategoryPanel
            row={row}
            direction={direction}
            view={view}
            items={items}
            categories={categories}
            onSelect={onSelect}
            selectable={selectable}
          />
        </div>
      ) : null}
    </li>
  );
}

function CategoryPanel({
  row,
  direction,
  view,
  items,
  categories,
  onSelect,
  selectable,
}: {
  row: CategoryDelta;
  direction: Direction;
  view: PageView;
  items: SpendItem[];
  categories: ReadonlyMap<string, CategoryDef>;
  onSelect: (item: SpendItem) => void;
  selectable: (item: SpendItem) => boolean;
}) {
  const [by, setBy] = useState<"loja" | "data">("loja");
  const series = categorySeries(view.history.slice(-6), row.key);
  const highest = Math.max(0, ...series.map((point) => point.amount));
  const byDate = items.toSorted((a, b) => b.day.getTime() - a.day.getTime());
  return (
    <>
      {series.length > 1 ? (
        <section className="grid gap-1.5">
          <h3 className="text-footnote font-medium text-muted-foreground">
            Últimos {series.length} meses
          </h3>
          <ul className="grid gap-1">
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
                      direction === "IN" ? "bg-chart-3" : "bg-chart-4",
                      point.month !== view.month && "opacity-50",
                    )}
                    style={{
                      width: `${highest > 0 ? Math.max(0, point.amount / highest) * 100 : 0}%`,
                    }}
                  />
                </span>
                <span className="text-right font-medium tabular-nums">{money(point.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Sob o Reinvestimento, a conferência com a carteira (§5.7 da spec do fluxo de caixa). */}
      {row.key === "reinvestimento" ? (
        <p className="text-footnote text-muted-foreground">
          Na carteira: compras {money(view.ledgerCheck.purchases)} − vendas{" "}
          {money(view.ledgerCheck.sales)}.
        </p>
      ) : null}

      {row.key === B3_DIVIDENDS ? (
        <Button
          variant="outline"
          className="w-fit"
          nativeButton={false}
          render={<Link href={dividendsHref(view.month)} />}
        >
          Ver os proventos de {formatMonth(view.month)}
        </Button>
      ) : (
        <section className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-footnote font-medium text-muted-foreground">
              {items.length === 1 ? "1 lançamento" : `${items.length} lançamentos`}
            </h3>
            {direction === "OUT" && items.length > 1 ? (
              <SegmentedControl
                label="Ver os gastos"
                size="sm"
                value={by}
                onChange={setBy}
                options={[
                  { value: "loja", label: "Por loja" },
                  { value: "data", label: "Por data" },
                ]}
              />
            ) : null}
          </div>
          {items.length === 0 ? (
            <p className="text-footnote text-muted-foreground">Nenhum lançamento neste mês.</p>
          ) : (
            <SpendItemList
              items={by === "data" || direction === "IN" ? byDate : items}
              categories={categories}
              grouped={direction === "OUT" && by === "loja"}
              onSelect={onSelect}
              selectable={selectable}
            />
          )}
        </section>
      )}
    </>
  );
}

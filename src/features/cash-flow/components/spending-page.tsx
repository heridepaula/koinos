"use client";

import { ArrowDownRightIcon, ArrowUpRightIcon, ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsArrayOf, parseAsString, useQueryState } from "nuqs";
import { useEffect, useMemo, useState } from "react";
import { Sensitive } from "@/shared/components/sensitive";
import { Sparkline } from "@/shared/components/sparkline";
import { formatBRL, formatMonth } from "@/shared/lib/format";
import { addMonths } from "@/shared/lib/time";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import type { CardItemView } from "../domain/card-month";
import { B3_CATEGORY, GROUPS_BY_DIRECTION } from "../domain/categories";
import { B3_DIVIDENDS } from "../domain/constants";
import {
  categoryDeltas,
  categorySeries,
  CONSUMPTION_GROUPS,
  topLeak,
  type CategoryDelta,
  type HistoryPoint,
} from "../domain/insights";
import { groupBook, merchantGroup } from "../domain/merchant-groups";
import { itemsOfCategory, type SpendItem } from "../domain/spend-items";
import type { CashEntry, CategoryDef, Direction } from "../domain/types";
import type { ConfiguredCashFlowView } from "../domain/view";
import { CardCategoryDialog } from "./card-category-dialog";
import { CategoryTile } from "./category-tile";
import { dividendsHref } from "./format";
import { EntryDialog } from "./entry-dialog";
import { SpendItemList } from "./spend-item-list";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

/** Quantas lojas a categoria aberta mostra antes de "Ver mais" (comitê de 2026-11-29). */
const TOP_STORES = 5;
/** Os meses da tendência de cada linha. */
const TREND_MONTHS = 6;

type PageView = Pick<
  ConfiguredCashFlowView,
  | "month"
  | "cashMonth"
  | "categories"
  | "history"
  | "byPurchase"
  | "incomeItems"
  | "entries"
  | "merchantGroups"
>;

const previousOf = (history: readonly HistoryPoint[], month: string) => {
  const point = history.at(-2);
  return point && point.month === addMonths(month, -1) ? point : null;
};

/**
 * A página Gastos (comitê de 2026-11-29, que substituiu "Para onde foi"): o gasto do mês pela data
 * da compra, a variação contra o mês anterior e o ralo, uma linha por categoria com a tendência de
 * 6 meses, e as entradas no fim. Cada categoria abre ali mesmo (`?abrir=`), com as maiores lojas.
 */
export function SpendingPage({ view }: { view: PageView }) {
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
  const toggle = (key: string) => {
    const next = opened.has(key) ? open.filter((item) => item !== key) : [...open, key];
    void setOpen(next.length > 0 ? next : null);
  };

  // Chegando pelo link de uma categoria, ela já vem aberta e rola até ela.
  const [firstOpen] = useState(() => open[0] ?? null);
  useEffect(() => {
    if (firstOpen)
      document.getElementById(`categoria-${firstOpen}`)?.scrollIntoView({ block: "start" });
  }, [firstOpen]);

  const spending = view.byPurchase.history;
  const viewed = spending.at(-1);
  const before = previousOf(spending, view.month);
  const total = viewed?.consumption ?? 0;
  const change = before ? total - before.consumption : null;
  const leak = topLeak({ history: spending, categories });
  const rows = categoryDeltas({
    current: viewed?.totals ?? [],
    previous: before?.totals ?? null,
    categories,
    groups: CONSUMPTION_GROUPS,
  });
  const incomeBefore = previousOf(view.history, view.month);
  const income = categoryDeltas({
    current: view.cashMonth.totals,
    previous: incomeBefore?.totals ?? null,
    categories,
    groups: GROUPS_BY_DIRECTION.IN,
    direction: "IN",
  });
  const incomeTotal = income.reduce((sum, row) => sum + row.amount, 0);
  const previousLabel = formatMonth(addMonths(view.month, -1)).split(" ")[0];

  // O que cada linha abre: a compra do cartão (categoria, repasse e grupo) ou o lançamento à mão.
  const book = useMemo(() => groupBook(view.merchantGroups.rules), [view.merchantGroups.rules]);
  const cardItems = useMemo(
    () =>
      new Map<string, CardItemView>(
        view.byPurchase.cardItems.map((item) => [`CARTAO:${item.id}`, item]),
      ),
    [view.byPurchase.cardItems],
  );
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

  const list = (
    items: readonly CategoryDelta[],
    direction: Direction,
    history: readonly HistoryPoint[],
    source: readonly SpendItem[],
  ) => (
    <ul className="@container grid">
      {items.map((row) => (
        <CategoryRow
          key={row.key}
          row={row}
          category={categoryOf(row.key)}
          direction={direction}
          trend={categorySeries(history.slice(-TREND_MONTHS), row.key).map((point) => point.amount)}
          open={opened.has(row.key)}
          onToggle={() => toggle(row.key)}
          month={view.month}
          history={history}
          items={itemsOfCategory(source, row.key)}
          categories={categories}
          onSelect={select}
          selectable={selectable}
        />
      ))}
    </ul>
  );

  return (
    <div className="grid gap-8">
      <section className="grid gap-2" aria-label="O gasto do mês">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="text-display tabular-nums">{money(total)}</span>
          {change !== null && Math.abs(change) >= 0.005 ? (
            <Delta delta={change} direction="OUT" label={`vs. ${previousLabel}`} />
          ) : null}
        </div>
        <p className="text-subheadline text-muted-foreground">
          Compras do mês, pela data de cada uma.
        </p>
        {leak ? (
          <p className="text-subheadline">
            <span className="font-semibold">{categoryOf(leak.key)?.name}</span> subiu{" "}
            <span className="text-loss">{money(leak.increase)}</span> contra a média{" "}
            {leak.months === 1 ? "do mês anterior" : `dos ${leak.months} meses anteriores`}.
          </p>
        ) : null}
      </section>

      {rows.length === 0 ? (
        <p className="text-footnote text-muted-foreground">Nenhum gasto neste mês.</p>
      ) : (
        list(rows, "OUT", spending, view.byPurchase.items)
      )}

      {income.length > 0 ? (
        <section className="grid gap-2" aria-labelledby="secao-entradas">
          <h2 id="secao-entradas" className="flex items-baseline justify-between gap-3 px-2">
            <span className="text-title-3">Entradas</span>
            <span className="text-headline text-muted-foreground tabular-nums">
              {money(incomeTotal)}
            </span>
          </h2>
          {list(income, "IN", view.history, view.incomeItems)}
        </section>
      ) : null}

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
function Delta({
  delta,
  direction,
  label,
}: {
  delta: number | null;
  direction: Direction;
  label?: string;
}) {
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
      {label ? <span className="ml-1 font-normal text-muted-foreground">{label}</span> : null}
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
  trend,
  open,
  onToggle,
  month,
  history,
  items,
  categories,
  onSelect,
  selectable,
}: {
  row: CategoryDelta;
  category: CategoryDef | undefined;
  direction: Direction;
  trend: number[];
  open: boolean;
  onToggle: () => void;
  month: string;
  history: readonly HistoryPoint[];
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
        className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {category ? (
          <CategoryTile
            icon={category.icon}
            group={category.group}
            b3={row.key === B3_DIVIDENDS}
            size="md"
          />
        ) : null}
        <span className="grid min-w-0 flex-1">
          <span className="truncate text-sm font-medium">{category?.name ?? row.key}</span>
          <Delta delta={row.delta} direction={direction} />
        </span>
        {trend.length > 1 ? (
          <span
            className={cn(
              // No celular a tendência sai, para o nome da categoria caber.
              "hidden shrink-0 @min-[480px]:inline",
              direction === "IN" ? "text-chart-3" : "text-chart-4",
            )}
            aria-hidden="true"
          >
            <Sparkline values={trend} width={72} height={24} />
          </span>
        ) : null}
        <span className="shrink-0 text-right text-sm font-medium tabular-nums @min-[480px]:w-28">
          {money(row.amount)}
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform ease-snappy",
            open && "rotate-180",
          )}
        />
      </button>
      {/* Só monta o conteúdo aberto: a página começa leve mesmo com 200 gastos no mês. */}
      {open ? (
        <div id={panelId} className="mb-3 ml-6 grid gap-5 border-l border-border/70 pt-2 pl-4">
          <CategoryPanel
            row={row}
            direction={direction}
            month={month}
            history={history}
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
  month,
  history,
  items,
  categories,
  onSelect,
  selectable,
}: {
  row: CategoryDelta;
  direction: Direction;
  month: string;
  history: readonly HistoryPoint[];
  items: SpendItem[];
  categories: ReadonlyMap<string, CategoryDef>;
  onSelect: (item: SpendItem) => void;
  selectable: (item: SpendItem) => boolean;
}) {
  const [by, setBy] = useState<"loja" | "data">("loja");
  const series = categorySeries(history.slice(-TREND_MONTHS), row.key);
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
                      point.month !== month && "opacity-50",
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

      {row.key === B3_DIVIDENDS ? (
        <Button
          variant="outline"
          className="w-fit"
          nativeButton={false}
          render={<Link href={dividendsHref(month)} />}
        >
          Ver os proventos de {formatMonth(month)}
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
              limit={TOP_STORES}
              inCategory
              onSelect={onSelect}
              selectable={selectable}
            />
          )}
        </section>
      )}
    </>
  );
}

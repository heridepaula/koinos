"use client";

import { ChevronDownIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Stat } from "@/shared/components/metric";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatMonth, formatPercent } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { InstallmentItem } from "../domain/installments";
import { groupBook, merchantGroup } from "../domain/merchant-groups";
import type { CategoryDef } from "../domain/types";
import type { MerchantGroupsView } from "../domain/view";
import { CategoryTile } from "./category-tile";
import { MerchantGroupedList } from "./merchant-grouped-list";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;
const sum = (items: readonly InstallmentItem[]) =>
  items.reduce((total, item) => Math.round((total + item.amount) * 100) / 100, 0);

/**
 * Um mês futuro do fluxo de caixa (spec 2026-11-29-parcelas-a-vencer, escolha do dono): no mesmo
 * seletor dos meses, só a previsão das parcelas das compras já feitas: quanto do teto já está
 * comprometido, para onde vai por categoria e por loja, e a fatura prevista de cada cartão.
 */
export function ForecastMonth({
  month,
  items,
  budget,
  budgetMonth,
  categories: list,
  merchantGroups,
}: {
  month: string;
  items: readonly InstallmentItem[];
  /** As entradas do mês atual: a referência do teto, já que as do mês futuro não se sabem. */
  budget: number | null;
  budgetMonth: string;
  categories: readonly CategoryDef[];
  merchantGroups: MerchantGroupsView;
}) {
  const categories = useMemo(
    () => new Map<string, CategoryDef>(list.map((category) => [category.key, category])),
    [list],
  );
  const book = useMemo(() => groupBook(merchantGroups.rules), [merchantGroups.rules]);
  const committed = sum(items);
  const free = budget === null ? null : Math.round((budget - committed) * 100) / 100;
  const byCategory = groupBy(items, (item) => item.category);
  const byCard = groupBy(items, (item) => item.card);

  const row = (item: InstallmentItem) => (
    <div className="flex items-center gap-3 px-2 py-1.5">
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-sm font-medium">{item.description}</span>
        <span className="truncate text-footnote text-muted-foreground">
          {item.card} · parcela {item.number} de {item.total} · termina em{" "}
          {formatMonth(item.lastMonth)}
        </span>
      </span>
      <span className="text-sm font-medium tabular-nums">{money(item.amount)}</span>
    </div>
  );
  const byStore = (group: readonly InstallmentItem[]) => (
    <MerchantGroupedList
      entries={group.map((item) => {
        const store = merchantGroup(item.description, book);
        return {
          item,
          key: store.key,
          label: store.label,
          category: item.category,
          amount: item.amount,
        };
      })}
      categories={categories}
      signed={false}
      itemKey={(item) => `${item.id}#${item.number}`}
      renderItem={row}
    />
  );

  return (
    <div className="grid gap-8">
      <section className="grid gap-4" aria-label="Resumo da previsão">
        <p className="text-subheadline text-muted-foreground">
          Previsão de {formatMonth(month)}: só as parcelas das compras já feitas. Compras novas
          entram quando acontecerem.
        </p>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Stat label="Já comprometido" value={money(committed)} />
          <Stat
            label={`Das entradas de ${formatMonth(budgetMonth)}`}
            value={budget ? formatPercent(committed / budget, 0) : "—"}
          />
          {free !== null ? (
            <Stat
              label="Sobraria das entradas"
              value={<span className={cn(free < 0 && "text-loss")}>{money(free)}</span>}
            />
          ) : null}
        </dl>
        {budget ? (
          <div aria-hidden="true" className="h-2 rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-chart-5"
              style={{ width: `${Math.min(1, committed / budget) * 100}%` }}
            />
          </div>
        ) : null}
      </section>

      <section className="grid gap-2" aria-labelledby="para-onde-vai">
        <h2 id="para-onde-vai" className="border-b border-border/70 pb-2 text-title-3">
          Para onde vai
        </h2>
        <ul className="grid">
          {byCategory.map(([key, group]) => {
            const category = categories.get(key);
            return (
              <Expandable
                key={key}
                title={category?.name ?? "Outros gastos"}
                subtitle={parcelas(group.length)}
                amount={sum(group)}
                share={committed > 0 ? sum(group) / committed : null}
                tile={
                  category ? (
                    <CategoryTile icon={category.icon} group={category.group} size="md" />
                  ) : null
                }
              >
                {byStore(group)}
              </Expandable>
            );
          })}
        </ul>
      </section>

      <section className="grid gap-2" aria-labelledby="faturas-previstas">
        <h2 id="faturas-previstas" className="border-b border-border/70 pb-2 text-title-3">
          Faturas previstas
        </h2>
        <ul className="grid">
          {byCard.map(([card, group]) => (
            <Expandable
              key={card}
              title={`Fatura ${card}`}
              subtitle={parcelas(group.length)}
              amount={sum(group)}
              share={null}
              tile={null}
            >
              {byStore(group)}
            </Expandable>
          ))}
        </ul>
      </section>
    </div>
  );
}

const parcelas = (count: number) => (count === 1 ? "1 parcela" : `${count} parcelas`);

/** Agrupa e ordena do maior total para o menor. */
function groupBy(
  items: readonly InstallmentItem[],
  keyOf: (item: InstallmentItem) => string,
): [string, InstallmentItem[]][] {
  const groups = new Map<string, InstallmentItem[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return [...groups].sort((a, b) => sum(b[1]) - sum(a[1]));
}

function Expandable({
  title,
  subtitle,
  amount,
  share,
  tile,
  children,
}: {
  title: string;
  subtitle: string;
  amount: number;
  share: number | null;
  tile: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {tile}
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="truncate text-sm font-medium">{title}</span>
          <span className="text-footnote text-muted-foreground">
            {subtitle}
            {share !== null ? ` · ${formatPercent(share, 0)}` : ""}
          </span>
        </span>
        <span className="text-sm font-medium tabular-nums">{money(amount)}</span>
        <ChevronDownIcon
          aria-hidden="true"
          className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? <div className="mb-2 ml-6 border-l border-border/70 pl-2">{children}</div> : null}
    </li>
  );
}

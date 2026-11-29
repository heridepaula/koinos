"use client";

import { ChevronDownIcon, LayersIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatMonth, formatPercent } from "@/shared/lib/format";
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
import { installmentRelief, type InstallmentItem } from "../domain/installments";
import { groupBook, merchantGroup } from "../domain/merchant-groups";
import type { CategoryDef } from "../domain/types";
import type { ConfiguredCashFlowView } from "../domain/view";
import { InfoButton } from "./info-button";
import { MerchantGroupedList } from "./merchant-grouped-list";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

/** Quantos meses o card mostra; a folha mostra todos. */
const SHOWN_MONTHS = 6;

/**
 * As parcelas a vencer (spec 2026-11-29-parcelas-a-vencer): quanto das próximas faturas as compras
 * parceladas já feitas ocupam, mês a mês, contra o teto, e quando a pressão alivia. A folha abre
 * cada mês com as parcelas por loja.
 */
export function InstallmentsCard({
  view,
}: {
  view: Pick<ConfiguredCashFlowView, "installments" | "settings" | "categories" | "merchantGroups">;
}) {
  const outlook = view.installments;
  const [open, setOpen] = useState(false);
  const categories = useMemo(
    () => new Map<string, CategoryDef>(view.categories.map((category) => [category.key, category])),
    [view.categories],
  );
  const book = useMemo(() => groupBook(view.merchantGroups.rules), [view.merchantGroups.rules]);
  if (!outlook || outlook.months.length === 0) return null;
  const [next] = outlook.months;
  const budget = view.settings.monthlyBudget;
  const shown = outlook.months.slice(0, SHOWN_MONTHS);
  const highest = Math.max(...shown.map((month) => month.amount), budget ?? 0);
  const relief = installmentRelief(outlook.months);
  const lastMonth = outlook.months.at(-1)!.month;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="tile size-6 rounded-sm [--tile:var(--tile-pink)]">
            <LayersIcon className="size-3.5" aria-hidden="true" />
          </span>
          Parcelas a vencer
        </CardTitle>
        <CardDescription>
          {money(next!.amount)} já comprometidos na fatura de {formatMonth(next!.month)}
          {budget ? <> · {formatPercent(next!.amount / budget, 0)} do teto</> : null}.
        </CardDescription>
        <CardAction>
          <InfoButton title="Parcelas a vencer" label="Sobre as parcelas a vencer">
            <p>
              Cada parcela vem na fatura com &quot;n de N&quot; e o mesmo valor, então as que faltam
              são conhecidas: uma por fatura, até a última.
            </p>
            <p>
              É só o que já foi comprado. As compras novas, parceladas ou não, entram quando
              acontecerem. Os repasses ficam de fora.
            </p>
          </InfoButton>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        <ul className="grid gap-2" aria-label="Parcelas por fatura">
          {shown.map((month) => (
            <li
              key={month.month}
              className="grid grid-cols-[5.5rem_1fr_7rem] items-center gap-3 text-footnote"
            >
              <span className="text-muted-foreground first-letter:uppercase">
                {formatMonth(month.month)}
              </span>
              <span aria-hidden="true" className="relative h-2 rounded-full bg-muted">
                <span
                  className="block h-full rounded-full bg-chart-5"
                  style={{ width: `${highest > 0 ? (month.amount / highest) * 100 : 0}%` }}
                />
                {budget && highest > 0 ? (
                  <span
                    className="absolute -top-1 h-4 w-0.5 rounded-full bg-foreground/60"
                    style={{ left: `${Math.min(1, budget / highest) * 100}%` }}
                  />
                ) : null}
              </span>
              <span className="text-right font-medium tabular-nums">{money(month.amount)}</span>
            </li>
          ))}
        </ul>
        <div className="grid gap-1 text-footnote text-muted-foreground">
          {relief ? (
            <p>
              Em {formatMonth(relief.month)} as parcelas caem para {money(relief.amount)}: libera{" "}
              {money(relief.freed)} por mês.
            </p>
          ) : null}
          <p>
            {money(outlook.total)} em aberto, de {outlook.purchases}{" "}
            {outlook.purchases === 1 ? "compra" : "compras"}; a última parcela cai em{" "}
            {formatMonth(lastMonth)}.{budget ? " O traço é o teto do mês." : ""}
          </p>
        </div>
        <Button variant="outline" className="w-fit" onClick={() => setOpen(true)}>
          Ver as parcelas
        </Button>
      </CardContent>

      <ResponsiveDialog open={open} onOpenChange={setOpen}>
        <ResponsiveDialogContent className="sm:max-w-xl">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Parcelas a vencer</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              {money(outlook.total)} das compras parceladas já feitas, fatura a fatura.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody className="grid content-start gap-2">
            {outlook.months.map((month, index) => (
              <MonthSection
                key={month.month}
                month={month.month}
                amount={month.amount}
                items={month.items}
                categories={categories}
                book={book}
                startOpen={index === 0}
              />
            ))}
          </ResponsiveDialogBody>
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </Card>
  );
}

function MonthSection({
  month,
  amount,
  items,
  categories,
  book,
  startOpen,
}: {
  month: string;
  amount: number;
  items: readonly InstallmentItem[];
  categories: ReadonlyMap<string, CategoryDef>;
  book: ReturnType<typeof groupBook>;
  startOpen: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  return (
    <section className="grid">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="flex-1 text-sm font-medium first-letter:uppercase">
          {formatMonth(month)}
          <span className="font-normal text-muted-foreground">
            {" "}
            · {items.length} {items.length === 1 ? "parcela" : "parcelas"}
          </span>
        </span>
        <span className="text-sm font-medium tabular-nums">{money(amount)}</span>
        <ChevronDownIcon
          aria-hidden="true"
          className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? (
        <div className="ml-4 border-l border-border/70 pl-2">
          <MerchantGroupedList
            entries={items.map((item) => {
              const group = merchantGroup(item.description, book);
              return {
                item,
                key: group.key,
                label: group.label,
                category: item.category,
                amount: item.amount,
              };
            })}
            categories={categories}
            signed={false}
            itemKey={(item) => `${item.id}#${item.number}`}
            renderItem={(item) => (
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
            )}
          />
        </div>
      ) : null}
    </section>
  );
}

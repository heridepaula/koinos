"use client";

import { ChevronRightIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatMonth, formatPercent } from "@/shared/lib/format";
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
import { topVillains, type Villain } from "../domain/spend-items";
import type { CategoryDef } from "../domain/types";
import type { ConfiguredCashFlowView } from "../domain/view";
import { CategoryTile } from "./category-tile";
import { InfoButton } from "./info-button";
import { SpendItemList } from "./spend-item-list";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

const countText = (count: number) => (count === 1 ? "1 gasto" : `${count} gastos`);

/**
 * "Maiores vilões do mês" (spec redesign §5): os lugares onde o dinheiro mais escorreu, com as compras
 * do mesmo estabelecimento juntas. Cada linha abre os gastos dela.
 */
export function VillainsCard({
  view,
}: {
  view: Pick<
    ConfiguredCashFlowView,
    "month" | "isCurrent" | "categories" | "cashMonth" | "spendItems"
  >;
}) {
  const categories = useMemo(
    () => new Map<string, CategoryDef>(view.categories.map((category) => [category.key, category])),
    [view.categories],
  );
  const villains = topVillains({
    items: view.spendItems,
    categories,
    consumption: view.cashMonth.consumption,
  });
  // O vilão fica guardado ao fechar, para o conteúdo não sumir durante a animação de saída.
  const [chosen, setChosen] = useState<Villain | null>(null);
  const [open, setOpen] = useState(false);
  if (villains.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Maiores vilões do mês</CardTitle>
        <CardDescription>
          Onde o dinheiro mais escorreu{view.isCurrent ? " até agora" : ""}, com as compras do mesmo
          lugar juntas.
        </CardDescription>
        <CardAction>
          <InfoButton title="Maiores vilões do mês" label="Sobre os maiores vilões do mês">
            <p>
              Os gastos de consumo (essencial e estilo de vida) do mês, somados pelo
              estabelecimento: vinte pedidos pequenos no mesmo aplicativo pesam como uma compra
              grande. Os estornos descontam do lugar.
            </p>
            <p>
              Entram os lançamentos à mão, as compras das faturas que fecharam no mês e os Pix e
              boletos da conta. As compras da fatura ainda aberta entram quando ela fechar.
            </p>
          </InfoButton>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ol className="grid">
          {villains.map((villain, index) => {
            const category = categories.get(villain.category);
            return (
              <li key={villain.merchant}>
                <button
                  type="button"
                  onClick={() => {
                    setChosen(villain);
                    setOpen(true);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className="w-4 shrink-0 text-center text-footnote font-semibold text-muted-foreground tabular-nums">
                    {index + 1}
                  </span>
                  {category ? (
                    <CategoryTile icon={category.icon} group={category.group} size="md" />
                  ) : null}
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="truncate text-sm font-medium">{villain.label}</span>
                    <span className="truncate text-footnote text-muted-foreground">
                      {countText(villain.count)} · {category?.name ?? "Outros gastos"}
                    </span>
                  </span>
                  <span className="grid justify-items-end gap-0.5">
                    <span className="text-sm font-medium tabular-nums">{money(villain.total)}</span>
                    {villain.share !== null ? (
                      <span className="text-footnote text-muted-foreground tabular-nums">
                        {formatPercent(villain.share, 0)} dos gastos
                      </span>
                    ) : null}
                  </span>
                  <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ol>
      </CardContent>

      <ResponsiveDialog open={open} onOpenChange={setOpen}>
        <ResponsiveDialogContent className="sm:max-w-lg">
          {chosen ? (
            <>
              <ResponsiveDialogHeader>
                <ResponsiveDialogTitle>{chosen.label}</ResponsiveDialogTitle>
                <ResponsiveDialogDescription>
                  {countText(chosen.count)} em {formatMonth(view.month)}
                </ResponsiveDialogDescription>
              </ResponsiveDialogHeader>
              <ResponsiveDialogBody className="grid content-start gap-4">
                <span className="text-title-1 tabular-nums">{money(chosen.total)}</span>
                <SpendItemList items={chosen.items} categories={categories} withCategory />
              </ResponsiveDialogBody>
            </>
          ) : null}
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </Card>
  );
}

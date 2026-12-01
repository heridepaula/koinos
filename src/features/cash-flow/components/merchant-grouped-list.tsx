import { ChevronDownIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { CategoryDef } from "../domain/types";
import { CategoryTile } from "./category-tile";

// Só usado dentro de componentes cliente (a fatura, o detalhe da categoria): sem "use client".

export type GroupedEntry<T> = {
  item: T;
  /** A chave do grupo: as compras com a mesma chave ficam numa linha. */
  key: string;
  label: string;
  category: string;
  /** Positivo no gasto; negativo num estorno. */
  amount: number;
};

type Group<T> = { key: string; label: string; entries: GroupedEntry<T>[]; total: number };

/**
 * As compras agrupadas por estabelecimento (spec cartões §14): uma linha por loja com o total e a
 * quantidade, do maior total para o menor, que abre as compras dela. Uma loja com uma compra só
 * fica como linha normal.
 */
export function MerchantGroupedList<T>({
  entries,
  categories,
  renderItem,
  itemKey,
  signed = true,
  limit,
  inCategory = false,
}: {
  entries: readonly GroupedEntry<T>[];
  categories: ReadonlyMap<string, CategoryDef>;
  renderItem: (item: T) => ReactNode;
  itemKey: (item: T) => string;
  /** "−" na frente do gasto, como na fatura; sem ele, o valor puro, como na lista da categoria. */
  signed?: boolean;
  /** Quantas lojas mostrar antes de "Ver todas" (comitê de 2026-11-29); sem ele, todas. */
  limit?: number;
  /** Dentro de uma categoria: sem o ícone e sem o nome dela em cada loja (seria repetição). */
  inCategory?: boolean;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [all, setAll] = useState(false);
  const groups = new Map<string, Group<T>>();
  for (const entry of entries) {
    const group = groups.get(entry.key) ?? {
      key: entry.key,
      label: entry.label,
      entries: [],
      total: 0,
    };
    group.entries.push(entry);
    group.total += entry.amount;
    groups.set(entry.key, group);
  }
  const sorted = [...groups.values()].sort(
    (a, b) => b.total - a.total || a.label.localeCompare(b.label, "pt-BR"),
  );
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const shown = limit !== undefined && !all ? sorted.slice(0, limit) : sorted;
  const hidden = sorted.length - shown.length;
  return (
    <ul className="grid">
      {shown.map((group) => {
        if (group.entries.length === 1) {
          const item = group.entries[0]!.item;
          return <li key={itemKey(item)}>{renderItem(item)}</li>;
        }
        const expanded = open.has(group.key);
        const biggest = group.entries.toSorted((a, b) => b.amount - a.amount)[0]!;
        const category = categories.get(biggest.category);
        const several = new Set(group.entries.map((entry) => entry.category)).size > 1;
        const charges = group.entries.filter((entry) => entry.amount > 0).length;
        return (
          <li key={group.key}>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => toggle(group.key)}
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {category && !inCategory ? (
                <CategoryTile icon={category.icon} group={category.group} size="md" />
              ) : null}
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate text-sm font-medium">{group.label}</span>
                <span className="truncate text-footnote text-muted-foreground">
                  {charges === 1 ? "1 compra" : `${charges} compras`}
                  {inCategory
                    ? ""
                    : ` · ${several ? "várias categorias" : (category?.name ?? "Outros gastos")}`}
                </span>
              </span>
              <span className="font-medium tabular-nums">
                <Sensitive>
                  {group.total < 0 ? "+" : signed ? "−" : ""}
                  {formatBRL(Math.abs(group.total))}
                </Sensitive>
              </span>
              <ChevronDownIcon
                aria-hidden="true"
                className={cn(
                  "size-4 text-muted-foreground transition-transform ease-snappy",
                  expanded && "rotate-180",
                )}
              />
            </button>
            {expanded ? (
              <ul className="ml-6 grid border-l border-border/70 pl-2">
                {group.entries
                  .toSorted((a, b) => b.amount - a.amount)
                  .map((entry) => (
                    <li key={itemKey(entry.item)}>{renderItem(entry.item)}</li>
                  ))}
              </ul>
            ) : null}
          </li>
        );
      })}
      {hidden > 0 ? (
        <li>
          <button
            type="button"
            onClick={() => setAll(true)}
            className="w-full rounded-xl px-2 py-2.5 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            Ver {hidden === 1 ? "mais 1 loja" : `mais ${hidden} lojas`}
          </button>
        </li>
      ) : null}
    </ul>
  );
}

import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { SpendItem, SpendSource } from "../domain/spend-items";
import type { CategoryDef } from "../domain/types";
import { CategoryTile } from "./category-tile";
import { MerchantGroupedList } from "./merchant-grouped-list";

const dayLabel = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "UTC",
});

const SOURCE_LABELS: Record<SpendSource, string> = {
  LANCAMENTO: "Lançamento",
  CARTAO: "Cartão",
  FATURA: "Fatura",
  CONTA: "Conta",
};

/**
 * Os gastos um a um: o dia, o que foi e de onde veio (o cartão, a conta ou o lançamento), com o
 * valor; um estorno em verde, com "+". `withCategory` mostra a categoria de cada um (nos vilões,
 * que juntam categorias).
 */
export function SpendItemList({
  items,
  categories,
  withCategory = false,
  grouped = false,
}: {
  items: readonly SpendItem[];
  categories: ReadonlyMap<string, CategoryDef>;
  withCategory?: boolean;
  /** Junta os gastos da mesma loja numa linha que abre (spec cartões §14). */
  grouped?: boolean;
}) {
  if (grouped) {
    return (
      <MerchantGroupedList
        entries={items.map((item) => ({
          item,
          key: item.merchant,
          label: item.merchantLabel || (categories.get(item.category)?.name ?? "Sem descrição"),
          category: item.category,
          amount: item.amount,
        }))}
        categories={categories}
        itemKey={(item) => item.id}
        renderItem={(item) => (
          <SpendItemList items={[item]} categories={categories} withCategory={withCategory} />
        )}
      />
    );
  }
  return (
    <ul className="grid gap-1">
      {items.map((item) => {
        const category = categories.get(item.category);
        const refund = item.amount < 0;
        const details = [
          dayLabel.format(item.day),
          item.origin ?? SOURCE_LABELS[item.source],
          withCategory ? (category?.name ?? "Outros gastos") : null,
          item.installment ? `parcela ${item.installment}` : null,
          refund ? "estorno" : null,
        ].filter(Boolean);
        return (
          <li key={item.id} className="flex items-center gap-3 py-1.5">
            {withCategory && category ? (
              <CategoryTile icon={category.icon} group={category.group} />
            ) : null}
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="truncate text-sm font-medium">
                {item.description ?? category?.name ?? "Sem descrição"}
              </span>
              <span className="truncate text-footnote text-muted-foreground">
                {details.join(" · ")}
              </span>
            </span>
            <span className={cn("text-sm font-medium tabular-nums", refund && "text-gain")}>
              <Sensitive>
                {refund ? "+" : ""}
                {formatBRL(Math.abs(item.amount))}
              </Sensitive>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

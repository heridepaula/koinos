import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { SpendItem, SpendSource } from "../domain/spend-items";
import type { CategoryDef } from "../domain/types";
import { CategoryTile } from "./category-tile";
import { InstallmentStrip } from "./installment-visuals";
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
  B3: "B3",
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
  onSelect,
  selectable,
  limit,
  inCategory = false,
}: {
  items: readonly SpendItem[];
  categories: ReadonlyMap<string, CategoryDef>;
  withCategory?: boolean;
  /** Junta os gastos da mesma loja numa linha que abre (spec cartões §14). */
  grouped?: boolean;
  /** Torna a linha tocável (a página Para onde foi abre a compra ou o lançamento). */
  onSelect?: (item: SpendItem) => void;
  /** Quais linhas abrem algo; sem ele, todas (com `onSelect`). */
  selectable?: (item: SpendItem) => boolean;
  /** Agrupado: quantas lojas antes de "Ver mais". */
  limit?: number;
  /** Agrupado dentro de uma categoria: sem repetir o nome dela em cada loja. */
  inCategory?: boolean;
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
        signed={false}
        limit={limit}
        inCategory={inCategory}
        itemKey={(item) => item.id}
        renderItem={(item) => (
          <SpendItemList
            items={[item]}
            categories={categories}
            withCategory={withCategory}
            onSelect={onSelect}
            selectable={selectable}
          />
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
        const body = (
          <>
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
              <InstallmentStrip installment={item.installment} className="mt-0.5" />
            </span>
            <span className={cn("text-sm font-medium tabular-nums", refund && "text-gain")}>
              <Sensitive>
                {refund ? "+" : ""}
                {formatBRL(Math.abs(item.amount))}
              </Sensitive>
            </span>
          </>
        );
        return (
          <li key={item.id}>
            {onSelect && (selectable?.(item) ?? true) ? (
              <button
                type="button"
                onClick={() => onSelect(item)}
                className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {body}
              </button>
            ) : (
              <div className="flex items-center gap-3 py-1.5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

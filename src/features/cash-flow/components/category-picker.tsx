import { cn } from "@/shared/lib/utils";
import { GROUP_LABELS, GROUPS_BY_DIRECTION, pickableCategories } from "../domain/categories";
import type { CategoryDef, Direction } from "../domain/types";
import { CategoryTile } from "./category-tile";

// Só usado dentro de componentes de cliente (o formulário do lançamento): sem "use client" próprio.

/**
 * As categorias de um sentido como uma grade de azulejos, por grupo. São radios nativos de um só
 * `name`: as setas andam entre eles e o leitor de tela anuncia "1 de 24".
 */
export function CategoryPicker({
  categories,
  direction,
  value,
  onChange,
  keep,
  name,
  invalid = false,
  only,
}: {
  categories: ReadonlyMap<string, CategoryDef>;
  direction: Direction;
  value: string;
  onChange: (key: string) => void;
  /** A categoria do lançamento que se edita: aparece mesmo escondida ou arquivada. */
  keep?: string;
  name: string;
  invalid?: boolean;
  /** Só as categorias que passam no filtro (a compra do cartão só vai para gasto). */
  only?: (category: CategoryDef) => boolean;
}) {
  const list = pickableCategories(categories, direction, keep).filter(
    (category) => !only || only(category),
  );
  return (
    <div className="@container/picker grid gap-4" aria-invalid={invalid || undefined}>
      {GROUPS_BY_DIRECTION[direction].map((group) => {
        const items = list.filter((category) => category.group === group);
        if (items.length === 0) return null;
        return (
          <fieldset key={group} className="grid gap-2">
            <legend className="mb-2 text-footnote font-medium text-muted-foreground">
              {GROUP_LABELS[group]}
            </legend>
            <div className="grid grid-cols-3 gap-2 @min-[420px]/picker:grid-cols-4">
              {items.map((category) => (
                <label
                  key={category.key}
                  title={category.help ?? undefined}
                  className={cn(
                    "flex min-h-20 cursor-pointer flex-col items-center justify-start gap-1.5 rounded-xl border border-border/70 p-2 text-center text-caption transition-colors",
                    "hover:bg-muted/60 has-[:checked]:border-primary has-[:checked]:bg-primary/8",
                    "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                  )}
                >
                  <input
                    type="radio"
                    name={name}
                    value={category.key}
                    checked={value === category.key}
                    onChange={() => onChange(category.key)}
                    className="sr-only"
                  />
                  <CategoryTile icon={category.icon} group={category.group} size="md" />
                  <span className="line-clamp-2 leading-tight">{category.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

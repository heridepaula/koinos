import { cn } from "@/shared/lib/utils";
import { CATEGORY_ICON_KEYS, type CategoryIconKey } from "../domain/icon-keys";
import type { CategoryGroup } from "../domain/types";
import { CATEGORY_ICON_LABELS, CATEGORY_ICONS, GROUP_TILE } from "./category-icons";

// Só usado dentro do formulário da categoria (cliente): sem "use client" próprio.

/** Os ícones da lista curada numa grade de radios nativos (as setas andam entre eles). */
export function IconPicker({
  value,
  onChange,
  group,
  name,
}: {
  value: CategoryIconKey;
  onChange: (icon: CategoryIconKey) => void;
  /** A cor do grupo escolhido, para ver o azulejo como vai ficar. */
  group: CategoryGroup;
  name: string;
}) {
  return (
    <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
      {CATEGORY_ICON_KEYS.map((key) => {
        const Icon = CATEGORY_ICONS[key];
        return (
          <label
            key={key}
            title={CATEGORY_ICON_LABELS[key]}
            className={cn(
              "flex aspect-square cursor-pointer items-center justify-center rounded-xl border border-border/70 transition-colors",
              "hover:bg-muted/60 has-[:checked]:border-primary has-[:checked]:bg-primary/8",
              "has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
            )}
          >
            <input
              type="radio"
              name={name}
              value={key}
              checked={value === key}
              onChange={() => onChange(key)}
              className="sr-only"
              aria-label={CATEGORY_ICON_LABELS[key]}
            />
            <span className={cn("tile size-8 rounded-md", GROUP_TILE[group])}>
              <Icon className="size-4" aria-hidden="true" />
            </span>
          </label>
        );
      })}
    </div>
  );
}

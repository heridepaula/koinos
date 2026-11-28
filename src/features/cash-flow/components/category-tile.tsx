import { cn } from "@/shared/lib/utils";
import type { CategoryIconKey } from "../domain/icon-keys";
import type { CategoryGroup } from "../domain/types";
import { B3_TILE, CATEGORY_ICONS, GROUP_TILE } from "./category-icons";

/** O azulejo de uma categoria: o ícone dela sobre a cor do grupo (ou a dos proventos da B3). */
export function CategoryTile({
  icon,
  group,
  b3 = false,
  size = "sm",
  className,
}: {
  icon: CategoryIconKey;
  group: CategoryGroup;
  b3?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const Icon = CATEGORY_ICONS[icon];
  return (
    <span
      className={cn(
        "tile shrink-0",
        size === "sm" ? "size-6 rounded-sm" : "size-9 rounded-md",
        b3 ? B3_TILE : GROUP_TILE[group],
        className,
      )}
    >
      <Icon className={size === "sm" ? "size-3.5" : "size-4.5"} aria-hidden="true" />
    </span>
  );
}

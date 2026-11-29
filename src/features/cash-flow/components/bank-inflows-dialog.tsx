import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { Sensitive } from "@/shared/components/sensitive";
import { actionErrorMessage } from "@/shared/lib/action-error";
import { formatBRL } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/shared/ui/responsive-dialog";
import { Spinner } from "@/shared/ui/spinner";
import { Switch } from "@/shared/ui/switch";
import { setInflowCategoryAction } from "../actions";
import { INFLOW_IGNORED, isInflowCategory } from "../domain/bank-inflows";
import type { CardItemView } from "../domain/card-month";
import type { CategoryDef } from "../domain/types";
import { CategoryPicker } from "./category-picker";
import { CategoryTile } from "./category-tile";

// Só usado dentro da lista de lançamentos (cliente): sem "use client" próprio.

const dayLabel = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
});

/**
 * As entradas Pix e TED da conta no mês (spec cartões §15): as que contam como entrada (o plano de
 * saúde sozinho, o resto pela escolha do dono) e as ignoradas. Tocar numa escolhe a categoria.
 */
export function BankInflowsDialog({
  items,
  amount,
  open,
  onOpenChange,
  categories,
}: {
  items: readonly CardItemView[];
  amount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: ReadonlyMap<string, CategoryDef>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const editing = items.find((item) => item.id === editingId) ?? null;
  const counted = items.filter((item) => item.category !== INFLOW_IGNORED);
  const ignored = items.filter((item) => item.category === INFLOW_IGNORED);
  const row = (item: CardItemView) => {
    const category = categories.get(item.category);
    const skip = item.category === INFLOW_IGNORED;
    return (
      <li key={item.id}>
        <button
          type="button"
          onClick={() => {
            setEditingId(item.id);
            setEditOpen(true);
          }}
          className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {category ? <CategoryTile icon={category.icon} group={category.group} size="md" /> : null}
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="truncate text-sm font-medium">{item.description}</span>
            <span className="text-footnote text-muted-foreground">
              {dayLabel.format(item.day)} · {skip ? "Ignorada" : (category?.name ?? "Entrada")}
            </span>
          </span>
          <span
            className={cn("font-medium tabular-nums", skip ? "text-muted-foreground" : "text-gain")}
          >
            <Sensitive>+{formatBRL(item.amount)}</Sensitive>
          </span>
        </button>
      </li>
    );
  };
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-2xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Entradas da conta</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Os Pix e TED recebidos no mês. O reembolso do plano de saúde conta sozinho; as outras
            entradas só contam quando você escolhe a categoria.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="grid gap-6">
          <p className="text-sm">
            Contam no mês: <Sensitive>{formatBRL(amount)}</Sensitive>
          </p>
          {counted.length > 0 ? (
            <section className="grid gap-1">
              <h3 className="text-headline">Contam ({counted.length})</h3>
              <ul className="grid">{counted.map(row)}</ul>
            </section>
          ) : null}
          {ignored.length > 0 ? (
            <section className="grid gap-1">
              <h3 className="text-headline">Ignoradas ({ignored.length})</h3>
              <p className="text-footnote text-muted-foreground">
                Salário, Pix de pessoas e outras entradas ficam fora até você escolher a categoria.
              </p>
              <ul className="grid">{ignored.map(row)}</ul>
            </section>
          ) : null}
        </ResponsiveDialogBody>
      </ResponsiveDialogContent>
      <InflowCategoryDialog
        item={editing}
        open={editOpen}
        onOpenChange={setEditOpen}
        categories={categories}
      />
    </ResponsiveDialog>
  );
}

/** A categoria de uma entrada: de entrada, ou ignorar; só esta ou as próximas do mesmo pagador. */
function InflowCategoryDialog({
  item,
  open,
  onOpenChange,
  categories,
}: {
  item: CardItemView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: ReadonlyMap<string, CategoryDef>;
}) {
  const [category, setCategory] = useState("");
  const [count, setCount] = useState(true);
  const [payer, setPayer] = useState(true);
  const [shownFor, setShownFor] = useState<string | null>(null);
  if (item && shownFor !== item.id) {
    setShownFor(item.id);
    const skip = item.category === INFLOW_IGNORED;
    setCount(!skip);
    setCategory(skip ? "" : item.category);
    setPayer(item.merchantKey !== "");
  }
  const { execute, isPending } = useAction(setInflowCategoryAction, {
    onSuccess: () => {
      toast.success(count ? "Entrada classificada." : "Entrada ignorada.");
      onOpenChange(false);
    },
    onError: ({ error }) => toast.error(actionErrorMessage(error)),
  });
  if (!item) return null;
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Entrada na conta</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{item.description}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="grid gap-5">
          <label className="flex items-start justify-between gap-4 text-sm">
            <span className="grid gap-0.5">
              <span className="font-medium">Contar como entrada do mês</span>
              <span className="text-footnote text-muted-foreground">
                Desligado, ela fica fora do fluxo de caixa (ex.: salário já lançado à mão).
              </span>
            </span>
            <Switch checked={count} onCheckedChange={setCount} />
          </label>
          {count ? (
            <CategoryPicker
              categories={categories}
              direction="IN"
              value={category}
              onChange={setCategory}
              keep={item.category === INFLOW_IGNORED ? undefined : item.category}
              name="inflow-category"
              only={(candidate) => isInflowCategory(candidate)}
            />
          ) : null}
          {item.merchantKey !== "" ? (
            <label className="flex items-center justify-between gap-4 text-sm">
              <span>Fazer o mesmo nas próximas deste pagador</span>
              <Switch checked={payer} onCheckedChange={setPayer} />
            </label>
          ) : null}
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <Button
            disabled={isPending || (count && category === "")}
            onClick={() =>
              execute({
                id: item.id,
                category: count ? category : INFLOW_IGNORED,
                scope: payer ? "MERCHANT" : "TX",
              })
            }
          >
            {isPending ? <Spinner /> : null}
            Salvar
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

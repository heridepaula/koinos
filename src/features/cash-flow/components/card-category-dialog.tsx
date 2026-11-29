import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { actionErrorMessage } from "@/shared/lib/action-error";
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
import { setCardCategoryAction } from "../actions";
import { isCardCategory } from "../domain/card-categories";
import type { CardItemView } from "../domain/card-month";
import type { CategoryDef } from "../domain/types";
import { CategoryPicker } from "./category-picker";

// Só usado dentro da folha da fatura (cliente): sem "use client" próprio.

/**
 * A troca de categoria de uma compra do cartão (spec cartões §8): as categorias de gasto e, com o
 * estabelecimento conhecido, "usar também nas próximas" (ligado: a Pluggy erra sempre igual).
 */
export function CardCategoryDialog({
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
  const [merchant, setMerchant] = useState(true);
  const [passThrough, setPassThrough] = useState(false);
  const [shownFor, setShownFor] = useState<string | null>(null);
  // Uma compra nova na folha: a escolha volta para a categoria dela.
  if (item && shownFor !== item.id) {
    setShownFor(item.id);
    setCategory(item.category);
    setMerchant(item.merchantKey !== "");
    setPassThrough(item.passThrough);
  }
  const { execute, isPending } = useAction(setCardCategoryAction, {
    onSuccess: () => {
      toast.success(passThrough ? "Marcada como repasse." : "Categoria trocada.");
      onOpenChange(false);
    },
    onError: ({ error }) => toast.error(actionErrorMessage(error)),
  });
  if (!item) return null;
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Compra no cartão</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{item.description}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="grid gap-5">
          {/* Repasse (spec cartões §13): a compra foi para outra pessoa, que devolveu o dinheiro. */}
          <label className="flex items-start justify-between gap-4 text-sm">
            <span className="grid gap-0.5">
              <span className="font-medium">Paguei por outra pessoa e ela me devolveu</span>
              <span className="text-footnote text-muted-foreground">
                Sai dos gastos e da fatura do mês: o dinheiro saiu e voltou.
              </span>
            </span>
            <Switch checked={passThrough} onCheckedChange={setPassThrough} />
          </label>
          {passThrough ? null : (
            <CategoryPicker
              categories={categories}
              direction="OUT"
              value={category}
              onChange={setCategory}
              keep={item.category}
              name="card-category"
              only={isCardCategory}
            />
          )}
          {item.merchantKey !== "" ? (
            <label className="flex items-start justify-between gap-4 text-sm">
              <span className="grid gap-0.5">
                <span>
                  {passThrough
                    ? `Fazer o mesmo nas próximas de ${item.merchantKey}`
                    : `Usar também nas próximas de ${item.merchantKey}`}
                </span>
                {passThrough ? (
                  <span className="text-footnote text-muted-foreground">
                    Só quando você adiantar o mesmo valor na fatura, no mesmo dia ou no seguinte. As
                    outras compras de lá continuam como gasto.
                  </span>
                ) : null}
              </span>
              <Switch checked={merchant} onCheckedChange={setMerchant} />
            </label>
          ) : null}
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <Button
            disabled={isPending || category === ""}
            onClick={() =>
              execute({
                id: item.id,
                category,
                scope: merchant ? "MERCHANT" : "TX",
                passThrough,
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

import { Trash2Icon } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { actionErrorMessage } from "@/shared/lib/action-error";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";
import { Spinner } from "@/shared/ui/spinner";
import { deleteCashFlowEntryAction } from "../actions";

// Só usado dentro do formulário do lançamento (cliente): sem "use client" próprio.

/** Excluir com a confirmação do iOS, no rodapé do formulário do lançamento. */
export function DeleteEntryButton({
  id,
  label,
  onDeleted,
}: {
  id: string;
  /** "Mercado de 12 de novembro", para a confirmação. */
  label: string;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { execute, isPending } = useAction(deleteCashFlowEntryAction, {
    onSuccess: () => {
      toast.success("Lançamento excluído.");
      setOpen(false);
      onDeleted();
    },
    onError: ({ error }) => toast.error(actionErrorMessage(error)),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="ghost" className="text-loss" />}>
        <Trash2Icon />
        Excluir lançamento
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir lançamento?</AlertDialogTitle>
          <AlertDialogDescription>
            {label}. O saldo dos meses seguintes é refeito sem ele.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isPending}
            onClick={() => execute({ id })}
          >
            {isPending ? <Spinner /> : null}
            Excluir
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

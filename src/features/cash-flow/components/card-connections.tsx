import { CreditCardIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import {
  connectCardItemAction,
  refreshCardItemsAction,
  removeCardItemAction,
} from "@/features/credit-cards/actions";
import { actionErrorMessage } from "@/shared/lib/action-error";
import { cn } from "@/shared/lib/utils";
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
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Spinner } from "@/shared/ui/spinner";
import type { CardConnectionView } from "../domain/view";
import { connectionStatusText } from "./format";

// Só usado dentro do Configurar (cliente): sem "use client" próprio.

function RemoveButton({ conn }: { conn: CardConnectionView }) {
  const [open, setOpen] = useState(false);
  const remove = useAction(removeCardItemAction, {
    onSuccess: () => {
      toast.success("Conexão removida.");
      setOpen(false);
    },
    onError: ({ error }) => toast.error(actionErrorMessage(error)),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={`Remover ${conn.label}`} />}
      >
        <Trash2Icon />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remover {conn.label}?</AlertDialogTitle>
          <AlertDialogDescription>
            As faturas e as compras deste item saem do fluxo de caixa, e o saldo dos meses é refeito
            sem elas. Na Pluggy, nada muda.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.execute({ id: conn.id })}
          >
            {remove.isPending ? <Spinner /> : null}
            Remover
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * "Cartões de crédito" no Configurar (spec cartões §8): as conexões com o estado da leitura, "Ler
 * agora", remover, e o campo do ID do item do Meu Pluggy.
 */
export function CardConnections({
  enabled,
  connections,
}: {
  enabled: boolean;
  connections: CardConnectionView[];
}) {
  const [itemId, setItemId] = useState("");
  const connect = useAction(connectCardItemAction, {
    onSuccess: () => {
      toast.success("Cartão conectado. A primeira leitura leva alguns minutos.");
      setItemId("");
    },
    onError: ({ error }) => toast.error(actionErrorMessage(error)),
  });
  const refreshAll = useAction(refreshCardItemsAction, {
    onSuccess: ({ data }) =>
      toast.success(
        data?.count
          ? "Lendo a Pluggy. Recarregue em alguns minutos."
          : "Lido há pouco; espere uns minutos.",
      ),
    onError: ({ error }) => toast.error(actionErrorMessage(error)),
  });

  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-headline">Cartões de crédito</h3>
        {connections.length > 0 && enabled ? (
          <Button
            variant="outline"
            size="sm"
            disabled={refreshAll.isPending || !connections.some((conn) => conn.canRefresh)}
            onClick={() => refreshAll.execute()}
          >
            {refreshAll.isPending ? <Spinner /> : <RefreshCwIcon />}
            Ler agora
          </Button>
        ) : null}
      </div>
      <p className="text-footnote text-muted-foreground">
        A fatura fechada entra no mês do fechamento, por categoria; o ritmo do mês corrente soma a
        fatura aberta estimada (o lançado no ciclo e as parcelas por vir). A Pluggy atualiza os
        dados uma vez por dia.
      </p>
      {!enabled ? (
        <p className="text-footnote text-muted-foreground">
          A leitura dos cartões não está configurada no servidor (PLUGGY_CLIENT_ID e
          PLUGGY_CLIENT_SECRET).
        </p>
      ) : null}

      {connections.length > 0 ? (
        <ul className="grid gap-1">
          {connections.map((conn) => (
            <li key={conn.id} className="flex items-center gap-3 py-1 text-sm">
              <CreditCardIcon
                className="size-5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-medium">
                  {conn.label}
                  {conn.cards.length > 0 ? (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      · {conn.cards.join(", ")}
                    </span>
                  ) : null}
                </span>
                <span
                  className={cn(
                    "text-footnote text-muted-foreground",
                    conn.state === "ERROR" && "text-loss",
                  )}
                >
                  {connectionStatusText(conn)}
                </span>
              </span>
              <RemoveButton conn={conn} />
            </li>
          ))}
        </ul>
      ) : null}

      {enabled ? (
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            connect.execute({ itemId });
          }}
        >
          <Label htmlFor="card-item-id">ID do item (Meu Pluggy)</Label>
          <div className="flex gap-2">
            <Input
              id="card-item-id"
              value={itemId}
              onChange={(event) => setItemId(event.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              autoComplete="off"
              spellCheck={false}
              className="font-mono text-sm max-md:text-base"
            />
            <Button
              type="submit"
              variant="outline"
              disabled={connect.isPending || itemId.trim() === ""}
            >
              {connect.isPending ? <Spinner /> : null}
              Conectar
            </Button>
          </div>
          <p className="text-footnote text-muted-foreground">
            Conecte o banco no Meu Pluggy (meu.pluggy.ai), autorize no painel da Pluggy com o
            conector MeuPluggy (Applications → sua aplicação → Demo) e copie o ID do item.
          </p>
        </form>
      ) : null}
    </section>
  );
}

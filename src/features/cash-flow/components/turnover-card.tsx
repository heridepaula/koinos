"use client";

import { CalendarCheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { MoneyInput } from "@/shared/components/money-input";
import { Sensitive } from "@/shared/components/sensitive";
import { actionErrorMessage } from "@/shared/lib/action-error";
import { formatBRL, formatMonth } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/shared/ui/field";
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
import { resolveTurnoverAction } from "../actions";
import type { PendingTurnover } from "../domain/turnover";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

/**
 * A virada do mês anterior (spec §5.4), no topo do mês atual e sem travar a tela. Com sobra:
 * acumular ou usar num novo aporte (abre as Recomendações com o valor). Com déficit: o aviso do que
 * a reserva cobriu e do que passou negativo.
 */
export function TurnoverCard({
  turnover,
}: {
  turnover: PendingTurnover & { opportunity: number | null };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState<number | null>(turnover.carryOut);
  const [error, setError] = useState<string>();
  const { execute, isPending } = useAction(resolveTurnoverAction, {
    onSuccess: ({ data }) => {
      if (data?.amount) {
        toast.success("Aporte lançado como Reinvestimento.");
        setOpen(false);
        router.push(`/recomendacoes?valor=${data.amount}`);
      } else {
        toast.success(`${formatMonth(turnover.month)} fechado.`);
      }
    },
    onError: ({ error: failure }) => toast.error(actionErrorMessage(failure)),
  });
  const label = formatMonth(turnover.month);

  function confirmAporte(event: React.FormEvent) {
    event.preventDefault();
    if (!amount || amount <= 0) {
      setError("Informe o valor do aporte");
      return;
    }
    if (amount > turnover.carryOut) {
      setError("O valor passa da sobra");
      return;
    }
    setError(undefined);
    execute({ month: turnover.month, choice: "NOVO_APORTE", amount });
  }

  const surplus = turnover.kind === "SURPLUS";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="tile size-6 rounded-sm [--tile:var(--tile-blue)]">
            <CalendarCheckIcon className="size-3.5" aria-hidden="true" />
          </span>
          {surplus ? (
            <span>
              {label} fechou com {money(turnover.carryOut)} de sobra
            </span>
          ) : (
            <span>{label} fechou no vermelho</span>
          )}
        </CardTitle>
        <CardDescription>
          {surplus
            ? "A sobra já passou para este mês. Ela pode ficar acumulada ou virar um novo aporte."
            : "O que a reserva não cobriu passou negativo para este mês."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {surplus && turnover.opportunity !== null && turnover.opportunity > 0 ? (
          <p className="text-sm">
            Aportada, renderia ≈ {money(turnover.opportunity)} por mês pelo DY da carteira.
          </p>
        ) : null}
        {!surplus ? (
          <ul className="grid gap-1 text-sm">
            {turnover.covered > 0 ? (
              <li>
                A reserva cobriu {money(turnover.covered)}: transfira esse valor da reserva para a
                conta.
              </li>
            ) : null}
            {turnover.uncovered > 0 ? (
              <li>Faltaram {money(turnover.uncovered)}, que passaram para este mês.</li>
            ) : null}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {surplus ? (
            <>
              <Button
                disabled={isPending}
                onClick={() => {
                  setAmount(turnover.carryOut);
                  setError(undefined);
                  setOpen(true);
                }}
              >
                Usar para novo aporte
              </Button>
              <Button
                variant="outline"
                disabled={isPending}
                onClick={() => execute({ month: turnover.month, choice: "ACUMULAR" })}
              >
                {isPending && !open ? <Spinner /> : null}
                Acumular
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              disabled={isPending}
              onClick={() => execute({ month: turnover.month, choice: "ENTENDI" })}
            >
              {isPending ? <Spinner /> : null}
              Entendi
            </Button>
          )}
        </div>
      </CardContent>

      <ResponsiveDialog open={open} onOpenChange={setOpen}>
        <ResponsiveDialogContent className="sm:max-w-md">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Novo aporte com a sobra de {label}</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              O valor vira um lançamento de Reinvestimento hoje, e as Recomendações abrem com ele. O
              que não for aportado continua acumulado.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody>
            <form id="turnover-aporte" onSubmit={confirmAporte} className="grid gap-4" noValidate>
              <Field data-invalid={Boolean(error) || undefined}>
                <FieldLabel htmlFor="turnover-amount">Valor do aporte</FieldLabel>
                <MoneyInput
                  id="turnover-amount"
                  size="lg"
                  defaultValue={amount}
                  onValueChange={setAmount}
                />
                <FieldDescription>Até {money(turnover.carryOut)}.</FieldDescription>
                <FieldError>{error}</FieldError>
              </Field>
            </form>
          </ResponsiveDialogBody>
          <ResponsiveDialogFooter>
            <Button type="submit" form="turnover-aporte" disabled={isPending}>
              {isPending ? <Spinner /> : null}
              Aportar
            </Button>
          </ResponsiveDialogFooter>
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </Card>
  );
}

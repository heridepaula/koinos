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
import type { YieldSource } from "@/features/independence";
import { resolveTurnoverAction } from "../actions";
import type { PendingTurnover } from "../domain/turnover";
import { turnoverMonthName, yieldPhrase } from "./format";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

type Choice = "ACUMULAR" | "RESERVA" | "NOVO_APORTE" | "ENTENDI";
/** As escolhas que pedem o valor (no todo ou em parte da sobra). */
type WithAmount = "RESERVA" | "NOVO_APORTE";

/**
 * A virada do mês anterior (spec §5.4), no topo do mês atual e sem travar a tela. Com sobra (escolhas
 * do dono de 2026-11-29): guardar na reserva, manter como saldo (entra nas entradas deste mês) ou
 * usar num novo aporte (abre as Recomendações com o valor). Com déficit: o aviso do que a reserva
 * cobriu (sempre, regra fixa) e do que passou negativo.
 */
export function TurnoverCard({
  turnover,
  yieldSource,
}: {
  turnover: PendingTurnover & { opportunity: number | null };
  /** De onde veio o rendimento do custo de oportunidade; nulo quando não foi buscado. */
  yieldSource: YieldSource | null;
}) {
  const router = useRouter();
  /** "Outubro": começa as frases. No meio delas, o mês abreviado com o ano. */
  const name = turnoverMonthName(turnover.month);
  const label = formatMonth(turnover.month);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<WithAmount>("NOVO_APORTE");
  const [amount, setAmount] = useState<number | null>(turnover.carryOut);
  const [error, setError] = useState<string>();
  // A escolha em andamento: o indicador de carregando fica só no botão que foi tocado.
  const [choice, setChoice] = useState<Choice | null>(null);
  const { execute, isPending } = useAction(resolveTurnoverAction, {
    onSuccess: ({ data }) => {
      if (data?.amount && data.choice === "NOVO_APORTE") {
        toast.success("Aporte lançado como Reinvestimento.");
        setOpen(false);
        router.push(`/recomendacoes?valor=${data.amount}`);
      } else if (data?.amount && data.choice === "RESERVA") {
        toast.success("Sobra guardada na reserva.");
        setOpen(false);
      } else {
        toast.success(`${name} fechado.`);
      }
    },
    onError: ({ error: failure }) => toast.error(actionErrorMessage(failure)),
  });
  const resolve = (next: Choice, value?: number) => {
    setChoice(next);
    execute({ month: turnover.month, choice: next, amount: value });
  };
  const pending = (which: Choice) => isPending && choice === which;

  const ask = (next: WithAmount) => {
    setMode(next);
    setAmount(turnover.carryOut);
    setError(undefined);
    setOpen(true);
  };

  function confirmAmount(event: React.FormEvent) {
    event.preventDefault();
    if (!amount || amount <= 0) {
      setError("Informe o valor");
      return;
    }
    if (amount > turnover.carryOut) {
      setError("O valor passa da sobra");
      return;
    }
    setError(undefined);
    resolve(mode, amount);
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
              {name} fechou com {money(turnover.carryOut)} de sobra
            </span>
          ) : (
            <span>{name} fechou no vermelho</span>
          )}
        </CardTitle>
        <CardDescription>
          {surplus
            ? "A sobra pode ir para a reserva, ficar como saldo nas entradas deste mês ou virar um novo aporte."
            : "O que a reserva não cobriu passou negativo para este mês."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {surplus &&
        yieldSource !== null &&
        turnover.opportunity !== null &&
        turnover.opportunity > 0 ? (
          <p className="text-sm">
            Aportada, renderia ≈ {money(turnover.opportunity)} por mês {yieldPhrase(yieldSource)}.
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
              <Button disabled={isPending} onClick={() => ask("RESERVA")}>
                Guardar na reserva
              </Button>
              <Button variant="outline" disabled={isPending} onClick={() => resolve("ACUMULAR")}>
                {pending("ACUMULAR") ? <Spinner /> : null}
                Manter como saldo
              </Button>
              <Button variant="outline" disabled={isPending} onClick={() => ask("NOVO_APORTE")}>
                Usar para novo aporte
              </Button>
            </>
          ) : (
            <Button variant="outline" disabled={isPending} onClick={() => resolve("ENTENDI")}>
              {pending("ENTENDI") ? <Spinner /> : null}
              Entendi
            </Button>
          )}
        </div>
      </CardContent>

      <ResponsiveDialog open={open} onOpenChange={setOpen}>
        <ResponsiveDialogContent className="sm:max-w-md">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>
              {mode === "RESERVA"
                ? `Guardar a sobra de ${label} na reserva`
                : `Novo aporte com a sobra de ${label}`}
            </ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              {mode === "RESERVA"
                ? "O valor vira um lançamento de Guardar na reserva hoje. O que não for guardado continua como saldo, nas entradas deste mês."
                : "O valor vira um lançamento de Reinvestimento hoje, e as Recomendações abrem com ele. O que não for aportado continua como saldo, nas entradas deste mês."}
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody>
            <form id="turnover-aporte" onSubmit={confirmAmount} className="grid gap-4" noValidate>
              <Field data-invalid={Boolean(error) || undefined}>
                <FieldLabel htmlFor="turnover-amount">
                  {mode === "RESERVA" ? "Valor para a reserva" : "Valor do aporte"}
                </FieldLabel>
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
              {pending(mode) ? <Spinner /> : null}
              {mode === "RESERVA" ? "Guardar" : "Aportar"}
            </Button>
          </ResponsiveDialogFooter>
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </Card>
  );
}

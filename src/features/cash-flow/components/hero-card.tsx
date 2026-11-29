"use client";

import { ChartNoAxesColumnIcon, UmbrellaIcon, WalletIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { StatList, StatRow } from "@/shared/components/metric";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatMonth, formatPercent } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Card, CardAction, CardContent, CardHeader } from "@/shared/ui/card";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/shared/ui/responsive-dialog";
import {
  destinationSplit,
  incomeSplit,
  monthCapacity,
  monthHealth,
  monthSavingsRate,
  variability,
} from "../domain/insights";
import type { CategoryDef } from "../domain/types";
import type { ConfiguredCashFlowView } from "../domain/view";
import { DestinationBar } from "./destination-bar";
import { reserveMonthsText, yieldPhrase } from "./format";
import { InfoButton } from "./info-button";
import { ToneChip } from "./tone-chip";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

const signed = (value: number) => (
  <span className={cn(value < 0 && "text-loss")}>{money(value)}</span>
);

type HeroView = Pick<
  ConfiguredCashFlowView,
  | "month"
  | "isCurrent"
  | "cashMonth"
  | "pacing"
  | "budgetUse"
  | "freedom"
  | "opportunity"
  | "yieldSource"
  | "history"
  | "turnover"
  | "carriedInstallments"
  | "categories"
>;

/**
 * O topo da tela (spec redesign §4.1): o que o mês produziu para investir, o semáforo, para onde o
 * dinheiro foi e o saldo acumulado. A reserva e a tendência abrem sob demanda.
 */
export function HeroCard({ view }: { view: HeroView }) {
  const categories = useMemo(
    () => new Map<string, CategoryDef>(view.categories.map((category) => [category.key, category])),
    [view.categories],
  );
  const { cashMonth: month, isCurrent } = view;
  const [reserveOpen, setReserveOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const capacity = monthCapacity(month);
  const rate = monthSavingsRate(month);
  const health = monthHealth({
    capacity,
    closed: month.closed,
    pacing: view.pacing,
    budgetUse: view.budgetUse,
  });
  const phrase =
    capacity < 0 ? (
      <>
        {isCurrent ? "Até agora, gastou " : "Gastou "}
        {money(-capacity)} a mais do que entrou.
      </>
    ) : rate === null ? (
      isCurrent ? (
        "Nada entrou neste mês ainda."
      ) : (
        "Nada entrou neste mês."
      )
    ) : (
      `${isCurrent ? "Até agora, você guardou" : "Você guardou"} ${formatPercent(rate, 0)} do que entrou.`
    );
  // A sobra que chegou de meses anteriores: fora da virada, o convite para aportá-la.
  const idle = view.turnover === null && month.carryIn > 0 ? month.carryIn : null;
  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex items-center gap-2 text-subheadline text-muted-foreground">
          <span className="tile size-6 rounded-sm [--tile:var(--tile-teal)]">
            <WalletIcon className="size-3.5" aria-hidden="true" />
          </span>
          {isCurrent
            ? "Sobrou para investir até agora"
            : `Sobrou para investir em ${formatMonth(view.month)}`}
        </div>
        <CardAction>
          <InfoButton title="Sobrou para investir" label="Sobre o resultado do mês">
            <p>
              É o que entrou no mês menos o que foi gasto (essencial e estilo de vida). Aportes e a
              reserva não são gasto: eles mostram para onde foi o que sobrou.
            </p>
            <p>
              Um reembolso, como o do convênio, abate o gasto que reembolsa e não conta de novo como
              entrada.
            </p>
            <p>
              O selo usa o ritmo do teto (a soma das entradas do mês); sem entrada, o resultado. No
              mês aberto, um resultado negativo é só atenção: a renda pode ainda não ter caído.
            </p>
          </InfoButton>
        </CardAction>
        <div className="text-display tabular-nums">{signed(capacity)}</div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <ToneChip tone={health.tone}>{health.label}</ToneChip>
          <span className="text-subheadline text-muted-foreground">{phrase}</span>
        </div>
      </CardHeader>
      <CardContent className="@container grid gap-6">
        <DestinationBar
          destination={destinationSplit(month, view.carriedInstallments)}
          income={incomeSplit(month, categories)}
        />
        <div className="grid gap-6 @min-[640px]:grid-cols-[1fr_auto]">
          {/* Entradas e gastos já estão na barra; o saldo só difere do número do topo quando
              há sobra (ou falta) do mês anterior. */}
          {month.carryIn !== 0 ? (
            <StatList>
              <StatRow label="Sobra anterior" value={signed(month.carryIn)} />
              <StatRow
                label={isCurrent ? "Saldo em conta até agora" : "Saldo em conta"}
                value={signed(month.carryOut)}
              />
            </StatList>
          ) : (
            <span aria-hidden="true" />
          )}
          <div className="flex flex-wrap content-start gap-2 @min-[640px]:grid">
            <Button variant="outline" onClick={() => setReserveOpen(true)}>
              <UmbrellaIcon />
              Reserva · {/* Sem mês fechado ainda não há meses de cobertura: mostra o saldo. */}
              {view.freedom.reserveMonths === null
                ? money(month.reserveEnd)
                : reserveMonthsText(view.freedom.reserveMonths)}
            </Button>
            {view.history.length > 1 ? (
              <Button variant="outline" onClick={() => setHistoryOpen(true)}>
                <ChartNoAxesColumnIcon />
                Últimos {view.history.length} meses
              </Button>
            ) : null}
          </div>
        </div>
        {idle !== null ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-3">
            <p className="text-footnote text-muted-foreground">
              {money(idle)} de sobra parada na conta.
              {view.opportunity !== null && view.opportunity > 0 ? (
                <>
                  {" "}
                  Aportada, renderia ≈ {money(view.opportunity)} por mês
                  {view.yieldSource ? ` ${yieldPhrase(view.yieldSource)}` : ""}.
                </>
              ) : null}
            </p>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={`/recomendacoes?valor=${idle}`} />}
            >
              Aportar a sobra
            </Button>
          </div>
        ) : null}
      </CardContent>
      <ReserveDialog view={view} open={reserveOpen} onOpenChange={setReserveOpen} />
      <HistoryDialog history={view.history} open={historyOpen} onOpenChange={setHistoryOpen} />
    </Card>
  );
}

/** A reserva de emergência em detalhe: o que era o quarto card da tela. */
function ReserveDialog({
  view,
  open,
  onOpenChange,
}: {
  view: HeroView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const month = view.cashMonth;
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Reserva de emergência</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            O saldo no fim de {formatMonth(view.month)}, pelos lançamentos e pelas coberturas.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="grid content-start gap-4">
          <div className="text-title-1 tabular-nums">{signed(month.reserveEnd)}</div>
          <StatList>
            <StatRow
              label="Cobre do essencial"
              value={reserveMonthsText(view.freedom.reserveMonths)}
            />
            {month.reserveOut > 0 ? (
              <StatRow label="Guardado no mês" value={money(month.reserveOut)} />
            ) : null}
            {month.reserveIn > 0 ? (
              <StatRow label="Resgatado no mês" value={money(month.reserveIn)} />
            ) : null}
            {month.covered > 0 ? (
              <StatRow label="Coberto pela reserva" value={money(month.covered)} />
            ) : null}
          </StatList>
          {month.reserveEnd < 0 ? (
            <p className="text-footnote text-loss">
              Reserva negativa: confira o saldo inicial na configuração.
            </p>
          ) : null}
          <p className="text-footnote text-muted-foreground">
            Os meses de cobertura usam a média do essencial dos meses fechados. Um mês fechado no
            vermelho usa a reserva quando a cobertura automática está ligada.
          </p>
        </ResponsiveDialogBody>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

/** A tendência: a taxa de poupança, os gastos e o investido mês a mês, e a oscilação dos gastos. */
function HistoryDialog({
  history,
  open,
  onOpenChange,
}: {
  history: HeroView["history"];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const spread = variability(history);
  const newestFirst = history.toReversed();
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Últimos {history.length} meses</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Quanto do que entrou não foi gasto, mês a mês.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="grid content-start gap-6">
          <ul className="grid gap-3">
            {newestFirst.map((point) => {
              const rate = point.savingsRate;
              return (
                <li key={point.month} className="grid gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium first-letter:uppercase">
                      {formatMonth(point.month)}
                      {point.closed ? null : (
                        <span className="text-muted-foreground"> · até agora</span>
                      )}
                    </span>
                    <span
                      className={cn(
                        "font-medium tabular-nums",
                        rate !== null && rate < 0 && "text-loss",
                      )}
                    >
                      {rate === null ? "—" : formatPercent(rate, 0)}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-chart-3"
                      style={{ width: `${Math.max(0, Math.min(1, rate ?? 0)) * 100}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-x-4 text-footnote text-muted-foreground tabular-nums">
                    <span>Gastos {money(point.consumption)}</span>
                    <span>Investido {money(point.invested)}</span>
                    <span>Proventos {money(point.passive)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          {spread.months > 0 ? (
            <section className="grid gap-2">
              <h3 className="text-headline">Os gastos dos meses fechados</h3>
              <StatList>
                <StatRow
                  label="Parte fixa"
                  value={spread.fixedShare === null ? "—" : formatPercent(spread.fixedShare, 0)}
                />
                <StatRow label="Variável por mês, em média" value={money(spread.variableAverage)} />
                {spread.variableSpread !== null ? (
                  <StatRow
                    label="Oscilação do variável"
                    value={<>± {money(spread.variableSpread)}</>}
                  />
                ) : null}
              </StatList>
              <p className="text-footnote text-muted-foreground">
                A oscilação é o desvio-padrão do gasto variável (fora as contas fixas): quanto um
                mês costuma fugir da média.
              </p>
            </section>
          ) : null}
        </ResponsiveDialogBody>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

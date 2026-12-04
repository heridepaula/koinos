"use client";

import { ChartNoAxesColumnIcon, UmbrellaIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { StatList, StatRow } from "@/shared/components/metric";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatMonth, formatPercent } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/shared/ui/responsive-dialog";
import { daysInMonth } from "../domain/calendar";
import { destinationSplit, incomeSplit, monthCapacity, variability } from "../domain/insights";
import type { CategoryDef } from "../domain/types";
import type { ConfiguredCashFlowView } from "../domain/view";
import { DayCalendar, DayPanel } from "./day-calendar";
import { DestinationBar } from "./destination-bar";
import { fromCents, toCents } from "../domain/money";
import { ratioText, reserveMonthsText, yieldPhrase } from "./format";
import { InfoButton } from "./info-button";
import { MonthBar } from "./installment-visuals";
import { SpendItemList } from "./spend-item-list";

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
  | "budget"
  | "spending"
  | "daily"
  | "freedom"
  | "opportunity"
  | "yieldSource"
  | "history"
  | "turnover"
  | "carriedInstallments"
  | "categories"
>;

type Headline = { tone: "gain" | "warn" | "loss" | "neutral"; title: ReactNode; detail: ReactNode };

const days = (count: number) => `${count} ${count === 1 ? "dia" : "dias"}`;

/**
 * A resposta do topo (comitê de 2026-11-29, escolha do dono): quanto ainda dá para gastar vivendo
 * dos proventos (spec 2026-12-01). No mês aberto, o ritmo contra a média; num mês fechado, os
 * proventos do mês menos o consumo.
 */
function headline(view: HeroView): Headline {
  const { pacing, spending, budget } = view;
  if (pacing) {
    if (pacing.remaining <= 0) {
      return {
        tone: "loss",
        title: (
          <>
            Passou <span className="text-loss">{money(-pacing.remaining)}</span> da média dos
            proventos.
          </>
        ),
        detail: (
          <>
            Faltam {days(pacing.daysLeft)} · gastou {money(pacing.spent)} de{" "}
            {money(pacing.available)}
          </>
        ),
      };
    }
    const tone = pacing.status === "WARNING" ? "warn" : "gain";
    return {
      tone,
      title: (
        <>
          Pode gastar{" "}
          <span className={tone === "warn" ? "text-warn" : "text-gain"}>
            {money(pacing.dailyTarget)}
          </span>{" "}
          por dia.
        </>
      ),
      detail: (
        <>
          Faltam {days(pacing.daysLeft)} · {money(pacing.remaining)} livres de{" "}
          {money(pacing.available)}, a média dos proventos
          {tone === "warn" ? " · acima do ritmo" : ""}
        </>
      ),
    };
  }
  if (budget === null) {
    return {
      tone: "neutral",
      title: "Sem proventos para servir de teto.",
      detail: <>Gastou {money(spending.consumption)}</>,
    };
  }
  const left = fromCents(toCents(budget) - toCents(spending.consumption));
  const detail = (
    <>
      Gastou {money(spending.consumption)} de {money(budget)} em proventos
    </>
  );
  return left >= 0
    ? {
        tone: "gain",
        title: (
          <>
            Os proventos pagaram os gastos e sobraram{" "}
            <span className="text-gain">{money(left)}</span>.
          </>
        ),
        detail,
      }
    : {
        tone: "loss",
        title: (
          <>
            Gastou <span className="text-loss">{money(-left)}</span> a mais do que os proventos.
          </>
        ),
        detail,
      };
}

const longMonth = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long" });

/** O mês por extenso ("dezembro") de uma chave AAAA-MM. */
function monthName(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return longMonth.format(new Date(Date.UTC(year, month - 1, 1)));
}

/** As compras que já são do mês seguinte, porque o cartão fechou neste mês (nada quando zero). */
function deferredLine(spending: HeroView["spending"]): ReactNode {
  const { deferred } = spending;
  if (!deferred || deferred.amount === 0) return null;
  return (
    <>
      {money(deferred.amount)} já assumidos para {monthName(deferred.month)}
    </>
  );
}

/**
 * O topo da tela (comitê de 2026-11-29): a frase que responde "quanto ainda posso gastar", o
 * calendário do mês e, embaixo, a sobra para investir, os proventos e a reserva, em linhas.
 */
export function HeroCard({ view }: { view: HeroView }) {
  const categories = useMemo(
    () => new Map<string, CategoryDef>(view.categories.map((category) => [category.key, category])),
    [view.categories],
  );
  const { cashMonth: month, isCurrent } = view;
  const [reserveOpen, setReserveOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [earlierOpen, setEarlierOpen] = useState(false);
  // O dia mais caro já vem aberto: é o momento de encantamento da tela.
  const [selectedDay, setSelectedDay] = useState<number | null>(view.daily.peak);
  const capacity = monthCapacity(month);
  const head = headline(view);
  const ceiling = view.pacing?.available ?? view.budget;
  const assumed = deferredLine(view.spending);
  // A sobra que chegou de meses anteriores: fora da virada, o convite para aportá-la.
  const idle = view.turnover === null && month.carryIn > 0 ? month.carryIn : null;
  const future =
    view.pacing && view.pacing.remaining > 0 ? formatBRL(view.pacing.dailyTarget) : null;
  const freedomLabel = view.freedom.usesMonth
    ? "no mês"
    : `${view.freedom.windowMonths} ${view.freedom.windowMonths === 1 ? "mês" : "meses"}`;
  return (
    <Card>
      <CardContent className="@container">
        <div className="grid gap-8 @min-[760px]:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] @min-[760px]:grid-rows-[auto_1fr] @min-[760px]:items-start">
          <div className="grid content-start gap-6 @min-[760px]:col-start-1 @min-[760px]:row-start-1">
            <div className="grid gap-2">
              <h2 className="text-title-1 text-balance tabular-nums">{head.title}</h2>
              <p className="text-subheadline text-muted-foreground tabular-nums">{head.detail}</p>
              <MonthBar
                ceiling={ceiling}
                installments={view.spending.installments}
                pending={view.spending.pending}
                newSpend={view.spending.newSpend}
                earlier={view.spending.earlier}
                showPending={isCurrent}
                onShowEarlier={
                  view.spending.earlierItems.length > 0 ? () => setEarlierOpen(true) : undefined
                }
              />
              {assumed ? (
                <p className="text-subheadline text-muted-foreground tabular-nums">{assumed}</p>
              ) : null}
            </div>
            <dl className="grid gap-3 border-t border-border/70 pt-4">
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-1 text-subheadline text-muted-foreground">
                  {isCurrent ? "Sobrou para investir até agora" : "Sobrou para investir"}
                  <InfoButton title="Sobrou para investir" label="Para onde foi o que entrou">
                    <p>
                      O que entrou no mês menos o que foi gasto (essencial e estilo de vida).
                      Aportes e a reserva não são gasto: mostram para onde foi o que sobrou.
                    </p>
                    <DestinationBar
                      destination={destinationSplit(month, view.carriedInstallments)}
                      income={incomeSplit(month, categories)}
                    />
                  </InfoButton>
                </dt>
                <dd className="text-headline tabular-nums">{signed(capacity)}</dd>
              </div>
              {month.carryIn !== 0 ? (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-subheadline text-muted-foreground">
                    {isCurrent ? "Saldo em conta até agora" : "Saldo em conta"}
                  </dt>
                  <dd className="text-subheadline tabular-nums">{signed(month.carryOut)}</dd>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                <dt className="text-subheadline text-muted-foreground">
                  Proventos cobrem ({freedomLabel})
                </dt>
                <dd className="text-subheadline tabular-nums">
                  {ratioText(view.freedom.freedom)} dos gastos
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setReserveOpen(true)}>
                <UmbrellaIcon />
                Reserva ·{" "}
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
          </div>
          {/* No iPhone: a frase, o calendário e o dia, nessa ordem; na mesa, o calendário à direita
              e o dia embaixo da frase. */}
          <div className="w-full max-w-md @min-[760px]:col-start-2 @min-[760px]:row-span-2 @min-[760px]:row-start-1">
            <DayCalendar
              month={view.month}
              daily={view.daily}
              daysInMonth={daysInMonth(view.month)}
              selected={selectedDay}
              onSelect={setSelectedDay}
            />
          </div>
          <div className="@min-[760px]:col-start-1 @min-[760px]:row-start-2">
            <DayPanel
              month={view.month}
              daily={view.daily}
              selected={selectedDay}
              categories={categories}
              futureLabel={future}
            />
          </div>
        </div>
      </CardContent>
      <ReserveDialog view={view} open={reserveOpen} onOpenChange={setReserveOpen} />
      <HistoryDialog history={view.history} open={historyOpen} onOpenChange={setHistoryOpen} />
      <EarlierPurchasesDialog
        view={view}
        categories={categories}
        open={earlierOpen}
        onOpenChange={setEarlierOpen}
      />
    </Card>
  );
}

/**
 * As compras feitas antes do mês que já estão nas faturas dele: contam como "já presos" na barra e,
 * na página Gastos, aparecem no mês em que foram feitas.
 */
function EarlierPurchasesDialog({
  view,
  categories,
  open,
  onOpenChange,
}: {
  view: HeroView;
  categories: ReadonlyMap<string, CategoryDef>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { earlier, earlierItems } = view.spending;
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Compras de antes de {monthName(view.month)}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            {money(earlier)} comprados antes do dia 1º que já estão nas faturas de{" "}
            {monthName(view.month)}. Na página Gastos, cada um aparece no mês em que foi feito.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="grid content-start gap-4">
          <SpendItemList
            withCategory
            categories={categories}
            items={earlierItems.map((item) => ({
              id: item.id,
              source: "CARTAO" as const,
              day: item.day,
              description: item.description,
              origin: null,
              category: item.category,
              amount: item.amount,
              installment: item.installment,
              merchant: item.merchantKey,
              merchantLabel: item.description,
            }))}
          />
        </ResponsiveDialogBody>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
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

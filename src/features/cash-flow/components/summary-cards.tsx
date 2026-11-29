import { FlagIcon, GaugeIcon, PiggyBankIcon } from "lucide-react";
import { MetricCard, MetricNote, StatList, StatRow } from "@/shared/components/metric";
import { Sensitive } from "@/shared/components/sensitive";
import { Sparkline } from "@/shared/components/sparkline";
import { formatBRL, formatPercent } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { monthSavingsRate, type HealthTone } from "../domain/insights";
import type { ConfiguredCashFlowView } from "../domain/view";
import { PACE_LABELS, paceTone, purchasesCount, ratioText } from "./format";
import { TONE_BAR, ToneChip } from "./tone-chip";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

/**
 * A barra do teto: o gasto contra o disponível e, no mês aberto, o traço do esperado para hoje (as
 * contas fixas inteiras e o resto pelo dia). Decorativa: o texto ao lado traz os números.
 */
function BudgetBar({
  used,
  expected,
  tone,
}: {
  used: number;
  expected: number | null;
  tone: HealthTone;
}) {
  return (
    <div aria-hidden="true" className="relative h-2 rounded-full bg-muted">
      <div
        className={cn("h-full rounded-full", TONE_BAR[tone])}
        style={{ width: `${Math.max(0, Math.min(1, used)) * 100}%` }}
      />
      {expected !== null ? (
        <span
          className="absolute -top-1 h-4 w-0.5 rounded-full bg-foreground/70"
          style={{ left: `${Math.max(0, Math.min(1, expected)) * 100}%` }}
        />
      ) : null}
    </div>
  );
}

/** Os três números de apoio, abaixo do topo (spec redesign §4.3): ritmo, poupança e proventos. */
export function CashFlowSummaryCards({
  view,
}: {
  view: Pick<
    ConfiguredCashFlowView,
    | "cashMonth"
    | "pacing"
    | "budgetUse"
    | "freedom"
    | "budget"
    | "isCurrent"
    | "spending"
    | "cards"
    | "history"
  >;
}) {
  const { cashMonth: month, pacing, freedom, spending } = view;
  const purchases = view.cards.purchases;
  const windowLabel = freedom.usesMonth
    ? "no mês"
    : freedom.windowMonths === 1
      ? "1 mês"
      : `${freedom.windowMonths} meses`;
  const rates = view.history.flatMap((point) =>
    point.savingsRate === null ? [] : [point.savingsRate],
  );
  const closedUse = !view.isCurrent ? view.budgetUse : null;
  return (
    <div className="@container">
      <div className="grid gap-4 @min-[720px]:grid-cols-3">
        <MetricCard
          icon={GaugeIcon}
          tile="[--tile:var(--tile-purple)]"
          label="Ritmo de gastos"
          value={
            pacing ? (
              <span>
                {money(pacing.dailyTarget)}
                <span className="text-subheadline text-muted-foreground"> por dia</span>
              </span>
            ) : closedUse !== null ? (
              `${formatPercent(closedUse, 0)} das entradas`
            ) : (
              "Sem entradas"
            )
          }
        >
          <div className="grid gap-3 border-t border-border/70 pt-3">
            {pacing ? (
              <>
                <BudgetBar
                  used={pacing.percentSpent ?? 1}
                  expected={pacing.expected}
                  tone={paceTone(pacing.status)}
                />
                <p className="text-footnote text-muted-foreground tabular-nums">
                  {money(pacing.spent)} de {money(pacing.available)} · {pacing.daysLeft}{" "}
                  {pacing.daysLeft === 1 ? "dia" : "dias"}
                </p>
                <ToneChip tone={paceTone(pacing.status)}>{PACE_LABELS[pacing.status]}</ToneChip>
              </>
            ) : closedUse !== null ? (
              <>
                <BudgetBar
                  used={closedUse}
                  expected={null}
                  tone={closedUse > 1 ? "warn" : "gain"}
                />
                <p className="text-footnote text-muted-foreground tabular-nums">
                  {money(spending.consumption)} de {money(view.budget ?? 0)} que entraram
                </p>
              </>
            ) : (
              <p className="text-footnote text-muted-foreground">
                {view.isCurrent ? (
                  "Nada entrou neste mês ainda: o teto é a soma das entradas do mês."
                ) : (
                  <>Gasto no mês: {money(spending.consumption)}</>
                )}
              </p>
            )}
            {purchases && purchases.count > 0 ? (
              <p className="text-footnote text-muted-foreground">
                Inclui {money(purchases.amount)} do cartão ({purchasesCount(purchases.count)}).
              </p>
            ) : null}
          </div>
        </MetricCard>

        <MetricCard
          icon={PiggyBankIcon}
          tile="[--tile:var(--tile-indigo)]"
          label={`Taxa de poupança (${windowLabel})`}
          value={ratioText(freedom.savingsRate)}
        >
          <StatList>
            {/* Sem mês fechado, o valor principal já é o do mês. */}
            {freedom.usesMonth ? null : (
              <StatRow label="No mês" value={ratioText(monthSavingsRate(month))} />
            )}
            <StatRow label="Capacidade de aporte no mês" value={money(freedom.monthCapacity)} />
          </StatList>
          {rates.length > 1 ? (
            <div className="flex items-center justify-between gap-3 pt-3 text-muted-foreground">
              <span className="text-footnote">Tendência</span>
              <Sparkline values={rates} width={120} height={24} />
            </div>
          ) : null}
        </MetricCard>

        <MetricCard
          icon={FlagIcon}
          tile="[--tile:var(--tile-green)]"
          label={`Proventos pagam (${windowLabel})`}
          value={
            <span>
              {ratioText(freedom.freedom)}
              <span className="text-subheadline text-muted-foreground"> dos gastos</span>
            </span>
          }
        >
          <StatList>
            <StatRow label="Do essencial" value={ratioText(freedom.essentialCovered)} />
            {freedom.usesMonth ? null : (
              <StatRow label="No mês" value={ratioText(freedom.monthFreedom)} />
            )}
          </StatList>
          <MetricNote>Proventos e aluguéis contra os gastos, sem os aportes.</MetricNote>
        </MetricCard>
      </div>
    </div>
  );
}

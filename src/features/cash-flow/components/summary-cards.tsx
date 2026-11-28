import { FlagIcon, GaugeIcon, UmbrellaIcon, WalletIcon } from "lucide-react";
import type { ReactNode } from "react";
import { MetricCard, MetricNote, StatList, StatRow } from "@/shared/components/metric";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatPercent } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { ConfiguredCashFlowView } from "../domain/view";
import { PACE_LABELS, paceTone, purchasesCount, ratioText, reserveMonthsText } from "./format";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

/** Valor de card: vermelho quando negativo. */
const signed = (value: number) => (
  <span className={cn(value < 0 && "text-loss")}>{money(value)}</span>
);

function Chip({ tone, children }: { tone: "gain" | "warn" | "loss"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-footnote font-semibold",
        tone === "gain" && "bg-gain/6 text-gain dark:bg-gain/8",
        tone === "warn" && "bg-warn/8 text-warn dark:bg-warn/10",
        tone === "loss" && "bg-loss/6 text-loss dark:bg-loss/8",
      )}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );
}

/** Os quatro números do mês (spec §9.2, item 3), quatro linhas cada para alinhar de card a card. */
export function CashFlowSummaryCards({ view }: { view: ConfiguredCashFlowView }) {
  const { cashMonth: month, pacing, freedom, settings } = view;
  const reserveNet = month.reserveIn - month.reserveOut + month.covered;
  // O ritmo é pelas compras: os lançamentos do mês com as compras do mês no cartão (spec cartões
  // §6.3). A fatura fechada entra no saldo, não aqui.
  const { spending } = view;
  const everyday = Math.max(0, spending.consumption - spending.fixed);
  const purchases = view.cards.purchases;
  const freedomLabel = freedom.usesMonth
    ? "no mês"
    : freedom.windowMonths === 1
      ? "1 mês"
      : `${freedom.windowMonths} meses`;
  return (
    <div className="@container">
      <div className="grid gap-4 @min-[640px]:grid-cols-2 @min-[1180px]:grid-cols-4">
        <MetricCard
          icon={WalletIcon}
          tile="[--tile:var(--tile-teal)]"
          label={view.isCurrent ? "Saldo do mês até agora" : "Saldo do mês"}
          value={signed(month.carryOut)}
        >
          <StatList>
            <StatRow label="Sobra anterior" value={signed(month.carryIn)} />
            <StatRow label="Entradas" value={money(month.inflows)} />
            <StatRow label="Saídas" value={money(month.outflows)} />
            <StatRow label="Reserva" value={signed(reserveNet)} />
          </StatList>
          {view.opportunity !== null && view.opportunity > 0 ? (
            <MetricNote>
              A sobra que chegou, aportada, renderia ≈ {money(view.opportunity)} por mês.
            </MetricNote>
          ) : null}
        </MetricCard>

        <MetricCard
          icon={GaugeIcon}
          tile="[--tile:var(--tile-orange)]"
          label="Ritmo de gastos"
          value={
            pacing ? (
              <span>
                {money(pacing.dailyTarget)}
                <span className="text-subheadline text-muted-foreground"> por dia</span>
              </span>
            ) : view.budgetUse !== null && !view.isCurrent ? (
              `${formatPercent(view.budgetUse, 0)} do teto`
            ) : (
              "Sem teto"
            )
          }
        >
          <StatList>
            {pacing ? (
              <>
                <StatRow label="Teto + sobra" value={signed(pacing.available)} />
                <StatRow label="Gasto do dia a dia" value={money(everyday)} />
                <StatRow label="Contas fixas" value={money(spending.fixed)} />
                <StatRow
                  label={`Disponível (${pacing.daysLeft} ${pacing.daysLeft === 1 ? "dia" : "dias"})`}
                  value={signed(pacing.remaining)}
                />
              </>
            ) : (
              <>
                <StatRow
                  label="Teto"
                  value={settings.monthlyBudget === null ? "—" : money(settings.monthlyBudget)}
                />
                <StatRow label="Gasto do dia a dia" value={money(everyday)} />
                <StatRow label="Contas fixas" value={money(spending.fixed)} />
                <StatRow label="Gasto no mês" value={money(spending.consumption)} />
              </>
            )}
          </StatList>
          {pacing ? (
            <div className="pt-3">
              <Chip tone={paceTone(pacing.status)}>{PACE_LABELS[pacing.status]}</Chip>
            </div>
          ) : view.isCurrent ? (
            <MetricNote>
              Defina um teto em Configurar para ver quanto dá para gastar por dia.
            </MetricNote>
          ) : null}
          {purchases && purchases.count > 0 ? (
            <MetricNote>
              Inclui {money(purchases.amount)} de compras no cartão (
              {purchasesCount(purchases.count)}). A fatura entra no saldo quando fecha.
            </MetricNote>
          ) : null}
        </MetricCard>

        <MetricCard
          icon={FlagIcon}
          tile="[--tile:var(--tile-green)]"
          label={`Liberdade (${freedomLabel})`}
          value={ratioText(freedom.freedom)}
        >
          <StatList>
            <StatRow label="No mês" value={ratioText(freedom.monthFreedom)} />
            <StatRow label="Essencial coberto" value={ratioText(freedom.essentialCovered)} />
            <StatRow label="Taxa de poupança" value={ratioText(freedom.savingsRate)} />
            <StatRow label="Capacidade de aporte" value={signed(freedom.monthCapacity)} />
          </StatList>
          <MetricNote>Renda passiva (proventos e aluguéis) ÷ gastos, sem os aportes.</MetricNote>
        </MetricCard>

        <MetricCard
          icon={UmbrellaIcon}
          tile="[--tile:var(--tile-orange)]"
          label="Reserva de emergência"
          value={signed(month.reserveEnd)}
        >
          <StatList>
            <StatRow label="Cobre" value={reserveMonthsText(freedom.reserveMonths)} />
            <StatRow label="Guardado no mês" value={money(month.reserveOut)} />
            <StatRow label="Resgatado no mês" value={money(month.reserveIn)} />
            <StatRow label="Coberto pela reserva" value={money(month.covered)} />
          </StatList>
          {month.reserveEnd < 0 ? (
            <MetricNote>Reserva negativa: confira o saldo inicial na configuração.</MetricNote>
          ) : null}
        </MetricCard>
      </div>
    </div>
  );
}

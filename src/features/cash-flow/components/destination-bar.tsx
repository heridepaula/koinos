import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatPercent } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { Destination, DestinationKey, IncomeKey, IncomeSplit } from "../domain/insights";

export const DESTINATION_LABELS: Record<DestinationKey, string> = {
  consumo: "Gastos do mês",
  parcelas: "Parcelas anteriores",
  investido: "Investido",
  reserva: "Reserva",
  sobra: "Ficou na conta",
};

/** Aportes no azul das séries de aporte (`--chart-1`); os proventos no laranja (`--chart-2`). */
const COLORS: Record<DestinationKey, string> = {
  consumo: "bg-chart-4",
  parcelas: "bg-chart-5",
  investido: "bg-chart-1",
  reserva: "bg-chart-7",
  sobra: "bg-chart-3",
};

export const INCOME_LABELS: Record<IncomeKey, string> = {
  saldo: "Saldo do mês anterior",
  trabalho: "Trabalho",
  passiva: "Proventos e renda passiva",
  reembolso: "Reembolsos",
  eventual: "Outras entradas",
  reserva: "Da reserva",
};

const INCOME_COLORS: Record<IncomeKey, string> = {
  saldo: "bg-chart-8",
  trabalho: "bg-chart-6",
  passiva: "bg-chart-2",
  reembolso: "bg-chart-3",
  eventual: "bg-chart-1",
  reserva: "bg-chart-7",
};

export type FlowSegment = { key: string; label: string; amount: number; color: string };

const HATCH = "repeating-linear-gradient(135deg, var(--background) 0 2px, transparent 2px 6px)";

/**
 * Entrada e saída num gráfico só (opção 2, escolha do dono de 2026-11-29): a barra das saídas, com um
 * traço onde as entradas chegam. Quando sobra, o espaço até o traço fica verde-claro ("Ficou na
 * conta"); quando falta, o que passa do traço fica hachurado ("Faltou"). A barra maior ocupa a
 * largura toda. Só CSS, sem Recharts; o nome acessível não leva valores (modo privacidade).
 */
export function FlowBar({
  incomeLabel,
  leftLabel = "Ficou na conta",
  income,
  outflows,
}: {
  /** "Entrou" ou, na previsão, "Deve entrar". */
  /** O nome do que sobra até o traço: "Ficou na conta", ou "Livre" na previsão. */
  leftLabel?: string;
  incomeLabel: string;
  income: readonly FlowSegment[];
  outflows: readonly FlowSegment[];
}) {
  const sum = (items: readonly FlowSegment[]) =>
    items.reduce((total, item) => total + item.amount, 0);
  const inTotal = sum(income);
  const outTotal = sum(outflows);
  const scale = Math.max(inTotal, outTotal);
  if (scale <= 0) {
    return <p className="text-footnote text-muted-foreground">Nada entrou nem saiu neste mês.</p>;
  }
  const visible = outflows.filter((item) => item.amount > 0);
  const sources = income.filter((item) => item.amount > 0);
  const left = outTotal < inTotal ? inTotal - outTotal : 0;
  const missing = outTotal > inTotal ? outTotal - inTotal : 0;
  const pct = (value: number) => `${(value / scale) * 100}%`;
  const summary =
    inTotal > 0
      ? `Saiu ${formatPercent(outTotal / inTotal, 0)} do que entrou`
      : "Nada entrou no mês";
  return (
    <div className="grid gap-2">
      <div
        role="img"
        aria-label={`${summary}${
          visible.length > 0
            ? `: ${visible
                .map((item) => `${item.label} ${formatPercent(item.amount / outTotal, 0)}`)
                .join(", ")}`
            : ""
        }`}
        className="relative h-3 rounded-full bg-muted"
      >
        <div className="flex h-full gap-0.5 overflow-hidden rounded-full">
          {visible.map((item) => (
            <span
              key={item.key}
              className={cn("h-full min-w-1", item.color)}
              style={{ width: pct(item.amount) }}
            />
          ))}
          {left > 0 ? <span className="h-full bg-chart-3/40" style={{ width: pct(left) }} /> : null}
        </div>
        {missing > 0 ? (
          // O que passou das entradas, hachurado por cima das saídas.
          <span
            aria-hidden="true"
            className="absolute inset-y-0 right-0 rounded-r-full"
            style={{ left: pct(inTotal), backgroundImage: HATCH }}
          />
        ) : null}
        {inTotal > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 h-6 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
            style={{ left: pct(inTotal) }}
          />
        ) : null}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-footnote">
        {visible.map((item) => (
          <li key={item.key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", item.color)} />
            <span className="text-muted-foreground">{item.label}</span>
            <span className="font-medium tabular-nums">
              <Sensitive>{formatBRL(item.amount)}</Sensitive>
            </span>
          </li>
        ))}
        {left > 0 ? (
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-chart-3/40" />
            <span className="text-muted-foreground">{leftLabel}</span>
            <span className="font-medium tabular-nums">
              <Sensitive>{formatBRL(left)}</Sensitive>
            </span>
          </li>
        ) : null}
        {missing > 0 ? (
          <li className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full bg-muted-foreground/40"
            />
            <span className="text-muted-foreground">Faltou (hachurado)</span>
            <span className="font-medium text-loss tabular-nums">
              <Sensitive>{formatBRL(missing)}</Sensitive>
            </span>
          </li>
        ) : null}
      </ul>
      <p className="text-footnote text-muted-foreground">
        <span
          aria-hidden="true"
          className="mr-1.5 inline-block h-3 w-0.5 rounded-full bg-foreground align-middle"
        />
        <span className="font-medium text-foreground">
          {incomeLabel} <Sensitive>{formatBRL(inTotal)}</Sensitive>
        </span>
        {sources.map((item) => (
          <span key={item.key}>
            {" · "}
            {item.label} <Sensitive>{formatBRL(item.amount)}</Sensitive>
          </span>
        ))}
      </p>
    </div>
  );
}

/**
 * De onde veio e para onde foi o dinheiro do mês: as saídas numa barra, com o traço das entradas
 * (pedido do dono de 2026-11-29).
 */
export function DestinationBar({
  destination,
  income,
}: {
  destination: Destination;
  income: IncomeSplit;
}) {
  return (
    <FlowBar
      incomeLabel="Entrou"
      income={income.segments.map((segment) => ({
        key: segment.key,
        label: INCOME_LABELS[segment.key],
        amount: segment.amount,
        color: INCOME_COLORS[segment.key],
      }))}
      outflows={destination.segments
        .filter((segment) => segment.key !== "sobra")
        .map((segment) => ({
          key: segment.key,
          label: DESTINATION_LABELS[segment.key],
          amount: segment.amount,
          color: COLORS[segment.key],
        }))}
    />
  );
}

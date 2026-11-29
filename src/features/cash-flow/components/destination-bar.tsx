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
export type FlowRow = { label: string; segments: readonly FlowSegment[] };

/**
 * Linhas empilhadas na mesma escala (a maior delas ocupa a largura toda): "Entrou" e "Saiu" lado a
 * lado mostram de relance quando saiu mais do que entrou. Só CSS, sem Recharts. O nome acessível
 * traz só as porcentagens, para o modo privacidade não vazar valores.
 */
export function FlowBars({ rows }: { rows: readonly FlowRow[] }) {
  const totals = rows.map((row) => row.segments.reduce((sum, segment) => sum + segment.amount, 0));
  const scale = Math.max(0, ...totals);
  if (scale <= 0) {
    return <p className="text-footnote text-muted-foreground">Nada entrou nem saiu neste mês.</p>;
  }
  return (
    <div className="grid gap-4">
      {rows.map((row, index) => {
        const total = totals[index]!;
        const visible = row.segments.filter((segment) => segment.amount > 0);
        return (
          <div key={row.label} className="grid gap-2">
            <div className="flex items-baseline justify-between gap-3 text-footnote">
              <span className="font-medium">{row.label}</span>
              <span className="font-medium tabular-nums">
                <Sensitive>{formatBRL(total)}</Sensitive>
              </span>
            </div>
            <div
              role="img"
              aria-label={`${row.label}: ${
                visible.length === 0
                  ? "nada"
                  : visible
                      .map(
                        (segment) =>
                          `${segment.label} ${formatPercent(total > 0 ? segment.amount / total : 0, 0)}`,
                      )
                      .join(", ")
              }`}
              className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-muted"
            >
              {visible.map((segment) => (
                <span
                  key={segment.key}
                  className={cn("h-full min-w-1", segment.color)}
                  style={{ width: `${(segment.amount / scale) * 100}%` }}
                />
              ))}
            </div>
            {visible.length > 0 ? (
              <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-footnote">
                {visible.map((segment) => (
                  <li key={segment.key} className="flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={cn("size-2 shrink-0 rounded-full", segment.color)}
                    />
                    <span className="text-muted-foreground">{segment.label}</span>
                    <span className="font-medium tabular-nums">
                      <Sensitive>{formatBRL(segment.amount)}</Sensitive>
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {formatPercent(total > 0 ? segment.amount / total : 0, 0)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/**
 * De onde veio e para onde foi o dinheiro do mês (pedido do dono de 2026-11-29): "Entrou" por grupo
 * e "Saiu" por destino, na mesma escala, e o aviso quando o mês usou mais do que entrou.
 */
export function DestinationBar({
  destination,
  income,
}: {
  destination: Destination;
  income: IncomeSplit;
}) {
  const { segments, shortfall } = destination;
  return (
    <div className="grid gap-3">
      <FlowBars
        rows={[
          {
            label: "Entrou",
            segments: income.segments.map((segment) => ({
              key: segment.key,
              label: INCOME_LABELS[segment.key],
              amount: segment.amount,
              color: INCOME_COLORS[segment.key],
            })),
          },
          {
            label: "Saiu",
            segments: segments
              .filter((segment) => segment.key !== "sobra")
              .map((segment) => ({
                key: segment.key,
                label: DESTINATION_LABELS[segment.key],
                amount: segment.amount,
                color: COLORS[segment.key],
              })),
          },
        ]}
      />
      {segments.some((segment) => segment.key === "sobra") ? (
        <p className="text-footnote text-muted-foreground">
          {DESTINATION_LABELS.sobra}:{" "}
          <Sensitive>
            {formatBRL(segments.find((segment) => segment.key === "sobra")!.amount)}
          </Sensitive>
          .
        </p>
      ) : null}
      {shortfall > 0 ? (
        <p className="text-footnote text-muted-foreground">
          O mês usou <Sensitive>{formatBRL(shortfall)}</Sensitive> além do que entrou, do saldo
          acumulado ou da reserva.
        </p>
      ) : null}
    </div>
  );
}

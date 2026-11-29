import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatPercent } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { Destination, DestinationKey } from "../domain/insights";

export const DESTINATION_LABELS: Record<DestinationKey, string> = {
  consumo: "Gastos do mês",
  parcelas: "Parcelas anteriores",
  investido: "Investido",
  reserva: "Reserva",
  sobra: "Ficou na conta",
};

/** Aportes no azul das séries de aporte (`--chart-1`); os gastos no laranja. */
const COLORS: Record<DestinationKey, string> = {
  consumo: "bg-chart-2",
  parcelas: "bg-chart-5",
  investido: "bg-chart-1",
  reserva: "bg-chart-7",
  sobra: "bg-chart-3",
};

/**
 * Para onde foi o que entrou: uma barra 100% empilhada com a legenda em reais. Só CSS, sem
 * Recharts. O nome acessível traz só as porcentagens, para o modo privacidade não vazar valores.
 */
export function DestinationBar({ destination }: { destination: Destination }) {
  const { segments, shortfall } = destination;
  if (segments.length === 0) {
    return <p className="text-footnote text-muted-foreground">Nada entrou nem saiu neste mês.</p>;
  }
  const summary = segments
    .map((segment) => `${DESTINATION_LABELS[segment.key]} ${formatPercent(segment.share, 0)}`)
    .join(", ");
  return (
    <div className="grid gap-3">
      <div
        role="img"
        aria-label={`Para onde foi o dinheiro: ${summary}`}
        className="flex h-3 gap-0.5 overflow-hidden rounded-full"
      >
        {segments.map((segment) => (
          <span
            key={segment.key}
            className={cn("h-full min-w-1", COLORS[segment.key])}
            style={{ flexGrow: segment.share, flexBasis: 0 }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-footnote">
        {segments.map((segment) => (
          <li key={segment.key} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn("size-2 shrink-0 rounded-full", COLORS[segment.key])}
            />
            <span className="text-muted-foreground">{DESTINATION_LABELS[segment.key]}</span>
            <span className="font-medium tabular-nums">
              <Sensitive>{formatBRL(segment.amount)}</Sensitive>
            </span>
            <span className="text-muted-foreground tabular-nums">
              {formatPercent(segment.share, 0)}
            </span>
          </li>
        ))}
      </ul>
      {shortfall > 0 ? (
        <p className="text-footnote text-muted-foreground">
          O mês usou <Sensitive>{formatBRL(shortfall)}</Sensitive> além do que entrou, do saldo
          acumulado ou da reserva.
        </p>
      ) : null}
    </div>
  );
}

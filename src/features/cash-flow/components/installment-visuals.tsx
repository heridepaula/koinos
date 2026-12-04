import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import {
  billBarShares,
  installmentCells,
  monthBarShares,
  type BarShares,
} from "../domain/installment-visual";

// A ideia (design 2026-12-04-parcelas-visuais): cheio = já decidido, vazio = ainda é seu. A barra
// mostra o mês, a tira de casinhas mostra a compra.

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

const pct = (share: number) => `${(share * 100).toFixed(3)}%`;

/** Parcelas que ainda vão cair: listradas, para não parecerem já lançadas. */
const PENDING_STRIPES =
  "bg-[repeating-linear-gradient(135deg,var(--color-chart-5)_0_5px,color-mix(in_oklab,var(--color-chart-5)_55%,transparent)_5px_10px)]";

function Swatch({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("mr-1.5 inline-block size-2.5 rounded-[3px] align-[-1px]", className)}
    />
  );
}

/**
 * A barra do mês, no topo: o teto inteiro dividido em parcelas (já presas), gasto novo e livre.
 * Não aparece sem parcelas: sem elas o mês não tem nada "preso" para mostrar.
 */
export function MonthBar({
  ceiling,
  installments,
  pending,
  newSpend,
  showPending,
}: {
  ceiling: number | null;
  installments: number;
  pending: number;
  newSpend: number;
  /** Só o mês corrente tem parcelas que ainda vão cair. */
  showPending: boolean;
}) {
  if (installments <= 0) return null;
  const shares: BarShares | null = monthBarShares({
    ceiling,
    installments,
    pending: showPending ? pending : 0,
    newSpend,
  });
  if (!shares) return null;
  const free = Math.max(0, (ceiling ?? 0) - installments - newSpend);
  return (
    <div className="grid gap-2">
      <div
        role="img"
        aria-label={`Parcelas ${formatBRL(installments)}, gasto novo ${formatBRL(newSpend)}${
          ceiling !== null && free > 0 ? `, livre ${formatBRL(free)}` : ""
        }`}
        className={cn(
          "flex h-7 overflow-hidden rounded-xl bg-muted ring-1 ring-border/60",
          shares.over && "ring-2 ring-loss",
        )}
      >
        <div className="bar-fill flex h-full w-full">
          <span className="h-full bg-chart-5" style={{ width: pct(shares.launched) }} />
          {shares.pending > 0 ? (
            <span
              className={cn("h-full", PENDING_STRIPES)}
              style={{ width: pct(shares.pending) }}
            />
          ) : null}
          <span className="h-full bg-chart-1" style={{ width: pct(shares.fresh) }} />
        </div>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-footnote text-muted-foreground tabular-nums">
        <span>
          <Swatch className="bg-chart-5" />
          <span className="font-medium text-foreground">{money(installments)}</span> já presos
        </span>
        <span>
          <Swatch className="bg-chart-1" />
          <span className="font-medium text-foreground">{money(newSpend)}</span> gasto novo
        </span>
        {ceiling !== null && free > 0 ? (
          <span>
            <Swatch className="bg-muted ring-1 ring-border" />
            <span className="font-medium text-foreground">{money(free)}</span> livre
          </span>
        ) : null}
      </p>
      {showPending && pending > 0 ? (
        <p className="flex items-center gap-1.5 text-footnote text-muted-foreground tabular-nums">
          <Swatch className={PENDING_STRIPES} />
          Listrado: {money(pending)} ainda vão cair na fatura.
        </p>
      ) : null}
    </div>
  );
}

/** A fatura em barra: parcelas já feitas, gasto novo e o que o banco cobrou sem detalhar. */
export function BillBar({
  installments,
  newSpend,
  other,
}: {
  installments: number;
  newSpend: number;
  other: number;
}) {
  const shares = billBarShares({ installments, newSpend, other });
  if (!shares || installments <= 0) return null;
  return (
    <div className="grid gap-2">
      <div
        role="img"
        aria-label={`Parcelas ${formatBRL(installments)}, gasto novo ${formatBRL(newSpend)}`}
        className="flex h-5 overflow-hidden rounded-lg bg-muted ring-1 ring-border/60"
      >
        <div className="bar-fill flex h-full w-full">
          <span className="h-full bg-chart-5" style={{ width: pct(shares.installments) }} />
          <span className="h-full bg-chart-1" style={{ width: pct(shares.fresh) }} />
        </div>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-footnote text-muted-foreground tabular-nums">
        <span>
          <Swatch className="bg-chart-5" />
          <span className="font-medium text-foreground">{money(installments)}</span> parcelas
        </span>
        <span>
          <Swatch className="bg-chart-1" />
          <span className="font-medium text-foreground">{money(newSpend)}</span> gasto novo
        </span>
      </p>
    </div>
  );
}

/**
 * A tira de casinhas de uma compra parcelada ("3/10"): cheia = já paga, tracejada = a deste mês,
 * vazia = ainda falta. Nada sem parcela. Decorativa: o texto da linha já diz "parcela 3/10".
 */
export function InstallmentStrip({
  installment,
  className,
}: {
  installment: string | null;
  className?: string;
}) {
  const cells = installmentCells(installment);
  if (!cells) return null;
  return (
    <span aria-hidden="true" className={cn("flex h-2 w-full max-w-40 gap-0.5", className)}>
      {Array.from({ length: cells.paid }, (_, index) => (
        <span key={`p${index}`} className="h-full flex-1 rounded-[3px] bg-chart-5" />
      ))}
      <span className="h-full flex-1 rounded-[3px] border border-dashed border-chart-5" />
      {Array.from({ length: cells.left }, (_, index) => (
        <span
          key={`l${index}`}
          className="h-full flex-1 rounded-[3px] bg-muted ring-1 ring-border"
        />
      ))}
    </span>
  );
}

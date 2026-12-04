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

/** O quadradinho de "já presos" quando parte dele é listrada na barra: metade lisa, metade listrada. */
const HELD_PARTLY_STRIPED =
  "bg-[linear-gradient(90deg,var(--color-chart-5)_0_50%,transparent_50%),repeating-linear-gradient(135deg,var(--color-chart-5)_0_3px,color-mix(in_oklab,var(--color-chart-5)_55%,transparent)_3px_6px)]";

function Swatch({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("mr-1.5 inline-block size-2.5 rounded-[3px] align-[-1px]", className)}
    />
  );
}

/**
 * A barra do mês, no topo: o teto inteiro dividido em parcelados, pós-fechamento (compras feitas
 * antes do mês, que já estão nas faturas dele), gasto do mês e livre. Sem nada preso não aparece: não
 * há o que mostrar. A nota "Listrado" só aparece quando parte das parcelas já caiu.
 */
export function MonthBar({
  ceiling,
  installments,
  pending,
  newSpend,
  earlier,
  showPending,
  onShowEarlier,
}: {
  ceiling: number | null;
  installments: number;
  pending: number;
  newSpend: number;
  /** Do gasto novo, o que foi comprado antes do mês. */
  earlier: number;
  /** Só o mês corrente tem parcelas que ainda vão cair. */
  showPending: boolean;
  /** Abre a lista das compras de antes do mês. */
  onShowEarlier?: () => void;
}) {
  if (installments + earlier <= 0) return null;
  const shares: BarShares | null = monthBarShares({
    ceiling,
    installments,
    pending: showPending ? pending : 0,
    newSpend,
    earlier,
  });
  if (!shares) return null;
  const fresh = Math.max(0, newSpend - earlier);
  const free = Math.max(0, (ceiling ?? 0) - installments - newSpend);
  const partlyPending = shares.pending > 0 && pending < installments;
  const installmentsSwatch = partlyPending
    ? HELD_PARTLY_STRIPED
    : shares.pending > 0
      ? PENDING_STRIPES
      : "bg-chart-5";
  return (
    <div className="grid gap-2">
      <div
        role="img"
        aria-label={`Parcelados ${formatBRL(installments)}, pós-fechamento ${formatBRL(earlier)}, gasto do mês ${formatBRL(fresh)}${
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
          {shares.earlier > 0 ? (
            <span className="h-full bg-chart-4" style={{ width: pct(shares.earlier) }} />
          ) : null}
          <span className="h-full bg-chart-1" style={{ width: pct(shares.fresh) }} />
        </div>
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-footnote text-muted-foreground tabular-nums">
        {installments > 0 ? (
          <span>
            <Swatch className={installmentsSwatch} />
            <span className="font-medium text-foreground">{money(installments)}</span> parcelados
          </span>
        ) : null}
        {earlier > 0 ? (
          <span title="Compras feitas depois do fechamento da fatura anterior">
            <Swatch className="bg-chart-4" />
            <span className="font-medium text-foreground">{money(earlier)}</span>{" "}
            {onShowEarlier ? (
              <button
                type="button"
                onClick={onShowEarlier}
                className="rounded-md underline decoration-dotted underline-offset-4 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none pointer-coarse:py-3"
              >
                pós-fechamento
              </button>
            ) : (
              "pós-fechamento"
            )}
          </span>
        ) : null}
        <span>
          <Swatch className="bg-chart-1" />
          <span className="font-medium text-foreground">{money(fresh)}</span> gasto do mês
        </span>
        {ceiling !== null && free > 0 ? (
          <span>
            <Swatch className="bg-muted ring-1 ring-border" />
            <span className="font-medium text-foreground">{money(free)}</span> livre
          </span>
        ) : null}
      </p>
      {showPending && pending > 0 && pending < installments ? (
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

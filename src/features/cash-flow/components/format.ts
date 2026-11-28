import { formatPercent } from "@/shared/lib/format";
import { addMonths } from "@/shared/lib/time";
import type { PaceStatus } from "../domain/pacing";

// Textos curtos da tela do fluxo de caixa, puros para testar.

export const PACE_LABELS: Record<PaceStatus, string> = {
  HEALTHY: "No ritmo",
  WARNING: "Atenção ao ritmo",
  EXCEEDED: "Teto estourado",
};

/** O tom do selo do ritmo: verde, âmbar ou vermelho. */
export function paceTone(status: PaceStatus): "gain" | "warn" | "loss" {
  if (status === "HEALTHY") return "gain";
  return status === "WARNING" ? "warn" : "loss";
}

/** Uma razão em porcentagem inteira ("43%"), ou o travessão quando não há. */
export function ratioText(value: number | null): string {
  return value === null ? "—" : formatPercent(value, 0);
}

const oneDecimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** "3 meses", "1,5 mês", "1 mês" ou o travessão. */
export function reserveMonthsText(months: number | null): string {
  if (months === null) return "—";
  return `${oneDecimal.format(months)} ${months < 2 ? "mês" : "meses"}`;
}

/** Meses oferecidos para o início do controle: os 24 até o atual, e o salvo se for mais antigo. */
export function startMonthChoices(currentMonth: string, keep: string | null): string[] {
  const choices = Array.from({ length: 24 }, (_, index) => addMonths(currentMonth, -index));
  return keep !== null && keep < choices[choices.length - 1]! ? [...choices, keep] : choices;
}

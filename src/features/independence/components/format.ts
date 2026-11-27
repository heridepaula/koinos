import { formatPercent } from "@/shared/lib/format";
import { durationLabel } from "../domain/plan";
import type { IndependencePlan, IndependenceSummary } from "../domain/types";

/** "2042-09" vira "09/2042". */
export function monthSlash(monthKey: string): string {
  const [year, month] = monthKey.split("-");
  return `${month}/${year}`;
}

/** Verde quando chega até a idade alvo, âmbar quando passa dela, neutro sem previsão. */
export type VerdictTone = "gain" | "warn" | "neutral";

/**
 * A previsão contra a idade alvo, numa frase curta: "2 anos e 3 meses antes dos 55", "10 anos e
 * 10 meses depois dos 45", "Na idade alvo, aos 50", "Meta alcançada" ou "Sem previsão no ritmo de
 * hoje". A diferença conta os meses até a idade alvo (anos inteiros, como o domínio).
 */
export function forecastVerdict(
  plan: IndependencePlan,
  summary: IndependenceSummary,
): { tone: VerdictTone; text: string } {
  if (summary.months === 0) return { tone: "gain", text: "Meta alcançada" };
  if (summary.months === null) return { tone: "neutral", text: "Sem previsão no ritmo de hoje" };
  const gap = 12 * Math.max(0, plan.targetAge - plan.currentAge) - summary.months;
  if (gap === 0) return { tone: "gain", text: `Na idade alvo, aos ${plan.targetAge}` };
  return gap > 0
    ? { tone: "gain", text: `${durationLabel(gap)} antes dos ${plan.targetAge}` }
    : { tone: "warn", text: `${durationLabel(-gap)} depois dos ${plan.targetAge}` };
}

/** O número do card de prazo: "Aos ~55 anos", "Meta alcançada" ou "Sem previsão". */
export function forecastTitle(summary: IndependenceSummary): string {
  if (summary.months === 0) return "Meta alcançada";
  if (summary.months === null || summary.predictedAge === null) return "Sem previsão";
  return `Aos ~${summary.predictedAge} anos`;
}

/**
 * Para quando é a meta: "aos 45, daqui a 8 anos", "aos 45, daqui a 1 ano" ou, com a idade alvo
 * hoje, "aos 45, a partir de hoje".
 */
export function retirementLabel(plan: IndependencePlan, summary: IndependenceSummary): string {
  const { years } = summary;
  if (years <= 0) return `aos ${plan.targetAge}, a partir de hoje`;
  return `aos ${plan.targetAge}, daqui a ${years} ${years === 1 ? "ano" : "anos"}`;
}

/**
 * De onde vem o rendimento da conta, numa expressão: "o DY de 13,2% ao ano dos seus ativos" ou, sem
 * DY ainda, "o rendimento de referência de 9,5% ao ano".
 */
export function yieldLabel(summary: IndependenceSummary): string {
  const rate = formatPercent(summary.annualYield, 1);
  return summary.yieldSource === "dy"
    ? `o DY de ${rate} ao ano dos seus ativos`
    : `o rendimento de referência de ${rate} ao ano`;
}

/** O cenário só com os proventos, para o card do prazo. */
export type SoloForecast = {
  /** "aos ~50, daqui a 10 anos e 3 meses" ou "sem previsão". */
  age: string;
  /** "3 anos e 1 mês", quanto o aporte de hoje antecipa; null sem diferença. */
  saved: string | null;
  selfSufficient: boolean;
  /** A frase da nota. */
  note: string;
};

/**
 * O prazo sem nenhum aporte do bolso, ao lado do de hoje. Null quando não há o que comparar: a meta
 * já alcançada, sem previsão com o bolso ou sem aporte do bolso hoje (os dois cenários são o mesmo).
 */
export function soloForecast(
  plan: IndependencePlan,
  summary: IndependenceSummary,
): SoloForecast | null {
  if (summary.months === null || summary.months === 0 || summary.monthlyAporte <= 0) return null;
  const alone = summary.monthsWithoutAporte;
  if (alone === null || summary.predictedAgeWithoutAporte === null) {
    return {
      age: "sem previsão",
      saved: null,
      selfSufficient: false,
      note: "Sem o bolso, os proventos sozinhos não levam o patrimônio à meta.",
    };
  }
  const age = `aos ~${summary.predictedAgeWithoutAporte}, daqui a ${durationLabel(alone)}`;
  const saved =
    summary.monthsSavedByAporte !== null && summary.monthsSavedByAporte > 0
      ? durationLabel(summary.monthsSavedByAporte)
      : null;
  return {
    age,
    saved,
    selfSufficient: summary.selfSufficient,
    note: summary.selfSufficient
      ? `Mesmo sem novos aportes do bolso, os proventos reinvestidos chegam à meta até os ${plan.targetAge}: o aporte do bolso virou opcional para essa idade e só antecipa a data.`
      : `Sem o bolso, a meta chegaria ${durationLabel(alone - 12 * summary.years)} depois dos ${plan.targetAge}, só com os proventos reinvestidos.`,
  };
}

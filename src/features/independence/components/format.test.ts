import { describe, expect, it } from "vitest";
import { independenceSummary } from "../domain/plan";
import type { IndependencePlan } from "../domain/types";
import {
  forecastTitle,
  forecastVerdict,
  monthSlash,
  retirementLabel,
  soloForecast,
  yieldLabel,
} from "./format";

/** O exemplo da spec v2 §2.6, com a conta de §10: aos ~47, alvo 45. */
const example: IndependencePlan = {
  currentAge: 40,
  targetAge: 45,
  externalWealth: 0,
  essentialMonthly: 10_000,
  seasonalYearly: 12_000,
  travelYearly: 24_000,
  spouseAge: 38,
  dependents: 2,
  youngestAge: 6,
  educationMonthly: 2_500,
  educationUntil: 24,
  healthLevel: "conforto",
};

/** O DY do exemplo: 12% ao ano, 1% ao mês (86 meses com R$ 1 milhão e R$ 8.000 por mês). */
const DY = 0.12;

const summaryOf = (
  plan: IndependencePlan,
  koinosWealth: number,
  monthlyAporte: number,
  portfolioYield: number | null = DY,
) =>
  independenceSummary({
    plan,
    koinosWealth,
    monthlyAporte,
    portfolioYield,
    currentMonth: "2026-11",
  });

describe("forecastVerdict", () => {
  it("depois da idade alvo: âmbar, com a diferença em anos e meses", () => {
    const summary = summaryOf(example, 1_000_000, 8_000); // 86 meses; a idade alvo está a 60
    expect(forecastVerdict(example, summary)).toEqual({
      tone: "warn",
      text: "2 anos e 2 meses depois dos 45",
    });
  });

  it("antes da idade alvo: verde, com a folga do domínio", () => {
    const plan = { ...example, targetAge: 60 };
    const summary = summaryOf(plan, 1_000_000, 8_000); // 132 meses de 240
    expect(summary.slackMonths).toBe(108);
    expect(forecastVerdict(plan, summary)).toEqual({
      tone: "gain",
      text: "9 anos antes dos 60",
    });
  });

  it("meta alcançada e sem previsão", () => {
    expect(forecastVerdict(example, summaryOf(example, 9_000_000, 0))).toEqual({
      tone: "gain",
      text: "Meta alcançada",
    });
    expect(forecastVerdict(example, summaryOf(example, 0, 0))).toEqual({
      tone: "neutral",
      text: "Sem previsão no ritmo de hoje",
    });
  });

  it("idade alvo hoje: todo o prazo conta como atraso", () => {
    const plan = { ...example, targetAge: 40 };
    const summary = summaryOf(plan, 1_000_000, 8_000); // 66 meses
    expect(forecastVerdict(plan, summary)).toEqual({
      tone: "warn",
      text: "5 anos e 6 meses depois dos 40",
    });
  });
});

describe("forecastTitle", () => {
  it("a idade prevista, a meta alcançada ou sem previsão", () => {
    expect(forecastTitle(summaryOf(example, 1_000_000, 8_000))).toBe("Aos ~47 anos");
    expect(forecastTitle(summaryOf(example, 9_000_000, 0))).toBe("Meta alcançada");
    expect(forecastTitle(summaryOf(example, 0, 0))).toBe("Sem previsão");
  });
});

describe("yieldLabel", () => {
  it("o DY dos ativos ou, sem DY ainda, o rendimento de referência", () => {
    expect(yieldLabel(summaryOf(example, 1_000_000, 8_000, 0.132))).toBe(
      "o DY de 13,2% ao ano dos seus ativos",
    );
    expect(yieldLabel(summaryOf(example, 1_000_000, 8_000, null))).toBe(
      "o rendimento de referência de 9,5% ao ano",
    );
  });
});

describe("retirementLabel", () => {
  it("a idade alvo e os anos até ela, no singular com 1 e a partir de hoje com 0", () => {
    expect(retirementLabel(example, summaryOf(example, 1_000_000, 8_000))).toBe(
      "aos 45, daqui a 5 anos",
    );
    const nextYear = { ...example, currentAge: 44 };
    expect(retirementLabel(nextYear, summaryOf(nextYear, 1_000_000, 8_000))).toBe(
      "aos 45, daqui a 1 ano",
    );
    const today = { ...example, currentAge: 45 };
    expect(retirementLabel(today, summaryOf(today, 1_000_000, 8_000))).toBe(
      "aos 45, a partir de hoje",
    );
  });
});

describe("monthSlash", () => {
  it("AAAA-MM vira MM/AAAA", () => {
    expect(monthSlash("2042-09")).toBe("09/2042");
  });
});

describe("soloForecast", () => {
  it("o exemplo: sem o bolso aos ~50, e o aporte de hoje antecipa 3 anos e 1 mês", () => {
    const solo = soloForecast(example, summaryOf(example, 1_000_000, 8_000));
    expect(solo).toEqual({
      age: "aos ~50, daqui a 10 anos e 3 meses",
      saved: "3 anos e 1 mês",
      selfSufficient: false,
      note: "Sem o bolso, a meta chegaria 5 anos e 3 meses depois dos 45, só com os proventos reinvestidos.",
    });
  });

  it("autossuficiente: o aporte do bolso vira opcional para a idade alvo", () => {
    const plan = { ...example, targetAge: 60 };
    const solo = soloForecast(plan, summaryOf(plan, 1_000_000, 8_000))!;
    expect(solo.selfSufficient).toBe(true);
    expect(solo.note).toContain("opcional");
    expect(solo.note).toContain("até os 60");
  });

  it("sem patrimônio, sem previsão só com os proventos", () => {
    const solo = soloForecast(example, summaryOf(example, 0, 8_000))!;
    expect(solo.age).toBe("sem previsão");
    expect(solo.selfSufficient).toBe(false);
  });

  it("nada a comparar: meta alcançada ou sem aporte do bolso", () => {
    expect(soloForecast(example, summaryOf(example, 9_000_000, 8_000))).toBeNull();
    expect(soloForecast(example, summaryOf(example, 1_000_000, 0))).toBeNull();
  });
});

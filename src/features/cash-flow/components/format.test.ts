import { describe, expect, it } from "vitest";
import {
  dividendsHref,
  launchedText,
  PACE_LABELS,
  paceTone,
  ratioText,
  reserveMonthsText,
  startMonthChoices,
  turnoverMonthName,
  yieldPhrase,
} from "./format";

describe("os textos da tela", () => {
  it("o selo do ritmo e o tom dele", () => {
    expect(PACE_LABELS).toEqual({
      HEALTHY: "No ritmo",
      WARNING: "Atenção ao ritmo",
      EXCEEDED: "Teto estourado",
    });
    expect(paceTone("HEALTHY")).toBe("gain");
    expect(paceTone("WARNING")).toBe("warn");
    expect(paceTone("EXCEEDED")).toBe("loss");
  });

  it("uma razão em porcentagem inteira, ou o travessão sem ela", () => {
    expect(ratioText(null)).toBe("—");
    expect(ratioText(0.425)).toBe("43%");
  });

  it("os meses de reserva", () => {
    expect(reserveMonthsText(3)).toBe("3 meses");
    expect(reserveMonthsText(1.5)).toBe("1,5 mês");
    expect(reserveMonthsText(1)).toBe("1 mês");
    expect(reserveMonthsText(null)).toBe("—");
  });
});

describe("startMonthChoices", () => {
  it("os 24 meses até o atual, do mais novo ao mais velho", () => {
    const choices = startMonthChoices("2026-11", null);
    expect(choices).toHaveLength(24);
    expect(choices[0]).toBe("2026-11");
    expect(choices[23]).toBe("2024-12");
  });

  it("mantém o início salvo quando ele é mais antigo", () => {
    expect(startMonthChoices("2026-11", "2023-05").at(-1)).toBe("2023-05");
    expect(startMonthChoices("2026-11", "2026-09")).toHaveLength(24);
  });
});

describe("os textos da virada e dos fixos", () => {
  it("o mês da virada por extenso, com maiúscula: começa a frase", () => {
    expect(turnoverMonthName("2026-10")).toBe("Outubro");
    expect(turnoverMonthName("2026-03")).toBe("Março");
  });

  it("de onde vem o rendimento do custo de oportunidade", () => {
    expect(yieldPhrase("dy")).toBe("pelo DY da carteira");
    expect(yieldPhrase("reference")).toBe("pelo rendimento de referência de 9,5% ao ano");
  });

  it("o aviso do Lançar fixos, com nada lançado numa aba antiga", () => {
    expect(launchedText(0)).toBe("Os fixos deste mês já estavam lançados.");
    expect(launchedText(1)).toBe("1 lançamento fixo registrado.");
    expect(launchedText(3)).toBe("3 lançamentos fixos registrados.");
  });

  it("os proventos do mês, na página de Proventos", () => {
    expect(dividendsHref("2026-10")).toBe("/proventos?mes=2026-10");
  });
});

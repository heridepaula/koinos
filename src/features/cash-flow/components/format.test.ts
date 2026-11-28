import { describe, expect, it } from "vitest";
import { PACE_LABELS, paceTone, ratioText, reserveMonthsText, startMonthChoices } from "./format";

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

import { describe, expect, it } from "vitest";
import { PACE_LABELS, paceTone, ratioText, reserveMonthsText } from "./format";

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

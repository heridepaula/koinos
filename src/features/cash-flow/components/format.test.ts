import { describe, expect, it } from "vitest";
import {
  billSubtitle,
  connectionStatusText,
  purchasesCount,
  syncErrorText,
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

describe("os textos dos cartões", () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

  it("billSubtitle: o banco, o fechamento e o vencimento", () => {
    expect(
      billSubtitle({
        institution: "BANCO INTER",
        closedOn: day("2026-11-23"),
        dueDate: day("2026-12-01"),
      }),
    ).toBe("BANCO INTER · fechou em 23/11 · vence em 01/12");
    expect(
      billSubtitle({ institution: null, closedOn: day("2026-11-05"), dueDate: day("2026-11-15") }),
    ).toBe("fechou em 05/11 · vence em 15/11");
  });

  it("purchasesCount no singular e no plural", () => {
    expect(purchasesCount(1)).toBe("1 compra");
    expect(purchasesCount(110)).toBe("110 compras");
  });

  it("cada código de erro tem texto", () => {
    for (const code of ["NOT_FOUND", "UNAUTHORIZED", "UNAVAILABLE", "INVALID_DATA"] as const) {
      expect(syncErrorText(code).length).toBeGreaterThan(10);
    }
  });

  it("connectionStatusText pelo estado", () => {
    const base = {
      id: "c1",
      label: "BANCO INTER",
      cards: ["BLACK"],
      lastSyncAt: new Date("2026-11-28T17:20:00Z"),
      itemUpdatedAt: new Date("2026-11-28T12:30:00Z"),
      error: null,
      canRefresh: true,
    };
    expect(connectionStatusText({ ...base, state: "READING" })).toBe("Lendo a Pluggy…");
    expect(connectionStatusText({ ...base, state: "NEVER", lastSyncAt: null })).toBe(
      "Ainda não lido.",
    );
    expect(connectionStatusText({ ...base, state: "OK" })).toBe(
      "Lido em 28/11 às 14:20 · a Pluggy atualizou em 28/11 às 09:30",
    );
    expect(connectionStatusText({ ...base, state: "ERROR", error: "NOT_FOUND" })).toBe(
      `Falhou em 28/11 às 14:20: ${syncErrorText("NOT_FOUND")}`,
    );
  });
});

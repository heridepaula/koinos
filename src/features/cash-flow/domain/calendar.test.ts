import { describe, expect, it } from "vitest";
import { dayInMonth, daysInMonth, monthOptions, newEntryDate, viewMonth } from "./calendar";

describe("daysInMonth", () => {
  it("conta os dias do mês, com o fevereiro bissexto", () => {
    expect(daysInMonth("2026-02")).toBe(28);
    expect(daysInMonth("2028-02")).toBe(29);
    expect(daysInMonth("2026-11")).toBe(30);
  });
});

describe("dayInMonth", () => {
  it("limita o dia ao fim do mês, à meia-noite UTC", () => {
    expect(dayInMonth("2026-11", 31).toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(dayInMonth("2026-10", 5).toISOString()).toBe("2026-10-05T00:00:00.000Z");
  });
});

describe("viewMonth", () => {
  it("aceita um mês do controle", () => {
    expect(viewMonth("2026-10", "2026-09", "2026-11")).toBe("2026-10");
  });

  it("antes do início, no futuro, inválido ou ausente, cai no mês atual", () => {
    expect(viewMonth("2026-08", "2026-09", "2026-11")).toBe("2026-11");
    expect(viewMonth("2026-12", "2026-09", "2026-11")).toBe("2026-11");
    expect(viewMonth("2026-13", "2026-09", "2026-11")).toBe("2026-11");
    expect(viewMonth(null, "2026-09", "2026-11")).toBe("2026-11");
  });
});

describe("monthOptions", () => {
  it("os meses do controle, do mais novo ao mais velho", () => {
    expect(monthOptions("2026-09", "2026-11")).toEqual(["2026-11", "2026-10", "2026-09"]);
  });
});

describe("newEntryDate", () => {
  const today = new Date("2026-11-28T00:00:00.000Z");

  it("no mês atual, hoje", () => {
    expect(newEntryDate("2026-11", today).toISOString()).toBe("2026-11-28T00:00:00.000Z");
  });

  it("vendo um mês passado, o último dia dele, para o lançamento cair no mês da tela", () => {
    expect(newEntryDate("2026-10", today).toISOString()).toBe("2026-10-31T00:00:00.000Z");
    expect(newEntryDate("2026-02", today).toISOString()).toBe("2026-02-28T00:00:00.000Z");
  });
});

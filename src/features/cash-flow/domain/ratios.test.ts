import { describe, expect, it } from "vitest";
import { addMonths } from "@/shared/lib/time";
import type { CashMonth } from "./cash-month";
import { freedomSummary, opportunityCost } from "./ratios";

const monthOf = (patch: Partial<CashMonth>): CashMonth => ({
  month: "2026-10",
  closed: true,
  carryIn: 0,
  b3Dividends: 0,
  b3Count: 0,
  inflows: 0,
  outflows: 0,
  reserveIn: 0,
  reserveOut: 0,
  covered: 0,
  result: 0,
  carryOut: 0,
  reserveBegin: 0,
  reserveEnd: 0,
  consumption: 0,
  essentialNet: 0,
  fixedConsumption: 0,
  passive: 0,
  invested: 0,
  totals: [],
  ...patch,
});

const open = (patch: Partial<CashMonth> = {}) =>
  monthOf({ month: "2026-11", closed: false, ...patch });

describe("freedomSummary", () => {
  it("nulo sem consumo", () => {
    const viewed = open({ passive: 100 });
    expect(freedomSummary([viewed], viewed)).toMatchObject({ freedom: null, monthFreedom: null });
  });

  it("soma os meses fechados, não tira a média das razões", () => {
    const viewed = open();
    const months = [
      monthOf({ month: "2026-09", passive: 100, consumption: 1_000 }),
      monthOf({ month: "2026-10", passive: 900, consumption: 1_000 }),
      viewed,
    ];
    expect(freedomSummary(months, viewed)).toMatchObject({
      freedom: 0.5,
      windowMonths: 2,
      usesMonth: false,
    });
  });

  it("a janela para nos 12 meses fechados mais novos", () => {
    const closed = Array.from({ length: 14 }, (_, index) =>
      monthOf({
        month: addMonths("2025-09", index),
        passive: index < 2 ? 10_000 : 100,
        consumption: 1_000,
      }),
    );
    const viewed = open();
    expect(freedomSummary([...closed, viewed], viewed)).toMatchObject({
      windowMonths: 12,
      freedom: 0.1,
    });
  });

  it("vendo um mês passado, a janela termina nele", () => {
    const september = monthOf({ month: "2026-09", passive: 100, consumption: 1_000 });
    const months = [
      september,
      monthOf({ month: "2026-10", passive: 900, consumption: 1_000 }),
      open(),
    ];
    expect(freedomSummary(months, september)).toMatchObject({ windowMonths: 1, freedom: 0.1 });
  });

  it("sem mês fechado, usa o próprio mês", () => {
    const viewed = open({ passive: 200, consumption: 1_000 });
    expect(freedomSummary([viewed], viewed)).toMatchObject({
      usesMonth: true,
      windowMonths: 0,
      freedom: 0.2,
    });
  });

  it("essencial coberto, taxa de poupança e capacidade de aporte", () => {
    const month = monthOf({
      passive: 2_000,
      essentialNet: 4_000,
      inflows: 10_000,
      consumption: 6_000,
    });
    expect(freedomSummary([month], month)).toMatchObject({
      essentialCovered: 0.5,
      savingsRate: 0.4,
      monthCapacity: 4_000,
    });
  });

  it("meses de reserva pelo essencial médio", () => {
    const month = (reserveEnd: number, essentialNet: number) =>
      monthOf({ reserveEnd, essentialNet, consumption: essentialNet });
    const covered = month(12_000, 4_000);
    expect(freedomSummary([covered], covered).reserveMonths).toBe(3);
    const negative = month(-500, 4_000);
    expect(freedomSummary([negative], negative).reserveMonths).toBe(0);
    const noEssential = month(12_000, 0);
    expect(freedomSummary([noEssential], noEssential).reserveMonths).toBeNull();
  });
});

describe("opportunityCost", () => {
  it("a sobra parada vezes o rendimento do mês, no centavo", () => {
    expect(opportunityCost(3_450, 0.0118)).toBe(40.71);
    expect(opportunityCost(-100, 0.01)).toBe(0);
    expect(opportunityCost(0, 0.01)).toBe(0);
  });
});

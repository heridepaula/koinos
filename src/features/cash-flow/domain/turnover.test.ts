import { describe, expect, it } from "vitest";
import { monthOf } from "./test-support";
import { maxTurnoverAporte, pendingTurnover } from "./turnover";

const september = (patch: Parameters<typeof monthOf>[0]) => monthOf({ month: "2026-09", ...patch });

const pending = (patch: Partial<Parameters<typeof pendingTurnover>[0]>) =>
  pendingTurnover({
    months: [september({ result: 3_450, carryOut: 3_450 })],
    currentMonth: "2026-10",
    startMonth: "2026-09",
    reviewedThrough: null,
    ...patch,
  });

describe("pendingTurnover", () => {
  it("a sobra do mês anterior pede virada", () => {
    expect(pending({})).toEqual({
      month: "2026-09",
      kind: "SURPLUS",
      result: 3_450,
      covered: 0,
      carryOut: 3_450,
      uncovered: 0,
    });
  });

  it("mês já revisado não pede", () => {
    expect(pending({ reviewedThrough: "2026-09" })).toBeNull();
    expect(pending({ reviewedThrough: "2026-10" })).toBeNull();
  });

  it("mês anterior ao início não pede", () => {
    expect(pending({ startMonth: "2026-10" })).toBeNull();
  });

  it("déficit coberto pela reserva: só o aviso", () => {
    const months = [september({ result: -800, covered: 800, carryOut: 0 })];
    expect(pending({ months })).toMatchObject({ kind: "DEFICIT", covered: 800, uncovered: 0 });
  });

  it("déficit parcial: o que a reserva não cobriu", () => {
    const months = [september({ result: -800, covered: 300, carryOut: -500 })];
    expect(pending({ months })).toMatchObject({ kind: "DEFICIT", uncovered: 500 });
  });

  it("mês que fechou em zero não pede", () => {
    expect(pending({ months: [september({})] })).toBeNull();
  });

  it("só o mês anterior ao atual pede", () => {
    const months = [
      september({ result: 100, carryOut: 100 }),
      monthOf({ month: "2026-10", carryIn: 100, result: 200, carryOut: 200 }),
    ];
    expect(pending({ months, currentMonth: "2026-11", reviewedThrough: "2026-08" })?.month).toBe(
      "2026-10",
    );
  });
});

describe("maxTurnoverAporte", () => {
  it("a sobra inteira; nada num déficit", () => {
    expect(maxTurnoverAporte(pending({})!)).toBe(3_450);
    const deficit = pending({
      months: [september({ result: -800, covered: 300, carryOut: -500 })],
    });
    expect(maxTurnoverAporte(deficit!)).toBe(0);
  });
});

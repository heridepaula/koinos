import { describe, expect, it } from "vitest";
import { buildCategories } from "./categories";
import { recurringSuggestions } from "./recurring";
import type { CashEntry } from "./types";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const entry = (patch: Partial<CashEntry>): CashEntry => ({
  id: "e1",
  direction: "OUT",
  category: "moradia",
  amount: 3_000,
  date: day("2026-10-05"),
  description: null,
  recurring: true,
  source: "MANUAL",
  turnoverOf: null,
  ...patch,
});

const suggest = (previous: CashEntry[], current: CashEntry[], today: string) =>
  recurringSuggestions({ previous, current, month: "2026-11", today: day(today) });

describe("recurringSuggestions", () => {
  it("o dia 31 vira 30 em novembro", () => {
    const [suggestion] = suggest([entry({ date: day("2026-10-31") })], [], "2026-11-30");
    expect(suggestion?.date.toISOString()).toBe("2026-11-30T00:00:00.000Z");
  });

  it("o dia que ainda não chegou espera", () => {
    const salary = entry({
      direction: "IN",
      category: "salario-pj",
      amount: 10_000,
      date: day("2026-10-10"),
    });
    expect(suggest([salary], [], "2026-11-05")).toEqual([]);
    expect(suggest([salary], [], "2026-11-10")).toHaveLength(1);
  });

  it("já lançado não repete, mesmo com outro valor", () => {
    const previous = entry({
      direction: "IN",
      category: "salario-pj",
      amount: 10_000,
      description: "Cliente X",
    });
    const current = entry({
      direction: "IN",
      category: "salario-pj",
      amount: 11_000,
      description: "cliente x ",
      date: day("2026-11-05"),
      recurring: false,
    });
    expect(suggest([previous], [current], "2026-11-27")).toEqual([]);
  });

  it("descrições vazias contam como iguais", () => {
    const current = entry({ description: "", date: day("2026-11-05") });
    expect(suggest([entry({ description: null })], [current], "2026-11-27")).toEqual([]);
  });

  it("o que não repete todo mês não vira sugestão", () => {
    expect(suggest([entry({ recurring: false })], [], "2026-11-27")).toEqual([]);
  });

  it("só o mês anterior vira sugestão", () => {
    expect(suggest([entry({ date: day("2026-09-05") })], [], "2026-11-27")).toEqual([]);
  });

  it("categoria escondida ou arquivada não vira sugestão", () => {
    const categories = buildCategories([], ["pets"]);
    const previous = [
      entry({ category: "pets", amount: 200 }),
      entry({ category: "moradia", amount: 3_000 }),
    ];
    const suggestions = recurringSuggestions({
      previous,
      current: [],
      month: "2026-11",
      today: day("2026-11-27"),
      categories,
    });
    expect(suggestions.map((item) => item.category)).toEqual(["moradia"]);
  });

  it("copia categoria, sentido, valor e descrição", () => {
    const salary = entry({
      direction: "IN",
      category: "salario-pj",
      amount: 10_000,
      description: "Cliente X",
      date: day("2026-10-05"),
    });
    expect(suggest([salary], [], "2026-11-27")).toEqual([
      {
        category: "salario-pj",
        direction: "IN",
        amount: 10_000,
        description: "Cliente X",
        date: day("2026-11-05"),
      },
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { breakdownGroups } from "./breakdown";
import { buildCategories } from "./categories";

const CATS = buildCategories([], []);

describe("breakdownGroups", () => {
  it("entradas por grupo, na ordem da tela, com subtotal e a parte de cada linha", () => {
    const groups = breakdownGroups(
      [
        { key: "salario-pj", amount: 9_000 },
        { key: "moradia", amount: 3_000 },
        { key: "proventos-b3", amount: 1_000 },
      ],
      CATS,
      "IN",
    );
    expect(groups.map((group) => [group.group, group.label, group.total])).toEqual([
      ["trabalho", "Trabalho", 9_000],
      ["passiva", "Renda passiva", 1_000],
    ]);
    expect(groups[0]?.rows.map((row) => [row.category.key, row.amount, row.share])).toEqual([
      ["salario-pj", 9_000, 0.9],
    ]);
    expect(groups[1]?.rows[0]?.category.name).toBe("Proventos B3");
  });

  it("saídas: grupo sem valor não aparece", () => {
    const groups = breakdownGroups(
      [
        { key: "moradia", amount: 3_000 },
        { key: "lazer", amount: 1_000 },
        { key: "salario-pj", amount: 9_000 },
      ],
      CATS,
      "OUT",
    );
    expect(groups.map((group) => group.group)).toEqual(["essencial", "estilo"]);
    expect(groups[1]?.rows[0]?.share).toBe(0.25);
  });
});

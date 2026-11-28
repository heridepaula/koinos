import { describe, expect, it } from "vitest";
import { formatMonth } from "@/shared/lib/format";
import { buildCategories } from "./categories";
import type { CategoryDef } from "./types";
import { categoryProblem, entryProblem, startMonthProblem } from "./validate";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const TODAY = day("2026-11-27");

const own = (patch: Partial<CategoryDef>): CategoryDef => ({
  key: "c-0123456789abcdef01234567",
  name: "Pão",
  direction: "OUT",
  group: "essencial",
  icon: "cake",
  fixed: false,
  offsets: null,
  required: false,
  custom: true,
  hidden: false,
  archived: false,
  help: null,
  ...patch,
});

describe("entryProblem", () => {
  const categories = buildCategories([own({ archived: true })], ["pets"]);
  const check = (patch: Partial<Parameters<typeof entryProblem>[0]>) =>
    entryProblem({
      category: categories.get("mercado"),
      keepCategory: null,
      date: day("2026-11-20"),
      startMonth: "2026-11",
      today: TODAY,
      ...patch,
    });

  it("um lançamento comum passa", () => {
    expect(check({})).toBeNull();
  });

  it("data futura é recusada", () => {
    expect(check({ date: day("2026-11-28") })).toBe("A data não pode ser depois de hoje.");
  });

  it("antes do início é recusado, com o mês do início", () => {
    expect(check({ date: day("2026-10-31") })).toBe(
      `O controle começa em ${formatMonth("2026-11")}: mude o início na configuração.`,
    );
  });

  it("outro mês dentro do controle vale", () => {
    expect(check({ startMonth: "2026-09", date: day("2026-10-15") })).toBeNull();
  });

  it("categoria ausente, arquivada ou escondida só vale no lançamento que já a tinha", () => {
    expect(check({ category: undefined })).toBe("Categoria não encontrada.");
    const archived = categories.get("c-0123456789abcdef01234567");
    expect(check({ category: archived })).toBe("Categoria arquivada.");
    expect(check({ category: archived, keepCategory: archived?.key ?? null })).toBeNull();
    expect(check({ category: categories.get("pets") })).toBe(
      "Categoria escondida: mostre-a na configuração.",
    );
  });
});

describe("startMonthProblem", () => {
  it("não pode ser depois do mês atual nem do primeiro lançamento", () => {
    expect(startMonthProblem("2026-12", null, "2026-11")).toBe(
      "O início não pode ser depois do mês atual.",
    );
    expect(startMonthProblem("2026-10", "2026-09", "2026-11")).toBe(
      `Há lançamentos desde ${formatMonth("2026-09")}: o início precisa ser até esse mês.`,
    );
    expect(startMonthProblem("2026-09", "2026-10", "2026-11")).toBeNull();
  });
});

describe("categoryProblem", () => {
  const check = (patch: Partial<Parameters<typeof categoryProblem>[0]>) =>
    categoryProblem({
      id: null,
      name: "Barbearia",
      direction: "OUT",
      categories: buildCategories([own({})], []),
      customCount: 1,
      entriesOfCategory: 0,
      ...patch,
    });

  it("nome igual a outra categoria, sem caixa e sem acento", () => {
    expect(check({ name: "Mercado " })).toBe("Já existe uma categoria com esse nome.");
    expect(check({ name: "pao" })).toBe("Já existe uma categoria com esse nome.");
    expect(check({ id: "c-0123456789abcdef01234567", name: "Pão" })).toBeNull();
  });

  it("limite de categorias próprias", () => {
    expect(check({ customCount: 60 })).toBe("Limite de 60 categorias próprias.");
    expect(check({ customCount: 60, id: "c-0123456789abcdef01234567", name: "Pão" })).toBeNull();
  });

  it("com lançamentos, o sentido não muda", () => {
    expect(
      check({
        id: "c-0123456789abcdef01234567",
        name: "Pão",
        direction: "IN",
        entriesOfCategory: 3,
      }),
    ).toBe("Essa categoria tem lançamentos: o sentido não pode mudar.");
  });
});

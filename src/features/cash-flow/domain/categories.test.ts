import { describe, expect, it } from "vitest";
import {
  B3_CATEGORY,
  buildCategories,
  DEFAULT_CATEGORIES,
  GROUPS_BY_DIRECTION,
  normalizeName,
  pickableCategories,
} from "./categories";
import { REQUIRED_CATEGORIES } from "./constants";
import { CATEGORY_ICON_KEYS } from "./icon-keys";
import type { CategoryDef } from "./types";

const custom = (patch: Partial<CategoryDef>): CategoryDef => ({
  key: "c-0123456789abcdef01234567",
  name: "Barbearia",
  direction: "OUT",
  group: "estilo",
  icon: "dumbbell",
  fixed: false,
  offsets: null,
  required: false,
  custom: true,
  hidden: false,
  archived: false,
  help: null,
  ...patch,
});

const keys = (categories: readonly CategoryDef[]) => categories.map((category) => category.key);

describe("o catálogo padrão", () => {
  it("11 entradas e 24 saídas, com chaves únicas", () => {
    expect(DEFAULT_CATEGORIES.filter((c) => c.direction === "IN")).toHaveLength(11);
    expect(DEFAULT_CATEGORIES.filter((c) => c.direction === "OUT")).toHaveLength(24);
    expect(new Set(keys(DEFAULT_CATEGORIES)).size).toBe(DEFAULT_CATEGORIES.length);
  });

  it("as obrigatórias existem, e só elas são obrigatórias", () => {
    const required = DEFAULT_CATEGORIES.filter((c) => c.required).map((c) => c.key);
    expect(required.toSorted()).toEqual([...REQUIRED_CATEGORIES].toSorted());
  });

  it("todo ícone é da lista curada", () => {
    for (const category of [...DEFAULT_CATEGORIES, B3_CATEGORY]) {
      expect(CATEGORY_ICON_KEYS).toContain(category.icon);
    }
  });

  it("o grupo combina com o sentido", () => {
    for (const category of DEFAULT_CATEGORIES) {
      expect(GROUPS_BY_DIRECTION[category.direction]).toContain(category.group);
    }
  });

  it("as contas fixas", () => {
    expect(DEFAULT_CATEGORIES.filter((c) => c.fixed).map((c) => c.key)).toEqual([
      "moradia",
      "contas-casa",
      "internet-celular",
      "plano-saude",
      "educacao",
      "impostos-seguros",
      "assinaturas",
    ]);
  });

  it("o reembolso do convênio abate Farmácia e consultas, e só ele abate algo", () => {
    const offsetting = DEFAULT_CATEGORIES.filter((c) => c.offsets !== null);
    expect(offsetting.map((c) => [c.key, c.offsets])).toEqual([["reembolso-convenio", "saude"]]);
    const saude = DEFAULT_CATEGORIES.find((c) => c.key === "saude");
    expect(saude).toMatchObject({ direction: "OUT", group: "essencial" });
  });

  it("os proventos da B3 são renda passiva, com o ícone do menu", () => {
    expect(B3_CATEGORY).toMatchObject({
      key: "proventos-b3",
      name: "Proventos B3",
      direction: "IN",
      group: "passiva",
      icon: "hand-coins",
    });
  });
});

describe("buildCategories", () => {
  it("esconde as padrão pedidas, nunca as obrigatórias", () => {
    const categories = buildCategories([], ["pets", "reinvestimento"]);
    expect(categories.get("pets")?.hidden).toBe(true);
    expect(categories.get("reinvestimento")?.hidden).toBe(false);
  });

  it("junta as próprias às padrão", () => {
    const own = custom({});
    expect(buildCategories([own], []).get(own.key)).toEqual(own);
  });
});

describe("pickableCategories", () => {
  it("começa pelo essencial e segue a ordem dos grupos", () => {
    const list = pickableCategories(buildCategories([], []), "OUT");
    expect(list[0]?.key).toBe("moradia");
    expect(keys(list).indexOf("outros-gastos")).toBeLessThan(keys(list).indexOf("reinvestimento"));
  });

  it("sem as escondidas, a não ser a do lançamento que se edita", () => {
    const categories = buildCategories([], ["pets"]);
    expect(keys(pickableCategories(categories, "OUT"))).not.toContain("pets");
    expect(keys(pickableCategories(categories, "OUT", "pets"))).toContain("pets");
  });

  it("sem as próprias arquivadas, e as próprias depois das padrão do grupo", () => {
    const own = custom({});
    const archived = custom({ key: "c-ffffffffffffffffffffffff", name: "Antiga", archived: true });
    const list = keys(pickableCategories(buildCategories([own, archived], []), "OUT"));
    expect(list).not.toContain(archived.key);
    expect(list.indexOf(own.key)).toBeGreaterThan(list.indexOf("outros-gastos"));
    expect(list.indexOf(own.key)).toBeLessThan(list.indexOf("reinvestimento"));
  });

  it("só as do sentido pedido", () => {
    const list = pickableCategories(buildCategories([], []), "IN");
    expect(list.every((category) => category.direction === "IN")).toBe(true);
    expect(list[0]?.key).toBe("salario-pj");
  });
});

describe("normalizeName", () => {
  it("sem acento, sem caixa e com os espaços colapsados", () => {
    expect(normalizeName("  Pão  de Queijo ")).toBe("pao de queijo");
  });
});

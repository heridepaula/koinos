import { describe, expect, it } from "vitest";
import { buildCategories } from "./categories";
import { cardCategoryOf, isCardCategory, type CardRule } from "./card-categories";
import type { CategoryDef } from "./types";

const CATS = buildCategories([], []);

/** Os categoryId da árvore da Pluggy (GET /categories, 2026-11-28). */
const PLUGGY_IDS = [
  "01000000",
  "01010000",
  "01020000",
  "01030000",
  "01040000",
  "01050000",
  "02000000",
  "02010000",
  "02020000",
  "02030000",
  "02030001",
  "02030002",
  "02030003",
  "02040000",
  "03000000",
  "03010000",
  "03020000",
  "03030000",
  "03040000",
  "03050000",
  "03060000",
  "03070000",
  "04000000",
  "04010000",
  "04020000",
  "04030000",
  "05000000",
  "05010000",
  "05020000",
  "05030000",
  "05040000",
  "05050000",
  "05060000",
  "05070000",
  "05080000",
  "05090000",
  "05090001",
  "05090002",
  "05090003",
  "05090004",
  "05090005",
  "05100000",
  "06000000",
  "06010000",
  "06020000",
  "07000000",
  "07010000",
  "07010001",
  "07010002",
  "07010003",
  "07020000",
  "07020001",
  "07020002",
  "07020003",
  "07020004",
  "07030000",
  "07030001",
  "07030002",
  "07030003",
  "07040000",
  "07040001",
  "07040002",
  "07040003",
  "08000000",
  "08010000",
  "08020000",
  "08030000",
  "08040000",
  "08050000",
  "08060000",
  "08070000",
  "08080000",
  "08090000",
  "09000000",
  "09010000",
  "09020000",
  "09030000",
  "10000000",
  "11000000",
  "11010000",
  "11020000",
  "12000000",
  "12010000",
  "12020000",
  "12030000",
  "12040000",
  "13000000",
  "14000000",
  "14010000",
  "14020000",
  "15000000",
  "15010000",
  "15020000",
  "15030000",
  "16000000",
  "16010000",
  "16020000",
  "16030000",
  "17000000",
  "17010000",
  "17020000",
  "17020001",
  "17020002",
  "17020003",
  "17030000",
  "17040000",
  "18000000",
  "18010000",
  "18020000",
  "18030000",
  "18040000",
  "19000000",
  "19010000",
  "19020000",
  "19030000",
  "19040000",
  "19050000",
  "19050001",
  "19050002",
  "19050003",
  "19050004",
  "19050005",
  "19050006",
  "20000000",
  "200100000",
  "200200000",
  "200300000",
  "200400000",
  "21000000",
  "99999999",
];

const tx = (categoryId: string | null, patch: { id?: string; merchantKey?: string } = {}) => ({
  id: patch.id ?? "t1",
  merchantKey: patch.merchantKey ?? "AMAZON BR",
  categoryId,
});

describe("o mapa da Pluggy", () => {
  it("todo categoryId da árvore cai numa saída de consumo do catálogo", () => {
    expect(PLUGGY_IDS).toHaveLength(130);
    for (const id of PLUGGY_IDS) {
      expect(isCardCategory(CATS.get(cardCategoryOf(tx(id), [], CATS))), id).toBe(true);
    }
  });

  it("os casos do dono", () => {
    const of = (id: string | null) => cardCategoryOf(tx(id), [], CATS);
    expect(of("10000000")).toBe("mercado");
    expect(of("07020004")).toBe("educacao");
    expect(of("200300000")).toBe("plano-saude");
    expect(of("19050004")).toBe("impostos-seguros");
    expect(of("19050002")).toBe("transporte");
    expect(of("07010003")).toBe("assinaturas");
    expect(of("08060000")).toBe("compras");
    expect(of("15030000")).toBe("outros-gastos");
    expect(of("77000000")).toBe("outros-gastos");
    expect(of(null)).toBe("outros-gastos");
  });
});

describe("as regras do dono", () => {
  const rules: CardRule[] = [
    { scope: "MERCHANT", key: "AMAZON BR", category: "presentes-doacoes" },
    { scope: "TX", key: "t1", category: "filhos" },
  ];

  it("a da compra vence a do estabelecimento, que vence o mapa", () => {
    expect(cardCategoryOf(tx("08060000"), rules, CATS)).toBe("filhos");
    expect(cardCategoryOf(tx("08060000", { id: "t2" }), rules, CATS)).toBe("presentes-doacoes");
    expect(cardCategoryOf(tx("08060000", { id: "t2", merchantKey: "SHEIN" }), rules, CATS)).toBe(
      "compras",
    );
  });

  it("regra para investimento, Cartão sem detalhar, arquivada ou inexistente é ignorada", () => {
    const archived: CategoryDef = {
      ...CATS.get("compras")!,
      key: "c-aaaaaaaaaaaaaaaaaaaaaaaa",
      custom: true,
      archived: true,
    };
    const cats = new Map([...CATS, [archived.key, archived]]);
    for (const category of ["reinvestimento", "cartao", archived.key, "nao-existe"]) {
      expect(cardCategoryOf(tx("10000000"), [{ scope: "TX", key: "t1", category }], cats)).toBe(
        "mercado",
      );
    }
  });
});

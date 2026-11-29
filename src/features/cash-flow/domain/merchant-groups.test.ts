import { describe, expect, it } from "vitest";
import {
  groupBook,
  groupSuggestions,
  merchantBase,
  merchantGroup,
  renameName,
  sameMerchant,
  titleOf,
  type MerchantGroupRule,
} from "./merchant-groups";

// As descrições reais das faturas do dono (Inter, 2025-12 a 2026-11).
describe("merchantBase", () => {
  it.each([
    ["DL           UBERRIDES SAO PAULO     BRA", "UBERRIDES"],
    ["DL UBERRIDES           SAO PAULO     BRA", "UBERRIDES"],
    ["MP  LUCIDIO            SO PAULO      BRA", "LUCIDIO"],
    ["SHEIN   AVITH LTDA     NOVA SERRANA  BRA", "SHEIN"],
    ["99FOOD  NEUSA APARECID SAO PAULO     BRA", "99FOOD"],
    ["EBN     TIKTOK SHOP    SAO PAULO     BRA", "TIKTOK SHOP"],
    ["EC      MP MELIMAIS    OSASCO        BRA", "MELIMAIS"],
    ["ASSAI ATACADISTA LJ144 SAO PAULO     BRA", "ASSAI ATACADISTA"],
    ["DROGASIL2807           SAO PAULO     BRA", "DROGASIL"],
    ["LOJAS RENNER FL 66     SAO PAULO     BRA", "LOJAS RENNER"],
    ["57.772.429 BRENDA MAR  SAO PAULO     BRA", "BRENDA MAR"],
    ["SWIFT PARQUE DO CARMO  SAO PAULO     BRA", "SWIFT PARQUE DO CARMO"],
    ["RECARGA CELULAR A VISTA", "RECARGA CELULAR A VISTA"],
  ])("%s → %s", (description, base) => {
    expect(merchantBase(description)).toBe(base);
  });
});

describe("merchantGroup", () => {
  it("as três formas do Uber de novembro viram um grupo só", () => {
    const labels = [
      "DL           UBERRIDES SAO PAULO     BRA",
      "DL UBERRIDES           SAO PAULO     BRA",
      "UBER  ONE MEMBERSHIP U SAO PAULO     BRA",
    ].map((description) => merchantGroup(description).label);
    expect(new Set(labels)).toEqual(new Set(["Uber"]));
  });

  it("as marcas com vários nomes: Mercado Livre, Lotérica e o Posto Metropolitano", () => {
    const label = (description: string) => merchantGroup(description).label;
    expect(label("MERCADO MERCADOLIVRE   OSASCO        BRA")).toBe("Mercado Livre");
    expect(label("MERCADOLIVRE 2PRODUTO  ALMIRANTE TA  BRA")).toBe("Mercado Livre");
    expect(label("CAIXA LOTERIAS S.A     BRASILIA      BRA")).toBe("Lotérica");
    expect(label("MP  LOTERIASONLINEMWQ  OSASCO        BRA")).toBe("Lotérica");
    expect(label("AUTO POSTO METROPOLIT  SAO PAULO     BRA")).toBe("Posto Metropolitano");
    expect(label("A POSTO METROPOLITANO  SAO PAULO     BRA")).toBe("Posto Metropolitano");
  });

  it("o Mercado Pago não junta vendedores diferentes", () => {
    const a = merchantGroup("MP  LUCIDIO            SO PAULO      BRA");
    const b = merchantGroup("MP  NIL                OSASCO        BRA");
    expect(a.key).not.toBe(b.key);
    expect(a.label).toBe("Lucidio");
  });

  it("a decisão do dono vence a marca, e a renomeação vale para o grupo inteiro", () => {
    const rules: MerchantGroupRule[] = [
      { name: "FRUTAS ABDALLAH", label: "Abdallah Frutas", status: "ACCEPTED", source: "OWNER" },
      { name: renameName("Uber"), label: "Uber e Uber One", status: "ACCEPTED", source: "OWNER" },
      { name: "LINCON", label: "Lincon Frutas", status: "PENDING", source: "GEMINI" },
    ];
    const book = groupBook(rules);
    expect(merchantGroup("FRUTAS ABDALLAH        SAO PAULO     BRA", book).label).toBe(
      "Abdallah Frutas",
    );
    expect(merchantGroup("DL UBERRIDES           SAO PAULO     BRA", book).label).toBe(
      "Uber e Uber One",
    );
    // Sugestão à espera não agrupa nada.
    expect(merchantGroup("MP  LINCON             OSASCO        BRA", book).label).toBe("Lincon");
  });

  it("o nome sem marca fica em caixa de título", () => {
    expect(titleOf("JADI PERFUMARIA E COSM")).toBe("Jadi Perfumaria e Cosm");
  });
});

describe("sameMerchant", () => {
  it.each([
    ["JELIBEAUTYSTU", "JELIBEAUTYSTUDIO"],
    ["RONIVALDO PEREIRA", "RONIVALDOPEREIRA"],
    ["ABDALLAH FRUTAS", "FRUTAS ABDALLAH"],
    ["LINCON", "LINCON FRUTAS"],
    ["RD SAUDE", "RD SAUDE ONLINE"],
    ["LUCIDIO", "LUCIDIO DANTAS OLIVEIR"],
  ])("junta %s e %s", (a, b) => {
    expect(sameMerchant(a, b)).toBe(true);
  });

  // Os falsos que uma comparação mais solta trazia nos dados do dono.
  it.each([
    ["COMERCIODEGAS", "COMERCIO DE PASTEIS MA"],
    ["MARIACRISTINADO", "ANA MARIA"],
    ["RI HAPPY", "HAPPY KIDS"],
    ["SHOP ARICANDUVA", "WRV ARICANDUVA"],
    ["CONSULTA", "TRMF CONSULT SUNOMEMBR"],
    ["NIL", "NIL MODAS"],
  ])("não junta %s e %s", (a, b) => {
    expect(sameMerchant(a, b)).toBe(false);
  });
});

describe("groupSuggestions", () => {
  const counts = new Map([
    ["ABDALLAH FRUTAS", 5],
    ["FRUTAS ABDALLAH", 1],
    ["LINCON FRUTAS", 6],
    ["LINCON", 2],
    ["TRINCADAO", 3],
  ]);

  it("a loja com menos compras entra no grupo da que tem mais", () => {
    const out = groupSuggestions({ counts, rules: [], book: groupBook([]) });
    expect(out).toEqual([
      {
        name: "FRUTAS ABDALLAH",
        current: "Frutas Abdallah",
        label: "Abdallah Frutas",
        source: "SIMILAR",
      },
      { name: "LINCON", current: "Lincon", label: "Lincon Frutas", source: "SIMILAR" },
    ]);
  });

  it("some o que o dono recusou ou já decidiu, e entra a do Gemini à espera", () => {
    const rules: MerchantGroupRule[] = [
      { name: "FRUTAS ABDALLAH", label: "Abdallah Frutas", status: "DECLINED", source: "SIMILAR" },
      { name: "LINCON", label: "Lincon", status: "ACCEPTED", source: "OWNER" },
      { name: "TRINCADAO", label: "Trincadão Atacado", status: "PENDING", source: "GEMINI" },
    ];
    const out = groupSuggestions({ counts, rules, book: groupBook(rules) });
    expect(out).toEqual([
      { name: "TRINCADAO", current: "Trincadao", label: "Trincadão Atacado", source: "GEMINI" },
    ]);
  });
});

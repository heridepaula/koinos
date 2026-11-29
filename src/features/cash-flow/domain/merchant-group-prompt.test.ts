import { describe, expect, it } from "vitest";
import {
  buildGroupingPrompt,
  groupingCandidates,
  GROUPING_BATCH,
  groupMemberships,
  parseGrouping,
} from "./merchant-group-prompt";
import { groupBook, type MerchantGroupRule } from "./merchant-groups";

const rules: MerchantGroupRule[] = [
  { name: "FRUTAS ABDALLAH", label: "Abdallah Frutas", status: "ACCEPTED", source: "OWNER" },
  { name: "RI HAPPY", label: "Happy Kids", status: "DECLINED", source: "SIMILAR" },
  { name: "VISTO ANTES", label: "", status: "ALONE", source: "GEMINI" },
];
const book = groupBook(rules);

describe("groupingCandidates", () => {
  it("fora: marca, decidido, já perguntado e nome com documento; os mais frequentes primeiro", () => {
    const counts = new Map([
      ["SHEIN", 9],
      ["FRUTAS ABDALLAH", 4],
      ["VISTO ANTES", 3],
      ["BRENDA MAR 772429", 2],
      ["TRINCADAO", 3],
      ["PADARIA ROMARIA", 5],
    ]);
    expect(groupingCandidates({ counts, rules })).toEqual(["PADARIA ROMARIA", "TRINCADAO"]);
  });

  it("no máximo um lote por chamada", () => {
    const counts = new Map(Array.from({ length: 90 }, (_, i) => [`LOJA ${"X".repeat(i + 1)}`, 1]));
    expect(groupingCandidates({ counts, rules: [] })).toHaveLength(GROUPING_BATCH);
  });
});

describe("groupMemberships", () => {
  it("só os grupos que o Koinos formou, fora o que o dono decidiu e o já conferido", () => {
    const counts = new Map([
      ["UBERRIDES", 16],
      ["LOTERIASONLINEMWQ", 2],
      ["SHEIN", 9],
      ["FRUTAS ABDALLAH", 1],
      ["TRINCADAO", 3],
    ]);
    const checkedRules: MerchantGroupRule[] = [
      ...rules,
      { name: "LOTERIASONLINEMWQ", label: "Lotérica", status: "CHECKED", source: "GEMINI" },
    ];
    // SHEIN → Shein e TRINCADAO → Trincadao são o próprio nome; Abdallah é decisão do dono.
    expect(
      groupMemberships({ counts, rules: checkedRules, book: groupBook(checkedRules) }),
    ).toEqual([{ name: "UBERRIDES", label: "Uber" }]);
  });
});

describe("buildGroupingPrompt", () => {
  const prompt = buildGroupingPrompt({
    names: ["TRINCADAO", "PADARIA ROMARIA"],
    groups: ["Uber", "Abdallah Frutas"],
    rules,
    book,
  });

  it("leva os nomes, os grupos e as decisões do dono dentro de <dados>", () => {
    const data = prompt.slice(prompt.indexOf("<dados>"));
    expect(data).toContain("- TRINCADAO");
    expect(data).toContain("- Abdallah Frutas");
    expect(data).toContain('"FRUTAS ABDALLAH" pertence ao grupo "Abdallah Frutas"');
    expect(data).toContain('"RI HAPPY" NÃO pertence ao grupo "Happy Kids"');
  });

  it("não leva valor, data, cidade nem o que o Gemini deixou sozinho", () => {
    expect(prompt).not.toMatch(/R\$|\d{2}\/\d{2}|SAO PAULO|VISTO ANTES/);
  });
});

describe("parseGrouping", () => {
  const asked = ["TRINCADAO", "PADARIA ROMARIA", "LINCON"];

  it("só os nomes perguntados, cada um uma vez", () => {
    const text = JSON.stringify({
      grupos: [
        { nome: "LINCON", grupo: "Lincon Frutas" },
        { nome: "LINCON", grupo: "Outro" },
        { nome: "INVENTADO", grupo: "Qualquer" },
        { nome: "TRINCADAO", grupo: null },
      ],
    });
    expect(parseGrouping(text, asked, book)?.answers).toEqual([
      { name: "LINCON", label: "Lincon Frutas" },
      { name: "TRINCADAO", label: null },
    ]);
  });

  it("grupo vazio, longo, só número ou igual ao próprio nome vira sozinho", () => {
    const text = JSON.stringify({
      grupos: [
        { nome: "TRINCADAO", grupo: "Trincadao" },
        { nome: "PADARIA ROMARIA", grupo: "x".repeat(41) },
        { nome: "LINCON", grupo: "123" },
      ],
    });
    expect(parseGrouping(text, asked, book)?.answers.map((row) => row.label)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("divergências: só o que foi mandado conferir, no grupo em que estava, uma vez", () => {
    const checks = [
      { name: "UBERRIDES", label: "Uber" },
      { name: "LOTERIASONLINEMWQ", label: "Lotérica" },
    ];
    const text = JSON.stringify({
      grupos: [],
      divergencias: [
        { nome: "LOTERIASONLINEMWQ", grupo: "Lotérica", motivo: "  É uma loja   online. " },
        { nome: "LOTERIASONLINEMWQ", grupo: "Lotérica", motivo: "de novo" },
        { nome: "UBERRIDES", grupo: "Outro grupo", motivo: "grupo errado" },
        { nome: "NUNCA MANDADO", grupo: "Uber", motivo: "inventado" },
      ],
    });
    expect(parseGrouping(text, [], book, checks)?.divergences).toEqual([
      { name: "LOTERIASONLINEMWQ", label: "Lotérica", reason: "É uma loja online." },
    ]);
  });

  it("JSON quebrado ou sem a lista é nulo", () => {
    expect(parseGrouping("{", asked, book)).toBeNull();
    expect(parseGrouping("{}", asked, book)).toBeNull();
  });
});

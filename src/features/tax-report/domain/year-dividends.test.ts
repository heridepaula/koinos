import { describe, expect, it } from "vitest";
import type { DividendEntry } from "@/features/transactions";
import { isValidCnpj } from "./cnpj";
import {
  B3_CNPJ,
  grossUpJcp,
  groupYearDividends,
  jcpWithholdingRate,
  reimbursedKind,
} from "./year-dividends";

const pay = (
  iso: string,
  p: Partial<DividendEntry> & Pick<DividendEntry, "ticker" | "kind" | "amount">,
): DividendEntry => ({
  paidAt: new Date(`${iso}T00:00:00Z`),
  quantity: null,
  perShare: null,
  ...p,
});

describe("jcpWithholdingRate", () => {
  it("15% até 2025 e 17,5% de 2026 em diante, pela data de pagamento", () => {
    expect(jcpWithholdingRate(new Date("2025-12-31T00:00:00Z"))).toBe(0.15);
    expect(jcpWithholdingRate(new Date("2026-01-01T00:00:00Z"))).toBe(0.175);
    expect(jcpWithholdingRate(new Date("2023-06-10T00:00:00Z"))).toBe(0.15);
    expect(jcpWithholdingRate(new Date("2026-08-20T00:00:00Z"))).toBe(0.175);
  });
});

describe("grossUpJcp com a taxa de cada ano", () => {
  it("2025 (15%): líquido 85 vira bruto 100 e retido 15", () => {
    expect(grossUpJcp(85, null, null, 0.15)).toEqual({ gross: 100, withheld: 15, offRange: false });
  });
  it("2026 (17,5%): líquido 82,5 vira bruto 100 e retido 17,5", () => {
    expect(grossUpJcp(82.5, null, null, 0.175)).toEqual({
      gross: 100,
      withheld: 17.5,
      offRange: false,
    });
  });
  it("JCP real de 2026 (PETR4, 100 ações, bruto por cota 0,35, líquido 28,91) só passa com 17,5%", () => {
    expect(grossUpJcp(28.91, 0.35, 100, 0.175).offRange).toBe(false);
    expect(grossUpJcp(28.91, 0.35, 100, 0.15).offRange).toBe(true);
  });
});

describe("grossUpJcp", () => {
  it("sem bruto por cota, recompõe o bruto e o retido a partir do líquido de 85%", () => {
    expect(grossUpJcp(85)).toEqual({ gross: 100, withheld: 15, offRange: false });
    expect(grossUpJcp(0.85)).toEqual({ gross: 1, withheld: 0.15, offRange: false });
  });
  it("com bruto por cota e quantidade, o bruto continua líquido ÷ 0,85 e a faixa só confere", () => {
    // 100 ações × R$ 1,00 bruto = 100,00; líquido 85,00
    expect(grossUpJcp(85, 1, 100)).toEqual({ gross: 100, withheld: 15, offRange: false });
  });
  it("marca o líquido que não bate com 85% do bruto do extrato", () => {
    expect(grossUpJcp(80, 1, 100)).toEqual({ gross: 94.12, withheld: 14.12, offRange: true });
  });
  it("tolera o bruto por cota arredondado pela B3 (até 1% do líquido)", () => {
    // 3 ações, bruto por cota 0,3333 (arredondado): 3 × 0,3333 × 0,85 = 0,85; líquido 0,85
    expect(grossUpJcp(0.85, 0.3333, 3).offRange).toBe(false);
  });
});

describe("groupYearDividends", () => {
  const classes: Record<string, "FII" | "ACAO"> = { PETR4: "ACAO", HGLG11: "FII" };
  const cnpj = () => "33.000.167/0001-01";
  const run = (dividends: DividendEntry[]) =>
    groupYearDividends({
      year: 2025,
      dividends,
      cnpjOf: cnpj,
      classOf: (t) => classes[t] ?? null,
    });
  const sumNet = (r: ReturnType<typeof run>) =>
    Math.round(
      ([...r.exempt, ...r.exclusive].reduce((a, i) => a + i.net, 0) +
        r.unclassified.reduce((a, u) => a + u.amount, 0)) *
        100,
    ) / 100;

  it("a ficha depende de tipo e classe: pares fora do mapa vão para unclassified", () => {
    const r = run([
      pay("2025-03-10", { ticker: "PETR4", kind: "RENDIMENTO", amount: 1 }),
      pay("2025-03-11", { ticker: "HGLG11", kind: "DIVIDENDO", amount: 2 }),
      pay("2025-03-12", { ticker: "HGLG11", kind: "JCP", amount: 4 }),
      pay("2025-03-13", { ticker: "DESC3", kind: "DIVIDENDO", amount: 8 }),
      pay("2025-03-14", { ticker: "PETR4", kind: "DIVIDENDO", amount: 16 }),
    ]);
    expect(r.exempt).toHaveLength(1);
    expect(r.exclusive).toHaveLength(0);
    expect(r.unclassified.map((u) => [u.ticker, u.reason]).sort()).toEqual([
      ["DESC3", "SEM_CLASSE"],
      ["HGLG11", "TIPO_FORA_DA_FICHA"],
      ["HGLG11", "TIPO_FORA_DA_FICHA"],
      ["PETR4", "TIPO_FORA_DA_FICHA"],
    ]);
  });

  it("reembolso de ação sem o tipo do pagamento fica de fora; aluguel vai à exclusiva", () => {
    const r = run([
      pay("2025-05-11", { ticker: "PETR4", kind: "REEMBOLSO", amount: 1 }),
      pay("2025-05-12", { ticker: "PETR4", kind: "ALUGUEL", amount: 2 }),
    ]);
    expect(r.unclassified.map((u) => u.reason)).toEqual(["REEMBOLSO"]);
    expect(r.exclusive).toHaveLength(1);
  });

  it("nenhum centavo some: fichas (líquido) + unclassified = proventos pagos no ano", () => {
    const list = [
      pay("2025-03-10", { ticker: "PETR4", kind: "RENDIMENTO", amount: 1.01 }),
      pay("2025-03-11", { ticker: "HGLG11", kind: "DIVIDENDO", amount: 2.02 }),
      pay("2025-03-13", { ticker: "DESC3", kind: "DIVIDENDO", amount: 8.08 }),
      pay("2025-03-14", { ticker: "PETR4", kind: "DIVIDENDO", amount: 16.16 }),
      pay("2025-04-14", { ticker: "PETR4", kind: "JCP", amount: 85 }),
      pay("2025-06-14", { ticker: "HGLG11", kind: "RENDIMENTO", amount: 3.3 }),
      pay("2024-06-14", { ticker: "HGLG11", kind: "RENDIMENTO", amount: 99 }),
    ];
    expect(sumNet(run(list))).toBe(115.57);
  });

  it("o bruto do JCP é sempre líquido ÷ 0,85, mesmo com bruto por cota arredondado", () => {
    const r = run([
      pay("2025-04-14", {
        ticker: "PETR4",
        kind: "JCP",
        amount: 0.85,
        quantity: 3,
        perShare: 0.33,
      }),
    ]);
    expect(r.exclusive[0]).toMatchObject({ net: 0.85, gross: 1, withheld: 0.15 });
  });

  const cnpjOf = (t: string) =>
    t.startsWith("PETR") ? "33.000.167/0001-01" : t === "SEMCNPJ3" ? null : "00.000.000/0001-91";
  const classOf = (t: string) => (t.endsWith("11") ? ("FII" as const) : ("ACAO" as const));

  it("agrupa por fonte e ficha e ignora outros anos", () => {
    const r = groupYearDividends({
      year: 2025,
      dividends: [
        pay("2025-03-10", { ticker: "PETR3", kind: "DIVIDENDO", amount: 10 }),
        pay("2025-04-10", { ticker: "PETR4", kind: "DIVIDENDO", amount: 5.5 }),
        pay("2024-12-31", { ticker: "PETR4", kind: "DIVIDENDO", amount: 99 }),
        pay("2025-06-10", { ticker: "HGLG11", kind: "RENDIMENTO", amount: 7.25 }),
        pay("2025-05-10", { ticker: "PETR4", kind: "JCP", amount: 85 }),
        pay("2025-05-11", { ticker: "PETR4", kind: "REEMBOLSO", amount: 1 }),
        pay("2025-05-12", { ticker: "PETR4", kind: "ALUGUEL", amount: 2 }),
      ],
      cnpjOf,
      classOf,
    });
    expect(r.exempt).toHaveLength(2);
    const petr = r.exempt.find((i) => i.cnpj === "33.000.167/0001-01")!;
    expect(petr.net).toBeCloseTo(15.5, 6);
    expect(petr.tickers.sort()).toEqual(["PETR3", "PETR4"]);
    expect(petr.receita.code).toBe("09");
    const fii = r.exempt.find((i) => i.tickers[0] === "HGLG11")!;
    expect(fii.receita).toMatchObject({ code: "26", needsCheck: true });
    expect(r.exclusive).toHaveLength(2);
    expect(r.exclusive.find((i) => i.receita.code === "10")).toMatchObject({
      net: 85,
      gross: 100,
      withheld: 15,
    });
    expect(r.unclassified.map((u) => u.kind)).toEqual(["REEMBOLSO"]);
  });

  it("sem CNPJ a chave é o ticker", () => {
    const r = groupYearDividends({
      year: 2025,
      dividends: [pay("2025-03-10", { ticker: "SEMCNPJ3", kind: "DIVIDENDO", amount: 3 })],
      cnpjOf,
      classOf,
    });
    expect(r.exempt[0]).toMatchObject({ sourceKey: "SEMCNPJ3", cnpj: null });
  });

  it("devolve os tickers de JCP fora da faixa", () => {
    const r = groupYearDividends({
      year: 2025,
      // 100 ações × R$ 1,00 bruto = 100,00, mas o líquido guardado é 80,00 (devia ser 85,00)
      dividends: [
        pay("2025-03-10", { ticker: "PETR4", kind: "JCP", amount: 80, quantity: 100, perShare: 1 }),
      ],
      cnpjOf,
      classOf,
    });
    expect(r.jcpOffRange).toEqual(["PETR4"]);
  });
});

describe("groupYearDividends: taxa do JCP por pagamento", () => {
  const base = {
    cnpjOf: () => "33.000.167/0001-01",
    classOf: () => "ACAO" as const,
  };
  it("2025 usa 15% e 2026 usa 17,5%", () => {
    const a = groupYearDividends({
      ...base,
      year: 2025,
      dividends: [pay("2025-12-30", { ticker: "PETR4", kind: "JCP", amount: 85 })],
    });
    expect(a.exclusive[0]).toMatchObject({ gross: 100, withheld: 15 });
    const b = groupYearDividends({
      ...base,
      year: 2026,
      dividends: [pay("2026-01-02", { ticker: "PETR4", kind: "JCP", amount: 82.5 })],
    });
    expect(b.exclusive[0]).toMatchObject({ gross: 100, withheld: 17.5 });
  });
  it("o JCP de 2026 com bruto por cota real não é marcado fora da faixa", () => {
    const r = groupYearDividends({
      ...base,
      year: 2026,
      dividends: [
        pay("2026-08-20", {
          ticker: "PETR4",
          kind: "JCP",
          amount: 28.91,
          quantity: 100,
          perShare: 0.35,
        }),
      ],
    });
    expect(r.jcpOffRange).toEqual([]);
  });
});

describe("reimbursedKind", () => {
  const at = (iso: string) => new Date(`${iso}T00:00:00Z`);
  it("o tipo que a empresa pagou no dia, até 3 dias de distância", () => {
    const kinds = [{ payDate: at("2026-11-23"), kind: "JCP" }];
    expect(reimbursedKind(kinds, at("2026-11-23"))).toBe("JCP");
    expect(reimbursedKind(kinds, at("2026-11-26"))).toBe("JCP");
    expect(reimbursedKind(kinds, at("2026-11-27"))).toBeNull();
  });
  it("dividendo e JCP no mesmo dia, ou nenhum, não dizem qual é", () => {
    const both = [
      { payDate: at("2026-12-21"), kind: "DIVIDENDO" },
      { payDate: at("2026-12-21"), kind: "JCP" },
    ];
    expect(reimbursedKind(both, at("2026-12-21"))).toBeNull();
    expect(reimbursedKind([], at("2026-12-21"))).toBeNull();
  });
  it("dois dividendos no mesmo dia são um tipo só; rendimento não conta", () => {
    const kinds = [
      { payDate: at("2023-05-19"), kind: "DIVIDENDO" },
      { payDate: at("2023-05-19"), kind: "DIVIDENDO" },
      { payDate: at("2023-05-19"), kind: "RENDIMENTO" },
    ];
    expect(reimbursedKind(kinds, at("2023-05-19"))).toBe("DIVIDENDO");
  });
});

describe("groupYearDividends: aluguel e reembolso (IN RFB 1.585, arts. 73 e 74)", () => {
  const at = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const classOf = (t: string) => (t.endsWith("11") ? ("FII" as const) : ("ACAO" as const));
  const cnpjOf = (t: string) => (t === "PETR4" ? "33.000.167/0001-01" : null);
  const payKinds: Record<string, { payDate: Date; kind: string }[]> = {
    PETR4: [
      { payDate: at("2026-05-19"), kind: "DIVIDENDO" },
      { payDate: at("2026-11-23"), kind: "JCP" },
      { payDate: at("2026-12-21"), kind: "DIVIDENDO" },
      { payDate: at("2026-12-21"), kind: "JCP" },
    ],
  };
  const run = (dividends: DividendEntry[]) =>
    groupYearDividends({
      year: 2026,
      dividends,
      cnpjOf,
      classOf,
      payKindsOf: (t) => payKinds[t] ?? [],
    });

  it("o CNPJ da B3 é válido", () => {
    expect(isValidCnpj(B3_CNPJ)).toBe(true);
  });

  it("aluguel de ações e de FII vai à exclusiva, código 06, com a B3 como fonte e só o líquido", () => {
    const r = run([
      pay("2026-11-23", { ticker: "BBSE3", kind: "ALUGUEL", amount: 0.23 }),
      pay("2026-11-19", { ticker: "PETR4", kind: "ALUGUEL", amount: 0.04 }),
      pay("2026-11-12", { ticker: "TRXF11", kind: "ALUGUEL", amount: 0.25 }),
    ]);
    expect(r.unclassified).toEqual([]);
    expect(r.exclusive).toHaveLength(1);
    expect(r.exclusive[0]).toMatchObject({
      sourceKey: B3_CNPJ,
      cnpj: B3_CNPJ,
      receita: { code: "06" },
      net: 0.52,
      gross: 0.52,
      withheld: 0,
      netOnly: true,
    });
    expect(r.exclusive[0].tickers.sort()).toEqual(["BBSE3", "PETR4", "TRXF11"]);
  });

  it("reembolso do PETR4 em 23/11/2026 (dia do JCP) entra como JCP, com o bruto de 17,5%", () => {
    const r = run([pay("2026-11-23", { ticker: "PETR4", kind: "REEMBOLSO", amount: 55.61 })]);
    expect(r.unclassified).toEqual([]);
    expect(r.exclusive[0]).toMatchObject({
      receita: { code: "10" },
      net: 55.61,
      gross: 67.41,
      withheld: 11.8,
      reimbursed: 55.61,
      netOnly: false,
    });
  });

  it("reembolso no dia de um dividendo vai aos isentos junto com o dividendo da empresa", () => {
    const r = run([
      pay("2026-05-19", { ticker: "PETR4", kind: "REEMBOLSO", amount: 10 }),
      pay("2026-05-19", { ticker: "PETR4", kind: "DIVIDENDO", amount: 5 }),
    ]);
    expect(r.exempt).toHaveLength(1);
    expect(r.exempt[0]).toMatchObject({ receita: { code: "09" }, net: 15, reimbursed: 10 });
  });

  it("reembolso de FII é do rendimento: isento, código 26", () => {
    const r = run([pay("2026-03-25", { ticker: "SNAG11", kind: "REEMBOLSO", amount: 3 })]);
    expect(r.exempt[0]).toMatchObject({ receita: { code: "26" }, net: 3, reimbursed: 3 });
  });

  it("dividendo e JCP no mesmo dia: o reembolso fica de fora, e nenhum centavo some", () => {
    const r = run([
      pay("2026-12-21", { ticker: "PETR4", kind: "REEMBOLSO", amount: 7 }),
      pay("2026-12-21", { ticker: "PETR4", kind: "ALUGUEL", amount: 1 }),
    ]);
    expect(r.unclassified.map((u) => [u.ticker, u.reason])).toEqual([["PETR4", "REEMBOLSO"]]);
    const total =
      [...r.exempt, ...r.exclusive].reduce((a, i) => a + i.net, 0) +
      r.unclassified.reduce((a, u) => a + u.amount, 0);
    expect(total).toBe(8);
  });
});

import { describe, expect, it } from "vitest";
import { COMPANY_ACTIVITY, companyActivity, parseBolsaiCompany } from "./company-profile";

describe("parseBolsaiCompany", () => {
  it("lê CNPJ, razão social, nome e descrição", () => {
    expect(
      parseBolsaiCompany({
        cnpj: "33.000.167/0001-01",
        corporate_name: "PETROLEO BRASILEIRO S.A. PETROBRAS",
        trade_name: "PETROBRAS",
        description: "Pesquisa e lavra de petróleo.",
        isin: "BRPETRACNPR6",
      }),
    ).toEqual({
      cnpj: "33.000.167/0001-01",
      legalName: "PETROLEO BRASILEIRO S.A. PETROBRAS",
      tradeName: "PETROBRAS",
      description: "Pesquisa e lavra de petróleo.",
    });
  });

  it("campo vazio ou de outro tipo vira null; resposta que não é objeto também", () => {
    expect(parseBolsaiCompany({ cnpj: " ", corporate_name: 12, description: null })).toEqual({
      cnpj: null,
      legalName: null,
      tradeName: null,
      description: null,
    });
    expect(parseBolsaiCompany(null)).toBeNull();
    expect(parseBolsaiCompany("x")).toBeNull();
  });
});

describe("companyActivity", () => {
  const names = ["PETROLEO BRASILEIRO S.A. PETROBRAS", "PETROBRAS", "PETR"];

  it("troca o nome da empresa (com o artigo, sem caixa nem acento) por 'a empresa'", () => {
    expect(
      companyActivity(
        "A Petrobras atua na pesquisa, lavra e refino de petróleo e gás natural. Fundada em 1953.",
        names,
      ),
    ).toBe("A empresa atua na pesquisa, lavra e refino de petróleo e gás natural");
  });

  it("pula a frase com número e usa a próxima", () => {
    expect(
      companyActivity(
        "Fundada em 1953 no Rio de Janeiro. A companhia explora e produz petróleo no Brasil.",
        names,
      ),
    ).toBe("A companhia explora e produz petróleo no Brasil");
  });

  it("razão social inteira com pontuação também sai", () => {
    expect(
      companyActivity(
        "Petróleo Brasileiro S.A. - Petrobras produz combustíveis para o país.",
        names,
      ),
    ).toBe("A empresa produz combustíveis para o país");
  });

  it("não mexe em palavras que só contêm parte do nome", () => {
    expect(companyActivity("Distribui petróleo e derivados por todo o território.", ["PETR"])).toBe(
      "Distribui petróleo e derivados por todo o território",
    );
  });

  it("corta no tamanho máximo, numa palavra inteira", () => {
    const long = `A empresa ${"atua em vários mercados regionais ".repeat(12)}do país.`;
    const out = companyActivity(long, [])!;
    expect(out.length).toBeLessThanOrEqual(COMPANY_ACTIVITY.maxLength);
    expect(out.endsWith("regionais") || out.endsWith("mercados") || out.endsWith("atua")).toBe(
      true,
    );
  });

  it("texto todo em maiúsculas vira frase normal", () => {
    expect(
      companyActivity("EMPRESA DE DESENVOLVIMENTO AGROPECUARIO", [
        "BRASILAGRO CIA BRAS DE PROP AGRICOLAS",
      ]),
    ).toBe("Empresa de desenvolvimento agropecuario");
  });

  it("null sem descrição, só com números ou com frase curta demais", () => {
    expect(companyActivity(null, names)).toBeNull();
    expect(companyActivity("Capital de 2.000.000 ações.", names)).toBeNull();
    expect(companyActivity("A Petrobras.", names)).toBeNull();
  });
});

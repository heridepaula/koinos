import { describe, expect, it } from "vitest";
import { productNameScore, rankConversionSources, type ConversionCandidate } from "./conversion";

const candidate = (
  ticker: string,
  fields: Partial<ConversionCandidate> = {},
): ConversionCandidate => ({
  ticker,
  quantity: 100,
  sameDay: false,
  strong: false,
  name: null,
  subType: "fii",
  ...fields,
});

// Nomes como vieram no extrato de Movimentação de 27/11/2026.
const SNME = "SUNO MULTIESTRATÉGIA FDO DE INV IMOB";
const SNCI = "SUNO RECEBÍVEIS IMOBILIÁRIOS FDO DE INV IMOB";
const SNFF = "SUNO FUNDO DE FUNDOS DE INVESTIMENTO IMOBILIÁRIO";
const SNAG = "SUNO AGRO - FIAGRO-IMOBILIARIO";
const RECR = "FDO INV IMOB - FII REC RECEBIVEIS IMOBILIARIOS";

describe("productNameScore", () => {
  it("conta só as palavras que não são de todo fundo, sem acento nem caixa", () => {
    expect(productNameScore(SNME, SNCI)).toBe(1); // SUNO
    expect(productNameScore(SNME, RECR)).toBe(0); // FDO, INV e IMOB não contam
    expect(productNameScore("Suno Recebíveis", SNCI)).toBe(2);
  });

  it("sem nome dá zero", () => {
    expect(productNameScore(null, SNCI)).toBe(0);
    expect(productNameScore(SNME, null)).toBe(0);
  });
});

describe("rankConversionSources", () => {
  it("com sinal forte vale a regra de antes: o forte de quantidade mais próxima", () => {
    const result = rankConversionSources({ quantity: 197, name: null, subType: "fii" }, [
      candidate("AAAA11", { quantity: 197, name: SNCI }),
      candidate("MALL11", { quantity: 197, strong: true }),
      candidate("OUTR11", { quantity: 300, strong: true }),
    ]);
    expect(result.candidates).toEqual(["MALL11", "OUTR11", "AAAA11"]);
    expect(result.suggestion).toBe("MALL11");
  });

  it("SNFF11 → SNME11: a Atualização do próprio FII no mesmo dia vem antes de tudo", () => {
    const result = rankConversionSources({ quantity: 16005.4, name: SNME, subType: "fii" }, [
      candidate("SNCI11", { quantity: 1000, name: SNCI }),
      candidate("MALL11", { quantity: 16000, strong: true }),
      candidate("SNFF11", { quantity: 2000, name: SNFF, sameDay: true }),
    ]);
    expect(result.candidates).toEqual(["SNFF11", "MALL11", "SNCI11"]);
    expect(result.suggestion).toBe("SNFF11");
  });

  it("dois com Atualização no mesmo dia: decide o nome; empatados, sem sugestão", () => {
    const named = rankConversionSources({ quantity: 500, name: SNME, subType: "fii" }, [
      candidate("RECR11", { name: RECR, sameDay: true }),
      candidate("SNFF11", { name: SNFF, sameDay: true }),
    ]);
    expect(named.suggestion).toBe("SNFF11");
    const tied = rankConversionSources({ quantity: 500, name: SNME, subType: "fii" }, [
      candidate("RECR11", { name: RECR, sameDay: true }),
      candidate("XPML11", { name: null, sameDay: true }),
    ]);
    expect(tied.suggestion).toBeNull();
  });

  it("um da faixa de baixo não tira a sugestão do único da faixa de cima", () => {
    const result = rankConversionSources({ quantity: 100, name: null, subType: "fii" }, [
      candidate("AAAA11", { sameDay: true }),
      candidate("BBBB11", { strong: true }),
    ]);
    expect(result.suggestion).toBe("AAAA11");
  });

  it("sem sinal nenhum: o gestor no nome e o mesmo subtipo decidem, a quantidade não", () => {
    const result = rankConversionSources({ quantity: 16005.4, name: SNME, subType: "fii" }, [
      candidate("RECR11", { quantity: 338, name: RECR }),
      candidate("SNAG11", { quantity: 10000, name: SNAG, subType: "fi-agro" }),
      candidate("SNCI11", { quantity: 1000, name: SNCI }),
    ]);
    expect(result.candidates).toEqual(["SNCI11", "SNAG11", "RECR11"]);
    expect(result.suggestion).toBe("SNCI11");
  });

  it("empate no nome e no subtipo: lista todos, sem sugestão", () => {
    const result = rankConversionSources({ quantity: 16005.4, name: SNME, subType: null }, [
      candidate("SNCI11", { quantity: 1000, name: SNCI }),
      candidate("SNAG11", { quantity: 10000, name: SNAG, subType: "fi-agro" }),
    ]);
    expect(result.candidates).toEqual(["SNAG11", "SNCI11"]); // a quantidade só ordena
    expect(result.suggestion).toBeNull();
  });

  it("sem nada do nome em comum não sugere, mesmo com um candidato só", () => {
    const result = rankConversionSources({ quantity: 100, name: SNME, subType: "fii" }, [
      candidate("RECR11", { name: RECR }),
    ]);
    expect(result.candidates).toEqual(["RECR11"]);
    expect(result.suggestion).toBeNull();
  });

  it("um candidato só, com o gestor em comum, é a sugestão", () => {
    const result = rankConversionSources({ quantity: 100, name: SNME, subType: "fii" }, [
      candidate("SNCI11", { name: SNCI }),
    ]);
    expect(result.suggestion).toBe("SNCI11");
  });

  it("sem candidatos", () => {
    expect(rankConversionSources({ quantity: 1, name: SNME, subType: "fii" }, [])).toEqual({
      candidates: [],
      suggestion: null,
    });
  });
});

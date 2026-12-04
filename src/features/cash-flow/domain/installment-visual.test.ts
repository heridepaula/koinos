import { describe, expect, it } from "vitest";
import {
  billBarShares,
  installmentCells,
  monthBarShares,
  parseInstallment,
} from "./installment-visual";

describe("parseInstallment", () => {
  it("lê 3/10", () => {
    expect(parseInstallment("3/10")).toEqual({ number: 3, total: 10 });
  });
  it("recusa texto que não é parcela", () => {
    expect(parseInstallment(null)).toBeNull();
    expect(parseInstallment("")).toBeNull();
    expect(parseInstallment("a/b")).toBeNull();
    expect(parseInstallment("0/10")).toBeNull();
    expect(parseInstallment("11/10")).toBeNull();
  });
});

describe("installmentCells", () => {
  it("conta pagas, a do mês e as que faltam", () => {
    expect(installmentCells("3/10")).toEqual({ paid: 2, current: 1, left: 7 });
  });
  it("a primeira parcela não tem nenhuma paga", () => {
    expect(installmentCells("1/4")).toEqual({ paid: 0, current: 1, left: 3 });
  });
  it("a última parcela não tem nenhuma faltando", () => {
    expect(installmentCells("8/8")).toEqual({ paid: 7, current: 1, left: 0 });
  });
  it("é nulo sem parcela", () => {
    expect(installmentCells(null)).toBeNull();
  });
});

describe("monthBarShares", () => {
  // Os números reais de dezembro de 2026: teto 7.829,16, parcelas 3.123,74, gasto novo 3.816,93.
  const december = { ceiling: 7829.16, installments: 3123.74, pending: 500, newSpend: 3816.93 };

  it("os trechos somam 1 e o livre é o que sobra do teto", () => {
    const shares = monthBarShares(december)!;
    expect(
      shares.launched + shares.pending + shares.earlier + shares.fresh + shares.free,
    ).toBeCloseTo(1, 10);
    expect(shares.free).toBeCloseTo(888.49 / 7829.16, 4);
    expect(shares.over).toBe(false);
  });

  it("separa as parcelas lançadas das que ainda vão cair", () => {
    const shares = monthBarShares(december)!;
    expect(shares.pending).toBeCloseTo(500 / 7829.16, 6);
    expect(shares.launched).toBeCloseTo(2623.74 / 7829.16, 6);
  });

  it("passando do teto, a barra enche, não sobra livre e marca o excesso", () => {
    const shares = monthBarShares({
      ceiling: 1000,
      installments: 600,
      pending: 0,
      newSpend: 900,
    })!;
    expect(shares.free).toBe(0);
    expect(shares.over).toBe(true);
    expect(shares.launched + shares.pending + shares.earlier + shares.fresh).toBeCloseTo(1, 10);
  });

  it("as compras de antes do mês têm o seu trecho e saem do gasto do mês, sem mudar o livre", () => {
    const shares = monthBarShares({ ...december, earlier: 3358.52 })!;
    expect(shares.launched).toBeCloseTo(2623.74 / 7829.16, 6);
    expect(shares.earlier).toBeCloseTo(3358.52 / 7829.16, 6);
    expect(shares.fresh).toBeCloseTo(458.41 / 7829.16, 6);
    expect(shares.free).toBeCloseTo(888.49 / 7829.16, 4);
    expect(
      shares.launched + shares.pending + shares.earlier + shares.fresh + shares.free,
    ).toBeCloseTo(1, 10);
  });

  it("`earlier` nunca passa do gasto novo", () => {
    const shares = monthBarShares({ ...december, earlier: 99999 })!;
    expect(shares.fresh).toBe(0);
    expect(shares.earlier).toBeCloseTo(3816.93 / 7829.16, 6);
    expect(
      shares.launched + shares.pending + shares.earlier + shares.fresh + shares.free,
    ).toBeCloseTo(1, 10);
  });

  it("sem teto, a barra é só o consumo e não marca excesso", () => {
    const shares = monthBarShares({ ceiling: null, installments: 100, pending: 0, newSpend: 300 })!;
    expect(shares.free).toBe(0);
    expect(shares.over).toBe(false);
    expect(shares.fresh).toBeCloseTo(0.75, 10);
  });

  it("não tem barra sem teto nem gasto", () => {
    expect(monthBarShares({ ceiling: null, installments: 0, pending: 0, newSpend: 0 })).toBeNull();
    expect(monthBarShares({ ceiling: 0, installments: 0, pending: 0, newSpend: 0 })).toBeNull();
  });

  it("o pendente nunca passa das parcelas", () => {
    const shares = monthBarShares({ ceiling: 1000, installments: 100, pending: 300, newSpend: 0 })!;
    expect(shares.pending).toBeCloseTo(0.1, 10);
    expect(shares.launched).toBe(0);
  });
});

describe("billBarShares", () => {
  it("divide a fatura em parcelas, gasto novo e outros", () => {
    const shares = billBarShares({ installments: 2622.89, newSpend: 1100, other: 0 })!;
    expect(shares.installments + shares.fresh + shares.other).toBeCloseTo(1, 10);
    expect(shares.other).toBe(0);
  });
  it("ignora um outros negativo", () => {
    const shares = billBarShares({ installments: 100, newSpend: 100, other: -50 })!;
    expect(shares.other).toBe(0);
    expect(shares.installments).toBeCloseTo(0.5, 10);
  });
  it("é nulo numa fatura vazia", () => {
    expect(billBarShares({ installments: 0, newSpend: 0, other: 0 })).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import type { CardTransaction } from "@/features/credit-cards";
import { bankInflows, INFLOW_IGNORED, inflowCategoryOf } from "./bank-inflows";
import { cashFlowMonths } from "./cash-month";
import { buildCategories } from "./categories";

const CATS = buildCategories([], []);
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

let seq = 0;
const tx = (description: string, amount: number, patch: Partial<CardTransaction> = {}) => {
  seq += 1;
  return {
    id: `t${seq}`,
    accountId: "bank",
    accountType: "BANK",
    operationType: "TED",
    selfTransfer: false,
    billId: null,
    date: day("2026-11-12"),
    amount,
    description,
    merchantKey: description.toUpperCase(),
    categoryId: "05000000",
    status: "POSTED",
    kind: "CHARGE",
    installment: null,
    ...patch,
  } satisfies CardTransaction;
};

// As entradas reais da conta do dono (Inter, nov/2026).
const AMIL = tx("Transferência recebida - Amil Assistencia Medica Intern", 1238.24);
const SALARY = tx("Salário recebido - Portabilidade -", 12_000, { categoryId: "01010000" });
const SPOUSE = tx("Pix recebido - Talita Pereira De Paula", 150, { operationType: "PIX" });
const SELF = tx("Pix recebido - Herivelton Gonzaga De Paula", 2_000, {
  operationType: "PIX",
  selfTransfer: true,
});
const OWN_ACCOUNT = tx("Pix recebido - Outra conta", 500, { categoryId: "04000000" });
const CDB = tx("Resgate - Cdb Pos Di", 900, { operationType: "OUTROS", categoryId: "03000000" });
const OUTFLOW = tx("Pix enviado - Fulano", -60, { operationType: "PIX" });

describe("inflowCategoryOf", () => {
  it("o plano de saúde entra sozinho como reembolso do convênio", () => {
    expect(inflowCategoryOf(AMIL, [], CATS)).toBe("reembolso-convenio");
  });

  it("o resto começa ignorado, salário incluído (o dono lança à mão)", () => {
    expect(inflowCategoryOf(SALARY, [], CATS)).toBe(INFLOW_IGNORED);
    expect(inflowCategoryOf(SPOUSE, [], CATS)).toBe(INFLOW_IGNORED);
  });

  it("a regra do pagador e a da entrada vencem; categoria de saída ou da reserva não serve", () => {
    const rules = [
      { scope: "MERCHANT" as const, key: SPOUSE.merchantKey, category: "outras-entradas" },
      { scope: "TX" as const, key: AMIL.id, category: INFLOW_IGNORED },
      { scope: "MERCHANT" as const, key: SALARY.merchantKey, category: "mercado" },
      { scope: "TX" as const, key: SALARY.id, category: "resgate-reserva" },
    ];
    expect(inflowCategoryOf(SPOUSE, rules, CATS)).toBe("outras-entradas");
    expect(inflowCategoryOf(AMIL, rules, CATS)).toBe(INFLOW_IGNORED);
    expect(inflowCategoryOf(SALARY, rules, CATS)).toBe(INFLOW_IGNORED);
  });
});

describe("bankInflows", () => {
  it("só Pix e TED recebidos, fora transferência entre contas suas e investimento", () => {
    const items = bankInflows({
      transactions: [AMIL, SALARY, SPOUSE, SELF, OWN_ACCOUNT, CDB, OUTFLOW],
      rules: [],
      categories: CATS,
    });
    expect(items.map((item) => [item.description, item.category])).toEqual([
      [AMIL.description, "reembolso-convenio"],
      [SALARY.description, INFLOW_IGNORED],
      [SPOUSE.description, INFLOW_IGNORED],
    ]);
  });

  it("no replay, o reembolso soma às entradas do mês e não mexe no consumo", () => {
    const [november] = cashFlowMonths({
      startMonth: "2026-11",
      untilMonth: "2026-11",
      currentMonth: "2026-11",
      entries: [],
      dividends: [],
      categories: CATS,
      reserveStart: 0,
      autoCoverDeficit: true,
      bankOutflows: [{ date: day("2026-11-05"), category: "saude", amount: 600 }],
      bankInflows: [{ date: AMIL.date, category: "reembolso-convenio", amount: 1238.24 }],
    });
    expect(november).toMatchObject({ inflows: 1238.24, consumption: 600, passive: 0 });
  });
});

import { describe, expect, it } from "vitest";
import {
  parseAccounts,
  parseBillsPage,
  parseItem,
  parseTransactionsPage,
  PluggyDataError,
} from "./pluggy-parse";

const rawTx = {
  id: "t1",
  description: "MERCADO MERCADOLIVRE   SANTO",
  amount: 41.33,
  date: "2026-11-22T03:00:00.000Z",
  status: "POSTED",
  type: "DEBIT",
  operationType: "PAGAMENTO",
  categoryId: "08010000",
  creditCardMetadata: {
    billId: "b1",
    installmentNumber: 2,
    totalInstallments: 3,
    purchaseDate: "2026-10-22T00:00:00.000Z",
  },
};

describe("parseTransactionsPage", () => {
  it("uma transação completa", () => {
    const page = parseTransactionsPage({ results: [rawTx], next: null });
    expect(page.results).toEqual([
      {
        id: "t1",
        description: "MERCADO MERCADOLIVRE   SANTO",
        amount: 41.33,
        date: new Date("2026-11-22T03:00:00.000Z"),
        status: "POSTED",
        operationType: "PAGAMENTO",
        categoryId: "08010000",
        billId: "b1",
        installmentNumber: 2,
        totalInstallments: 3,
        purchaseDate: "2026-10-22",
        selfTransfer: false,
      },
    ]);
    expect(page.next).toBeNull();
  });

  it("descarta e conta o registro inválido; o next segue como veio", () => {
    const page = parseTransactionsPage({
      results: [rawTx, { id: "x", amount: "12" }],
      next: "?accountId=a&after=b",
    });
    expect(page.results).toHaveLength(1);
    expect(page.discarded).toBe(1);
    expect(page.next).toBe("?accountId=a&after=b");
  });

  it("sem metadados de cartão, os campos ficam nulos", () => {
    const plain = { ...rawTx, creditCardMetadata: undefined, status: "PENDING" };
    const [tx] = parseTransactionsPage({ results: [plain] }).results;
    expect(tx).toMatchObject({ billId: null, installmentNumber: null, purchaseDate: null });
  });

  it("envelope sem lista lança PluggyDataError", () => {
    expect(() => parseTransactionsPage({ next: null })).toThrow(PluggyDataError);
    expect(() => parseTransactionsPage({ results: "x" })).toThrow(PluggyDataError);
    expect(() => parseTransactionsPage("<html>")).toThrow(PluggyDataError);
  });
});

describe("parseBillsPage", () => {
  const bill = {
    id: "b1",
    dueDate: "2026-12-01T00:00:00",
    billClosingDate: "2026-11-23T00:00:00",
    totalAmount: 8694.51,
    minimumPaymentAmount: 1304.18,
    financeCharges: [{ amount: 3.85 }, { amount: 0.5 }],
  };

  it("datas sem fuso viram AAAA-MM-DD e os encargos somam", () => {
    const page = parseBillsPage({ page: 1, totalPages: 2, results: [bill] });
    expect(page.results).toEqual([
      {
        id: "b1",
        dueDate: "2026-12-01",
        closingDate: "2026-11-23",
        totalAmount: 8694.51,
        minimumPayment: 1304.18,
        financeCharges: 4.35,
      },
    ]);
    expect(page).toMatchObject({ page: 1, totalPages: 2, discarded: 0 });
  });

  it("sem fechamento, closingDate nulo", () => {
    const [parsed] = parseBillsPage({
      page: 1,
      totalPages: 1,
      results: [{ ...bill, billClosingDate: null }],
    }).results;
    expect(parsed?.closingDate).toBeNull();
  });
});

describe("parseAccounts e parseItem", () => {
  it("a conta corrente sem bandeira e o cartão com a bandeira", () => {
    const accounts = parseAccounts({
      total: 2,
      results: [
        {
          id: "a1",
          type: "BANK",
          subtype: "CHECKING_ACCOUNT",
          name: "BANCO INTER",
          creditData: null,
        },
        { id: "a2", type: "CREDIT", name: "BLACK", creditData: { brand: "MASTERCARD" } },
      ],
    });
    expect(accounts.results).toEqual([
      { id: "a1", type: "BANK", name: "BANCO INTER", brand: null },
      { id: "a2", type: "CREDIT", name: "BLACK", brand: "MASTERCARD" },
    ]);
  });

  it("o item com a última atualização", () => {
    expect(
      parseItem({
        id: "i1",
        status: "UPDATED",
        executionStatus: "SUCCESS",
        lastUpdatedAt: "2026-11-28T12:30:02.263Z",
      }),
    ).toEqual({
      id: "i1",
      status: "UPDATED",
      executionStatus: "SUCCESS",
      lastUpdatedAt: new Date("2026-11-28T12:30:02.263Z"),
    });
    expect(() => parseItem({ status: "UPDATED" })).toThrow(PluggyDataError);
  });
});

describe("selfTransfer (paymentData)", () => {
  const doc = (value: string) => ({ documentNumber: { type: "CPF", value } });
  const bank = (paymentData: unknown) => ({
    ...rawTx,
    creditCardMetadata: undefined,
    amount: -100,
    operationType: "PIX",
    paymentData,
  });

  it("mesmo documento no pagador e no recebedor é transferência entre contas do titular", () => {
    const [same] = parseTransactionsPage({
      results: [bank({ payer: doc("12345678900"), receiver: doc("123.456.789-00") })],
    }).results;
    expect(same?.selfTransfer).toBe(true);
  });

  it("outro recebedor, ou sem paymentData, não é", () => {
    const { results } = parseTransactionsPage({
      results: [bank({ payer: doc("12345678900"), receiver: doc("98765432100") }), bank(null)],
    });
    expect(results.map((t) => t.selfTransfer)).toEqual([false, false]);
  });
});

import { describe, expect, it } from "vitest";
import {
  bankMerchantKey,
  cardTxKind,
  isBankOutflow,
  isFutureInstallment,
  merchantKey,
  saoPauloDay,
  toStoredTransaction,
} from "./classify";

const tx = (amount: number, description: string, patch: Record<string, string | null> = {}) => ({
  amount,
  description,
  operationType: "PAGAMENTO" as string | null,
  categoryId: null as string | null,
  ...patch,
});

describe("cardTxKind (o sinal da Pluggy: compra positiva)", () => {
  it("valor positivo é compra, inclusive tarifa e IOF", () => {
    expect(cardTxKind(tx(81.75, "SWIFT PARQUE DO CARMO"))).toBe("CHARGE");
    expect(cardTxKind(tx(3.85, "IOF INTERNACIONAL", { operationType: "TARIFA" }))).toBe("CHARGE");
  });

  it("o pagamento da fatura do Inter (PAGAMENTO ON LINE, categoria Shopping) é pagamento", () => {
    expect(cardTxKind(tx(-10064.62, "PAGAMENTO ON LINE", { categoryId: "08000000" }))).toBe(
      "PAYMENT",
    );
  });

  it("PAGAMENTO_FATURA, a categoria 05100000 e Pagto. com acento são pagamento", () => {
    expect(cardTxKind(tx(-100, "Pagamento recebido", { operationType: "PAGAMENTO_FATURA" }))).toBe(
      "PAYMENT",
    );
    expect(cardTxKind(tx(-100, "CREDITO", { categoryId: "05100000" }))).toBe("PAYMENT");
    expect(cardTxKind(tx(-12, "Pagto. por débito em conta"))).toBe("PAYMENT");
  });

  it("crédito com nome de loja ou cashback é estorno", () => {
    expect(cardTxKind(tx(-52.04, "SHEIN   AVITH LTDA     NOVA SE"))).toBe("REFUND");
    expect(
      cardTxKind(tx(-5, "CASHBACK", { operationType: "CASHBACK", categoryId: "08090000" })),
    ).toBe("REFUND");
  });
});

describe("isFutureInstallment", () => {
  it("só a parcela pendente depois da primeira", () => {
    expect(isFutureInstallment({ status: "PENDING", installmentNumber: 2 })).toBe(true);
    expect(isFutureInstallment({ status: "PENDING", installmentNumber: 1 })).toBe(false);
    expect(isFutureInstallment({ status: "POSTED", installmentNumber: 3 })).toBe(false);
    expect(isFutureInstallment({ status: "PENDING", installmentNumber: null })).toBe(false);
  });
});

describe("saoPauloDay", () => {
  const day = (iso: string) => saoPauloDay(new Date(iso)).toISOString();
  it("o instante UTC vira o dia de São Paulo à meia-noite UTC", () => {
    expect(day("2025-11-28T00:25:20.000Z")).toBe("2025-11-27T00:00:00.000Z");
    expect(day("2026-11-22T03:00:00.000Z")).toBe("2026-11-22T00:00:00.000Z");
    expect(day("2026-12-01T02:59:00.000Z")).toBe("2026-11-30T00:00:00.000Z");
  });
});

describe("merchantKey", () => {
  it("corta a cidade, os dígitos do fim e os acentos", () => {
    expect(merchantKey("DROGASIL2807")).toBe("DROGASIL");
    expect(merchantKey("AMAZON BR              SAO")).toBe("AMAZON BR");
    expect(merchantKey("MERCADO MERCADOLIVRE   JACAR")).toBe("MERCADO MERCADOLIVRE");
    expect(merchantKey("SHEIN   SHEIN.COM      VILA")).toBe("SHEIN");
    expect(merchantKey("Padaria São João  SAO")).toBe("PADARIA SAO JOAO");
    expect(merchantKey("UBER *TRIP")).toBe("UBER *TRIP");
    expect(merchantKey("IFOOD *IFD*")).toBe("IFOOD *IFD");
    expect(merchantKey("  ")).toBe("");
  });

  it("um prefixo curto de maquininha (MP) leva junto o nome da loja", () => {
    expect(merchantKey("MP  JELIBEAUTYSTU      OSASCO        BRA")).toBe("MP JELIBEAUTYSTU");
    expect(merchantKey("MP  NIL                OSASCO        BRA")).toBe("MP NIL");
    expect(merchantKey("MP")).toBe("MP");
  });
});

describe("toStoredTransaction", () => {
  it("o dia de São Paulo, o tipo, o estabelecimento e a parcela", () => {
    expect(
      toStoredTransaction({
        id: "t1",
        date: new Date("2025-11-28T00:25:20.000Z"),
        description: "DROGASIL2807",
        amount: 39.53,
        status: "POSTED",
        operationType: "PAGAMENTO",
        categoryId: "18020000",
        billId: "b1",
        installmentNumber: 1,
        totalInstallments: 2,
        purchaseDate: "2025-11-27",
        selfTransfer: false,
      }),
    ).toEqual({
      pluggyId: "t1",
      date: new Date("2025-11-27T00:00:00.000Z"),
      amount: 39.53,
      description: "DROGASIL2807",
      merchantKey: "DROGASIL",
      categoryId: "18020000",
      status: "POSTED",
      kind: "CHARGE",
      billId: "b1",
      installmentNumber: 1,
      totalInstallments: 2,
      purchaseDate: new Date("2025-11-27T00:00:00.000Z"),
      operationType: "PAGAMENTO",
      selfTransfer: false,
    });
  });
});

describe("isBankOutflow", () => {
  it("só saída por Pix ou boleto", () => {
    expect(isBankOutflow({ amount: -50, operationType: "PIX" })).toBe(true);
    expect(isBankOutflow({ amount: -120, operationType: "BOLETO" })).toBe(true);
    expect(isBankOutflow({ amount: 30, operationType: "PIX" })).toBe(false);
    expect(isBankOutflow({ amount: -900, operationType: "OUTROS" })).toBe(false);
    expect(isBankOutflow({ amount: -10, operationType: null })).toBe(false);
  });
});

describe("bankMerchantKey (conta corrente)", () => {
  it("o recebedor faz parte da chave: cada Pix é de quem recebeu", () => {
    expect(bankMerchantKey("Pix enviado  - Talita Pereira De Paula")).toBe(
      "PIX ENVIADO - TALITA PEREIRA DE PAULA",
    );
    expect(bankMerchantKey("Pix enviado  - Sabesp")).toBe("PIX ENVIADO - SABESP");
    expect(bankMerchantKey("Pagamento de Título - Colegio Cristao 3r Ltda")).toBe(
      "PAGAMENTO DE TITULO - COLEGIO CRISTAO 3R LTDA",
    );
  });

  it("toStoredTransaction usa a chave da conta corrente para a conta", () => {
    const tx = {
      id: "p1",
      date: new Date("2026-11-27T15:00:00.000Z"),
      description: "Pix enviado  - Talita Pereira De Paula",
      amount: -150,
      status: "POSTED" as const,
      operationType: "PIX",
      categoryId: "05070000",
      billId: null,
      installmentNumber: null,
      totalInstallments: null,
      purchaseDate: null,
      selfTransfer: false,
    };
    expect(toStoredTransaction(tx, "BANK").merchantKey).toBe(
      "PIX ENVIADO - TALITA PEREIRA DE PAULA",
    );
    expect(toStoredTransaction(tx, "CREDIT").merchantKey).toBe("PIX ENVIADO");
  });
});

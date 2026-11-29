import { describe, expect, it } from "vitest";
import type { CardTransaction } from "@/features/credit-cards";
import type { CardRule } from "./card-categories";
import { PASS_THROUGH, PASS_THROUGH_PREPAID, passThroughIds } from "./pass-through";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const tx = (id: string, date: string, amount: number, patch: Partial<CardTransaction> = {}) =>
  ({
    id,
    accountId: "card",
    accountType: "CREDIT",
    operationType: null,
    selfTransfer: false,
    billId: "b",
    date: day(date),
    amount,
    description: amount > 0 ? "BILHUNICO SAO PAULO" : "PAGAMENTO ON LINE",
    merchantKey: amount > 0 ? "BILHUNICO" : "PAGAMENTO ON LINE",
    categoryId: null,
    status: "POSTED",
    kind: amount > 0 ? "CHARGE" : "PAYMENT",
    installment: null,
    ...patch,
  }) satisfies CardTransaction;

const AUTO: CardRule = { scope: "MERCHANT", key: "BILHUNICO", category: PASS_THROUGH_PREPAID };

describe("passThroughIds", () => {
  it("os casos reais: o adiantamento no mesmo dia ou no seguinte", () => {
    const txs = [
      tx("nov", "2026-11-10", 300),
      tx("p-nov", "2026-11-10", -300),
      tx("fev", "2026-02-12", 190),
      tx("p-fev", "2026-02-13", -190),
    ];
    expect([...passThroughIds(txs, [AUTO])].sort()).toEqual(["fev", "nov"]);
  });

  it("sem adiantamento do mesmo valor, é gasto (as recargas pequenas do dono)", () => {
    const txs = [
      tx("sozinha", "2026-11-12", 30),
      tx("quase", "2026-09-23", 100),
      tx("p-quase", "2026-09-23", -104.63),
      tx("longe", "2026-07-07", 200),
      tx("p-longe", "2026-07-10", -200),
    ];
    expect(passThroughIds(txs, [AUTO]).size).toBe(0);
  });

  it("um adiantamento casa com uma compra só, e só no mesmo cartão", () => {
    const txs = [
      tx("a", "2026-06-08", 20),
      tx("b", "2026-06-09", 20),
      tx("p", "2026-06-09", -20),
      tx("outro-cartao", "2026-06-09", 50),
      tx("p-outro", "2026-06-09", -50, { accountId: "amazon" }),
    ];
    expect([...passThroughIds(txs, [AUTO])]).toEqual(["a"]);
  });

  it("sem a regra do estabelecimento, nada é repasse", () => {
    const txs = [tx("nov", "2026-11-10", 300), tx("p", "2026-11-10", -300)];
    expect(passThroughIds(txs, []).size).toBe(0);
  });

  it("a regra da compra decide antes: marca sem adiantamento, ou desmarca", () => {
    const txs = [
      tx("marcada", "2026-11-12", 30),
      tx("desmarcada", "2026-11-10", 300),
      tx("p", "2026-11-10", -300),
    ];
    const rules: CardRule[] = [
      AUTO,
      { scope: "TX", key: "marcada", category: PASS_THROUGH },
      { scope: "TX", key: "desmarcada", category: "transporte" },
    ];
    expect([...passThroughIds(txs, rules)]).toEqual(["marcada"]);
  });

  it("a conta corrente nunca entra", () => {
    const txs = [
      tx("pix", "2026-11-10", 300, { accountType: "BANK" }),
      tx("p", "2026-11-10", -300),
    ];
    expect(passThroughIds(txs, [AUTO]).size).toBe(0);
  });
});

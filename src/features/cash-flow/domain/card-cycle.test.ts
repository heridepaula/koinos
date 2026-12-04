import { describe, expect, it } from "vitest";
import type { CardBill, CardTransaction } from "@/features/credit-cards";
import { cardCycles } from "./card-cycle";
import type { CardRule } from "./card-categories";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const ACCOUNTS = [
  { accountId: "card", type: "CREDIT", name: "BLACK", brand: null },
  { accountId: "bank", type: "BANK", name: "INTER", brand: null },
];

const bill = (billId: string, closing: string, due: string): CardBill => ({
  id: `doc-${billId}`,
  billId,
  accountId: "card",
  dueDate: day(due),
  closingDate: day(closing),
  totalAmount: 0,
  minimumPayment: null,
});

let seq = 0;
const tx = (
  billId: string | null,
  amount: number,
  patch: Partial<CardTransaction> = {},
): CardTransaction => {
  seq += 1;
  return {
    id: `t${seq}`,
    accountId: "card",
    accountType: "CREDIT",
    operationType: null,
    selfTransfer: false,
    billId,
    date: day("2026-11-10"),
    amount,
    description: `LOJA ${seq}`,
    merchantKey: `LOJA ${seq}`,
    categoryId: "08000000",
    status: "POSTED",
    kind: amount > 0 ? "CHARGE" : "REFUND",
    installment: null,
    ...patch,
  };
};

const OCT = bill("oct", "2026-10-23", "2026-11-01");
const NOV = bill("nov", "2026-11-23", "2026-12-01");
const DEC = bill("dez", "2026-12-23", "2027-01-01");
const TODAY = day("2026-11-29");

const run = (
  transactions: CardTransaction[],
  options: { bills?: CardBill[]; today?: Date; rules?: CardRule[] } = {},
) =>
  cardCycles({
    today: options.today ?? TODAY,
    accounts: ACCOUNTS,
    bills: options.bills ?? [OCT, NOV, DEC],
    transactions,
    rules: options.rules ?? [],
  });

describe("cardCycles", () => {
  it("o ciclo aberto: o que veio depois do fechamento e não está em fatura fechada", () => {
    const [cycle] = run([
      tx(null, 300, { date: day("2026-11-26") }),
      tx(null, 60, { date: day("2026-11-23"), status: "PENDING" }),
      tx(null, 70, { date: day("2026-11-23"), status: "POSTED" }),
      tx(null, -20, { date: day("2026-11-27") }),
      tx(null, -500, { kind: "PAYMENT", date: day("2026-11-27") }),
      tx("nov", 100, { date: day("2026-11-10") }),
      tx("dez", 80, { date: day("2026-11-25") }),
      tx(null, 40, { date: day("2026-11-20") }),
    ]);
    expect(cycle!.open.map((t) => t.amount).sort((a, b) => a - b)).toEqual([-20, 60, 80, 300]);
    expect(cycle!.lastClosedOn).toEqual(day("2026-11-23"));
    expect(cycle!.openMonth).toBe("2026-12");
  });

  it("sem fatura fechada, vale o mês corrente", () => {
    const recent = tx(null, 90, { date: day("2026-11-05") });
    const [cycle] = run([recent, tx(null, 50, { date: day("2026-10-30") })], { bills: [] });
    expect(cycle!.openMonth).toBe("2026-11");
    expect(cycle!.open).toEqual([recent]);
    expect(cycle!.lastClosedOn).toBeNull();
  });

  it("a fatura que atrasou na Pluggy conta no mês corrente", () => {
    const purchase = tx(null, 90, { date: day("2026-11-10") });
    const [cycle] = run([purchase], { bills: [OCT], today: day("2026-12-01") });
    expect(cycle!.openMonth).toBe("2026-12");
    expect(cycle!.open).toEqual([purchase]);
  });

  it("o repasse fica fora do ciclo aberto", () => {
    const passed = tx(null, 300, { date: day("2026-11-26"), merchantKey: "BILHUNICO" });
    const rules: CardRule[] = [{ scope: "TX", key: passed.id, category: "repasse" }];
    expect(run([passed], { rules })[0]!.open).toEqual([]);
  });

  it("a parcela relançada na fatura aberta vira chave lançada e não duplica a projeção", () => {
    const closed = tx("nov", 100, {
      description: "LOJA X",
      installment: { number: 2, total: 4 },
    });
    const reposted = tx(null, 100, {
      description: "LOJA X",
      date: day("2026-11-25"),
      installment: { number: 3, total: 4 },
    });
    const [cycle] = run([closed, reposted]);
    expect([...cycle!.posted]).toEqual([expect.stringMatching(/\|4#3$/)]);
    expect(cycle!.pending).toHaveLength(1);
    expect(cycle!.pending[0]).toMatchObject({ firstNumber: 3, tx: closed });
  });

  it("a conta corrente não gera ciclo", () => {
    expect(run([]).map((c) => c.account.accountId)).toEqual(["card"]);
  });
});

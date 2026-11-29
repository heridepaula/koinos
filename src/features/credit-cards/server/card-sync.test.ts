import { beforeEach, describe, expect, it, vi } from "vitest";

// A leitura de uma conexão com a Pluggy, o repositório e a trava trocados por dublês: prova o
// contrato (o que é gravado, quando nada é gravado e o que vai para o status).
vi.mock("server-only", () => ({}));
vi.mock("@/shared/env", () => ({ env: {} }));

let lockBusy = false;
vi.mock("@/shared/db/lock", () => ({
  withLock: vi.fn(async (_name: string, _ttl: number, fn: () => Promise<unknown>) =>
    lockBusy ? null : fn(),
  ),
}));

type FakeSession = Record<string, (...args: string[]) => Promise<unknown>>;
let fakeSession: FakeSession;
vi.mock("./pluggy-client", async (importOriginal) => {
  const real = await importOriginal<typeof import("./pluggy-client")>();
  return { ...real, createPluggySession: vi.fn(async () => fakeSession) };
});

const repo = vi.hoisted(() => ({
  markSyncStarted: vi.fn(),
  replaceAccountData: vi.fn(),
  saveSyncResult: vi.fn(),
  listAllConnections: vi.fn(),
}));
vi.mock("./card-repo", () => repo);

import { PluggyError } from "./pluggy-client";
import { syncAllCardConnections, syncCardConnection } from "./card-sync";

const NOW = new Date("2026-11-28T15:00:00Z");
const tx = (id: string, patch: Record<string, unknown> = {}) => ({
  id,
  date: new Date("2026-11-20T15:00:00Z"),
  description: "LOJA",
  amount: 10,
  status: "POSTED",
  operationType: null,
  categoryId: null,
  billId: "b1",
  installmentNumber: null,
  totalInstallments: null,
  purchaseDate: null,
  selfTransfer: false,
  ...patch,
});

beforeEach(() => {
  lockBusy = false;
  for (const fn of Object.values(repo)) fn.mockReset();
  repo.markSyncStarted.mockResolvedValue({ syncedFrom: null });
  repo.replaceAccountData.mockResolvedValue({ written: 2, deleted: 0 });
  fakeSession = {
    item: async () => ({
      id: "i1",
      status: "UPDATED",
      executionStatus: "SUCCESS",
      lastUpdatedAt: NOW,
    }),
    accounts: async () => [
      { id: "bank", type: "BANK", name: "BANCO INTER", brand: null },
      { id: "card", type: "CREDIT", name: "BLACK", brand: "MASTERCARD" },
    ],
    bills: async () => [
      {
        id: "b1",
        dueDate: "2026-12-01",
        closingDate: "2026-11-23",
        totalAmount: 10,
        minimumPayment: null,
        financeCharges: 0,
      },
    ],
    transactions: async () => [
      tx("t1"),
      tx("t2", { status: "PENDING", installmentNumber: 2, totalInstallments: 3, billId: null }),
    ],
  };
});

describe("syncCardConnection", () => {
  it("grava o cartão sem a parcela futura e, da conta, as saídas Pix e boleto e as entradas Pix e TED", async () => {
    fakeSession.transactions = async (accountId: string) =>
      accountId === "card"
        ? [
            tx("t1"),
            tx("t2", {
              status: "PENDING",
              installmentNumber: 2,
              totalInstallments: 3,
              billId: null,
            }),
          ]
        : [
            tx("pix-out", { amount: -50, operationType: "PIX", billId: null }),
            tx("boleto-out", { amount: -120, operationType: "BOLETO", billId: null }),
            tx("pix-in", { amount: 30, operationType: "PIX", billId: null }),
            tx("resgate", { amount: -900, operationType: "OUTROS", billId: null }),
            tx("ted-in", { amount: 1238.24, operationType: "TED", billId: null }),
            tx("b3-in", { amount: 80, operationType: "OUTROS", billId: null }),
          ];
    await expect(syncCardConnection("p1", "i1", NOW)).resolves.toBe("ok");
    expect(repo.replaceAccountData).toHaveBeenCalledTimes(2);
    const calls = repo.replaceAccountData.mock.calls.map(([input]) => input);
    const card = calls.find((input) => input.accountId === "card")!;
    expect(card.accountType).toBe("CREDIT");
    expect(card.from).toEqual(new Date("2025-11-01T00:00:00Z"));
    expect(card.transactions.map((t: { id: string }) => t.id)).toEqual(["t1"]);
    const bank = calls.find((input) => input.accountId === "bank")!;
    expect(bank.accountType).toBe("BANK");
    expect(bank.bills).toEqual([]);
    expect(bank.transactions.map((t: { id: string }) => t.id)).toEqual([
      "pix-out",
      "boleto-out",
      "pix-in",
      "ted-in",
    ]);
    const [, , result] = repo.saveSyncResult.mock.calls[0]!;
    expect(result).toMatchObject({ error: null, syncedFrom: new Date("2025-11-01T00:00:00Z") });
    expect(result.accounts).toHaveLength(2);
  });

  it("a Pluggy cai na 2ª página: nada é gravado e o status leva UNAVAILABLE", async () => {
    fakeSession.transactions = async () => {
      throw new PluggyError("UNAVAILABLE", 502, "Pluggy indisponível");
    };
    await expect(syncCardConnection("p1", "i1", NOW)).resolves.toBe("error");
    expect(repo.replaceAccountData).not.toHaveBeenCalled();
    expect(repo.saveSyncResult.mock.calls[0]![2]).toMatchObject({ error: "UNAVAILABLE" });
  });

  it("trava ocupada: busy e nada chamado", async () => {
    lockBusy = true;
    await expect(syncCardConnection("p1", "i1", NOW)).resolves.toBe("busy");
    expect(repo.markSyncStarted).not.toHaveBeenCalled();
  });

  it("conexão que não existe mais: gone", async () => {
    repo.markSyncStarted.mockResolvedValue(null);
    await expect(syncCardConnection("p1", "i1", NOW)).resolves.toBe("gone");
    expect(repo.replaceAccountData).not.toHaveBeenCalled();
  });

  it("conexão removida no meio da leitura: gone, sem status gravado", async () => {
    repo.replaceAccountData.mockResolvedValue(null);
    await expect(syncCardConnection("p1", "i1", NOW)).resolves.toBe("gone");
    expect(repo.saveSyncResult).not.toHaveBeenCalled();
  });

  it("um erro de uma conexão não impede a seguinte", async () => {
    repo.listAllConnections.mockResolvedValue([
      { portfolioId: "p1", itemId: "i1" },
      { portfolioId: "p2", itemId: "i2" },
    ]);
    let first = true;
    fakeSession.item = async () => {
      if (first) {
        first = false;
        throw new PluggyError("NOT_FOUND", 404, "Pluggy respondeu 404");
      }
      return { id: "i2", status: "UPDATED", executionStatus: null, lastUpdatedAt: null };
    };
    await expect(syncAllCardConnections(NOW)).resolves.toEqual(["error", "ok"]);
  });
});

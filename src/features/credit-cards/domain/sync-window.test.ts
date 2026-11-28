import { describe, expect, it } from "vitest";
import { canRefresh, connectionState } from "./connection-state";
import { staleTransactionIds, syncWindowStart } from "./sync-window";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("syncWindowStart", () => {
  const today = day("2026-11-28");

  it("a primeira leitura pega 12 meses", () => {
    expect(syncWindowStart({ today, syncedFrom: null })).toEqual({
      from: day("2025-11-01"),
      backfill: true,
    });
  });

  it("as seguintes, desde o 1º dia de dois meses atrás", () => {
    expect(syncWindowStart({ today, syncedFrom: day("2025-11-01") })).toEqual({
      from: day("2026-09-01"),
      backfill: false,
    });
  });

  it("um histórico que não cobre a janela viva é lido de novo inteiro", () => {
    expect(syncWindowStart({ today, syncedFrom: day("2026-10-15") })).toEqual({
      from: day("2025-11-01"),
      backfill: true,
    });
  });
});

describe("staleTransactionIds", () => {
  it("apaga só o que não voltou, a partir do segundo dia da janela", () => {
    expect(
      staleTransactionIds({
        stored: [
          { pluggyId: "a", date: day("2026-09-01") },
          { pluggyId: "b", date: day("2026-09-02") },
          { pluggyId: "c", date: day("2026-10-10") },
        ],
        returned: new Set(["c"]),
        from: day("2026-09-01"),
      }),
    ).toEqual(["b"]);
  });
});

describe("connectionState e canRefresh", () => {
  const now = new Date("2026-11-28T15:00:00Z");
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
  const base = { lastSyncStartedAt: null, lastSyncAt: null, lastSyncError: null };

  it("nunca lida", () => {
    expect(connectionState(base, now)).toBe("NEVER");
    expect(canRefresh(base, now)).toBe(true);
  });

  it("lendo há 2 min; uma leitura que morreu há 20 min sem terminar volta a nunca lida", () => {
    expect(connectionState({ ...base, lastSyncStartedAt: ago(2) }, now)).toBe("READING");
    expect(connectionState({ ...base, lastSyncStartedAt: ago(20) }, now)).toBe("NEVER");
  });

  it("lendo de novo depois de uma leitura boa", () => {
    expect(connectionState({ ...base, lastSyncStartedAt: ago(2), lastSyncAt: ago(60) }, now)).toBe(
      "READING",
    );
  });

  it("a última terminou com erro ou bem", () => {
    const done = { lastSyncStartedAt: ago(30), lastSyncAt: ago(29) };
    expect(connectionState({ ...done, lastSyncError: "UNAVAILABLE" }, now)).toBe("ERROR");
    expect(connectionState({ ...done, lastSyncError: null }, now)).toBe("OK");
  });

  it("ler agora só depois de 10 min do último começo", () => {
    expect(canRefresh({ ...base, lastSyncStartedAt: ago(5) }, now)).toBe(false);
    expect(canRefresh({ ...base, lastSyncStartedAt: ago(11) }, now)).toBe(true);
  });
});

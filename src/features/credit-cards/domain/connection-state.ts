import type { ConnectionSync } from "./types";

// O estado de uma conexão na tela, a partir do que a última leitura deixou (spec §8).

/** "Ler agora" no máximo a cada 10 min por conexão. */
export const REFRESH_INTERVAL_MS = 10 * 60_000;
/** Uma leitura que começou há mais de 10 min sem terminar morreu (a função foi cortada). */
export const READING_STALE_MS = 10 * 60_000;

export type ConnectionState = "NEVER" | "READING" | "OK" | "ERROR";

export function connectionState(conn: ConnectionSync, now: Date): ConnectionState {
  const started = conn.lastSyncStartedAt;
  const running =
    started !== null &&
    (conn.lastSyncAt === null || started > conn.lastSyncAt) &&
    now.getTime() - started.getTime() < READING_STALE_MS;
  if (running) return "READING";
  if (conn.lastSyncAt === null) return "NEVER";
  return conn.lastSyncError ? "ERROR" : "OK";
}

export function canRefresh(conn: ConnectionSync, now: Date): boolean {
  return (
    conn.lastSyncStartedAt === null ||
    now.getTime() - conn.lastSyncStartedAt.getTime() >= REFRESH_INTERVAL_MS
  );
}

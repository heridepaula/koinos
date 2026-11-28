import "server-only";
import { env } from "@/shared/env";
import {
  parseAccounts,
  parseBillsPage,
  parseItem,
  parseTransactionsPage,
  PluggyDataError,
} from "../domain/pluggy-parse";
import type {
  CardSyncErrorCode,
  PluggyAccount,
  PluggyBill,
  PluggyItem,
  PluggyTransaction,
} from "../domain/types";

// O adaptador da Pluggy (spec §7.1). Só leitura: nenhuma chamada muda nada na Pluggy. A API é lenta
// e instável (10 a 60 s por chamada e 502/504 frequentes em 2026-11-28), então cada chamada tem
// timeout e novas tentativas. Os ids vão na query string sempre que a API deixa (o APM tira a query;
// o caminho tem os UUIDs mascarados).

const BASE_URL = "https://api.pluggy.ai";
const TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 4;
const BACKOFF_MS = [2_000, 4_000, 8_000];
/** A chave do /auth vale 2 h; reusada por 1 h 50 na instância. */
const API_KEY_TTL_MS = 110 * 60_000;

export class PluggyError extends Error {
  constructor(
    readonly code: CardSyncErrorCode,
    readonly status: number | null,
    message: string,
  ) {
    super(message);
    this.name = "PluggyError";
  }
}

export type PluggyStats = { requests: number; retries: number; discarded: number };

export type PluggySession = {
  item(itemId: string): Promise<PluggyItem>;
  accounts(itemId: string): Promise<PluggyAccount[]>;
  bills(accountId: string): Promise<PluggyBill[]>;
  transactions(accountId: string, dateFrom: string): Promise<PluggyTransaction[]>;
};

export function pluggyConfigured(): boolean {
  return Boolean(env.PLUGGY_CLIENT_ID && env.PLUGGY_CLIENT_SECRET);
}

let cachedKey: { value: string; expiresAt: number } | null = null;

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function codeOf(status: number): CardSyncErrorCode {
  if (status === 404) return "NOT_FOUND";
  if (status === 401 || status === 403) return "UNAUTHORIZED";
  return "UNAVAILABLE";
}

const retryable = (status: number) => status >= 500 || status === 429;

function retryDelay(response: Response | null, attempt: number): number {
  const header = Number(response?.headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return Math.min(header, 30) * 1000;
  return BACKOFF_MS[attempt - 1] ?? BACKOFF_MS.at(-1)!;
}

export async function createPluggySession(
  stats: PluggyStats,
  options: { sleep?: (ms: number) => Promise<void> } = {},
): Promise<PluggySession> {
  const sleep = options.sleep ?? realSleep;

  async function call(path: string, init: RequestInit = {}): Promise<unknown> {
    for (let attempt = 1; ; attempt += 1) {
      stats.requests += 1;
      let response: Response | null = null;
      try {
        response = await fetch(`${BASE_URL}${path}`, {
          ...init,
          signal: AbortSignal.timeout(TIMEOUT_MS),
          cache: "no-store",
        });
      } catch (error) {
        if (attempt >= MAX_ATTEMPTS) {
          throw new PluggyError("UNAVAILABLE", null, `Pluggy sem resposta: ${String(error)}`);
        }
      }
      if (response && !retryable(response.status)) {
        const text = await response.text();
        if (!response.ok) {
          throw new PluggyError(
            codeOf(response.status),
            response.status,
            `Pluggy respondeu ${response.status}`,
          );
        }
        try {
          return JSON.parse(text) as unknown;
        } catch {
          throw new PluggyError("INVALID_DATA", response.status, "Pluggy respondeu sem JSON");
        }
      }
      if (attempt >= MAX_ATTEMPTS) {
        throw new PluggyError("UNAVAILABLE", response?.status ?? null, "Pluggy indisponível");
      }
      stats.retries += 1;
      await sleep(retryDelay(response, attempt));
    }
  }

  async function apiKey(): Promise<string> {
    if (cachedKey && cachedKey.expiresAt > Date.now()) return cachedKey.value;
    if (!pluggyConfigured()) {
      throw new PluggyError("UNAUTHORIZED", null, "Pluggy sem PLUGGY_CLIENT_ID/SECRET");
    }
    const body = (await call("/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: env.PLUGGY_CLIENT_ID,
        clientSecret: env.PLUGGY_CLIENT_SECRET,
      }),
    })) as { apiKey?: unknown };
    if (typeof body.apiKey !== "string" || body.apiKey === "") {
      throw new PluggyError("INVALID_DATA", null, "Pluggy: /auth sem apiKey");
    }
    cachedKey = { value: body.apiKey, expiresAt: Date.now() + API_KEY_TTL_MS };
    return body.apiKey;
  }

  const key = await apiKey();
  const get = (path: string) => call(path, { headers: { "X-API-KEY": key } });

  /** Um envelope inválido vira INVALID_DATA, o mesmo código de uma resposta sem JSON. */
  async function parsed<T>(path: string, parse: (json: unknown) => T): Promise<T> {
    const json = await get(path);
    try {
      return parse(json);
    } catch (error) {
      if (error instanceof PluggyDataError) {
        throw new PluggyError("INVALID_DATA", null, error.message);
      }
      throw error;
    }
  }

  const q = encodeURIComponent;
  return {
    item: (itemId) => parsed(`/items/${q(itemId)}`, parseItem),
    async accounts(itemId) {
      const page = await parsed(`/accounts?itemId=${q(itemId)}`, parseAccounts);
      stats.discarded += page.discarded;
      return page.results;
    },
    async bills(accountId) {
      const bills: PluggyBill[] = [];
      for (let number = 1; ; number += 1) {
        const suffix = number === 1 ? "" : `&page=${number}`;
        const page = await parsed(`/bills?accountId=${q(accountId)}${suffix}`, parseBillsPage);
        stats.discarded += page.discarded;
        bills.push(...page.results);
        if (number >= page.totalPages) return bills;
      }
    },
    async transactions(accountId, dateFrom) {
      const transactions: PluggyTransaction[] = [];
      let query: string | null = `?accountId=${q(accountId)}&dateFrom=${q(dateFrom)}`;
      while (query) {
        const page: ReturnType<typeof parseTransactionsPage> = await parsed(
          `/v2/transactions${query}`,
          parseTransactionsPage,
        );
        stats.discarded += page.discarded;
        transactions.push(...page.results);
        query = page.next;
      }
      return transactions;
    },
  };
}

import "server-only";
import { withLock } from "@/shared/db/lock";
import { toIsoDate } from "@/shared/lib/time";
import { recordError, withSpan } from "@/shared/lib/tracing";
import { isBankMovement, isFutureInstallment, saoPauloDay } from "../domain/classify";
import { syncWindowStart } from "../domain/sync-window";
import type { CardAccount, CardSyncErrorCode } from "../domain/types";
import {
  listAllConnections,
  markSyncStarted,
  replaceAccountData,
  saveSyncResult,
} from "./card-repo";
import { createPluggySession, PluggyError, type PluggyStats } from "./pluggy-client";

// A leitura de uma conexão (spec §7.3): o item, as contas, e por cartão as faturas e as transações
// da janela, gravadas conta a conta numa transação. Uma falha no meio não grava nada da conta, e o
// código do erro fica no status da conexão. O span só leva contagens.

export type SyncOutcome = "ok" | "busy" | "error" | "gone";

/** O cartão (faturas e compras) e a conta corrente (só os Pix e boletos de saída, spec §12). */
const isReadAccount = (account: CardAccount) =>
  account.type === "CREDIT" || account.type === "BANK";

/** A Pluggy chega a 60 s por chamada; a trava cobre uma leitura inteira. */
const LOCK_MS = 5 * 60_000;

export async function syncCardConnection(
  portfolioId: string,
  itemId: string,
  now: Date = new Date(),
): Promise<SyncOutcome> {
  const outcome = await withLock(`cards:${itemId}`, LOCK_MS, () =>
    withSpan("cards.sync", {}, async (span) => {
      const started = await markSyncStarted(portfolioId, itemId, now);
      if (!started) {
        span.setAttribute("koinos.cards.outcome", "gone");
        return "gone" as const;
      }
      const window = syncWindowStart({ today: saoPauloDay(now), syncedFrom: started.syncedFrom });
      const stats: PluggyStats = { requests: 0, retries: 0, discarded: 0 };
      const counts = { accounts: 0, bills: 0, transactions: 0, deleted: 0 };
      span.setAttribute("koinos.cards.backfill", window.backfill);
      try {
        const api = await createPluggySession(stats);
        const item = await api.item(itemId);
        const accounts: CardAccount[] = (await api.accounts(itemId)).map((account) => ({
          accountId: account.id,
          type: account.type,
          name: account.name,
          brand: account.brand,
        }));
        for (const account of accounts.filter(isReadAccount)) {
          const credit = account.type === "CREDIT";
          const bills = credit ? await api.bills(account.accountId) : [];
          const transactions = (
            await api.transactions(account.accountId, toIsoDate(window.from))
          ).filter(credit ? (tx) => !isFutureInstallment(tx) : isBankMovement);
          const written = await replaceAccountData({
            portfolioId,
            itemId,
            accountId: account.accountId,
            accountType: credit ? "CREDIT" : "BANK",
            bills,
            transactions,
            from: window.from,
          });
          if (!written) {
            span.setAttribute("koinos.cards.outcome", "gone");
            return "gone" as const;
          }
          counts.accounts += 1;
          counts.bills += bills.length;
          counts.transactions += written.written;
          counts.deleted += written.deleted;
        }
        await saveSyncResult(portfolioId, itemId, {
          at: new Date(),
          error: null,
          ...(window.backfill ? { syncedFrom: window.from } : {}),
          item,
          accounts,
        });
        span.setAttribute("koinos.cards.outcome", "ok");
        return "ok" as const;
      } catch (error) {
        const code: CardSyncErrorCode = error instanceof PluggyError ? error.code : "UNAVAILABLE";
        recordError(span, error);
        span.setAttribute("koinos.cards.error_code", code);
        span.setAttribute("koinos.cards.outcome", "error");
        await saveSyncResult(portfolioId, itemId, { at: new Date(), error: code });
        return "error" as const;
      } finally {
        span.setAttributes({
          "koinos.cards.accounts": counts.accounts,
          "koinos.cards.bills": counts.bills,
          "koinos.cards.transactions": counts.transactions,
          "koinos.cards.deleted": counts.deleted,
          "koinos.cards.discarded": stats.discarded,
          "koinos.cards.requests": stats.requests,
          "koinos.cards.retries": stats.retries,
        });
      }
    }),
  );
  return outcome ?? "busy";
}

/** Todas as conexões, uma por vez (o cron): a falha de uma não impede a seguinte. */
export async function syncAllCardConnections(now: Date = new Date()): Promise<SyncOutcome[]> {
  const outcomes: SyncOutcome[] = [];
  for (const { portfolioId, itemId } of await listAllConnections()) {
    outcomes.push(await syncCardConnection(portfolioId, itemId, now));
  }
  return outcomes;
}

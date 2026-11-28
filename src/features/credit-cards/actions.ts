"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { ActionError, authActionClient } from "@/features/auth/server";
import { canRefresh } from "./domain/connection-state";
import { cardConnectionSchema, connectCardItemSchema } from "./schemas";
import { insertConnection, listConnections, removeConnection } from "./server/card-repo";
import { syncCardConnection } from "./server/card-sync";
import { pluggyConfigured } from "./server/pluggy-client";

// As escritas dos cartões (spec §7.4). A leitura da Pluggy é lenta, então roda depois da resposta
// (after); a tela mostra "Lendo…" pelo status da conexão.

const NOT_CONFIGURED = "A leitura dos cartões não está configurada no servidor.";

function readLater(portfolioId: string, itemId: string) {
  after(async () => {
    try {
      await syncCardConnection(portfolioId, itemId);
    } catch (error) {
      console.warn("[cartões]", error instanceof Error ? error.name : "erro");
    }
  });
}

/** Conecta um item do Meu Pluggy à carteira e faz a primeira leitura (12 meses). */
export const connectCardItemAction = authActionClient
  .metadata({ actionName: "connectCardItem" })
  .inputSchema(connectCardItemSchema)
  .action(async ({ parsedInput, ctx }) => {
    if (!pluggyConfigured()) throw new ActionError(NOT_CONFIGURED);
    const { portfolioId } = ctx.tenant;
    const created = await insertConnection(portfolioId, parsedInput.itemId);
    if (created === "exists") throw new ActionError("Esse item já está conectado.");
    readLater(portfolioId, parsedInput.itemId);
    refresh();
    return { ok: true as const };
  });

/** Lê de novo as conexões da carteira (cada uma, no máximo a cada 10 min). */
export const refreshCardItemsAction = authActionClient
  .metadata({ actionName: "refreshCardItems" })
  .action(async ({ ctx }) => {
    if (!pluggyConfigured()) throw new ActionError(NOT_CONFIGURED);
    const { portfolioId } = ctx.tenant;
    const now = new Date();
    const due = (await listConnections(portfolioId)).filter((conn) => canRefresh(conn, now));
    for (const conn of due) readLater(portfolioId, conn.itemId);
    refresh();
    return { count: due.length };
  });

/** Remove a conexão com as faturas e as transações dela. */
export const removeCardItemAction = authActionClient
  .metadata({ actionName: "removeCardItem" })
  .inputSchema(cardConnectionSchema)
  .action(async ({ parsedInput, ctx }) => {
    const removed = await removeConnection(ctx.tenant.portfolioId, parsedInput.id);
    if (!removed) throw new ActionError("Conexão não encontrada.");
    refresh();
    return { ok: true as const };
  });

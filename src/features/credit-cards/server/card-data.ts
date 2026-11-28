import "server-only";
import type { Tenant } from "@/features/auth/server";
import { listCardData } from "./card-repo";
import { pluggyConfigured } from "./pluggy-client";

// O que o fluxo de caixa lê dos cartões, sempre do banco: abrir a página nunca chama a Pluggy.

export function listCardDataOf(tenant: Tenant, since: Date) {
  return listCardData(tenant.portfolioId, since);
}

/** As duas variáveis da Pluggy estão no servidor. */
export function cardsEnabled(): boolean {
  return pluggyConfigured();
}

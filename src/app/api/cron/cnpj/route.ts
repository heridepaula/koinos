import { syncCnpjs } from "@/features/tax-report/server";
import { cronJob } from "../job";

export const maxDuration = 60;

/**
 * Sincroniza o CNPJ dos ativos pela CVM e o perfil das empresas pela usebolsai (semanal,
 * cron-job.org). Os ZIPs da CVM são grandes, por isso a rota é própria e não faz parte do cron
 * diário. Responde só contagens.
 */
export const GET = cronJob("cnpj", async () => {
  const { updated, fromBolsai, unmatched, profiles } = await syncCnpjs();
  return {
    updated,
    fromBolsai,
    unmatched: unmatched.length,
    profiles: profiles && { updated: profiles.updated, failed: profiles.failed },
  };
});

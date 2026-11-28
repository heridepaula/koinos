import { after } from "next/server";
import { countConnections, syncAllCardConnections } from "@/features/credit-cards/server";
import { cronJob } from "../job";

// A leitura roda depois da resposta: a Pluggy leva de 10 a 60 s por chamada, e o cron-job.org corta
// em 30 s. O resultado fica no status de cada conexão e no span cards.sync.
export const maxDuration = 300;

/** Lê as faturas e as compras dos cartões conectados (cron-job.org, quatro vezes por dia). */
export const GET = cronJob("cards", async () => {
  const connections = await countConnections();
  after(async () => {
    try {
      await syncAllCardConnections();
    } catch (error) {
      console.warn("[cartões]", error instanceof Error ? error.name : "erro");
    }
  });
  return { connections };
});

import "server-only";
import { env } from "@/shared/env";
import { geminiModelsWithQuota, generateWithChain } from "./gemini-chain";

/**
 * Uma resposta em JSON pela cadeia de modelos do free tier, para outras features (o agrupamento das
 * compras do fluxo de caixa). Nula sem `GEMINI_API_KEY`, sem cota, com falha em todos os modelos ou
 * com a resposta cortada. Quem chama decide o que vai no prompt e valida a resposta.
 */
export async function generateGeminiJson(input: {
  prompt: string;
  schema: object;
  /** O nome que aparece nos avisos do log (nunca o conteúdo). */
  label: string;
  /** Até quando pode começar uma chamada (epoch ms). */
  deadline: number;
  maxOutputTokens?: number;
  now?: Date;
}): Promise<{ text: string; model: string } | null> {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const now = input.now ?? new Date();
  const models = await geminiModelsWithQuota(now);
  if (models.length === 0) return null;
  const { result } = await generateWithChain(
    apiKey,
    models,
    input.prompt,
    {
      temperature: 0.1,
      maxOutputTokens: input.maxOutputTokens ?? 4096,
      responseMimeType: "application/json",
      responseJsonSchema: input.schema,
      timeoutMs: 25_000,
    },
    now,
    input.label,
    input.deadline,
  );
  if (!result || result.finishReason === "MAX_TOKENS") return null;
  return { text: result.text, model: result.model };
}

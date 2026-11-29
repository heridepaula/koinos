import "server-only";
import { listCardDescriptions, listConnectedPortfolios } from "@/features/credit-cards/server";
import { generateGeminiJson } from "@/features/market-data/server";
import { withSpan } from "@/shared/lib/tracing";
import {
  buildGroupingPrompt,
  groupingCandidates,
  groupingSchema,
  groupMemberships,
  parseGrouping,
} from "../domain/merchant-group-prompt";
import { groupBook, knownGroups, merchantCounts } from "../domain/merchant-groups";
import {
  listMerchantGroupRules,
  saveGeminiGroupAnswers,
  saveGeminiGroupChecks,
} from "./cash-flow-repo";

// O Gemini depois de cada leitura dos cartões (spec cartões §14.3, pedido do dono de 2026-11-28):
// só quando sobra nome que o agrupamento automático não resolveu, ou grupo formado ainda não
// conferido. Vão só os nomes das lojas do cartão; nada de valor, data, cidade ou Pix. O span leva
// só contagens.

/** A janela das lojas: os mesmos 12 meses que a primeira leitura da Pluggy guarda. */
const WINDOW_DAYS = 366;
/** Quanto as chamadas podem durar dentro do `after()` do cron (maxDuration 300 s). */
const BUDGET_MS = 90_000;

export type MerchantGroupRun = {
  portfolios: number;
  calls: number;
  asked: number;
  checked: number;
  suggestions: number;
  divergences: number;
};

export function suggestMerchantGroups(now: Date = new Date()): Promise<MerchantGroupRun> {
  return withSpan("cash_flow.merchant_groups", {}, async (span) => {
    const run: MerchantGroupRun = {
      portfolios: 0,
      calls: 0,
      asked: 0,
      checked: 0,
      suggestions: 0,
      divergences: 0,
    };
    const deadline = Date.now() + BUDGET_MS;
    const since = new Date(now.getTime() - WINDOW_DAYS * 86_400_000);
    for (const portfolioId of await listConnectedPortfolios()) {
      run.portfolios += 1;
      const [descriptions, rules] = await Promise.all([
        listCardDescriptions(portfolioId, since),
        listMerchantGroupRules(portfolioId),
      ]);
      const counts = merchantCounts(descriptions);
      const book = groupBook(rules);
      const names = groupingCandidates({ counts, rules });
      const checks = groupMemberships({ counts, rules, book });
      // Tudo resolvido e conferido: nenhuma chamada.
      if (names.length === 0 && checks.length === 0) continue;
      const prompt = buildGroupingPrompt({
        names,
        checks,
        groups: knownGroups(counts, book),
        rules,
        book,
      });
      run.calls += 1;
      const out = await generateGeminiJson({
        prompt,
        schema: groupingSchema,
        label: "agrupamento",
        deadline,
        now,
      });
      if (!out) continue;
      const parsed = parseGrouping(out.text, names, book, checks);
      if (!parsed) {
        console.warn(`[agrupamento] resposta recusada pela validação (${out.model})`);
        continue;
      }
      run.asked += parsed.answers.length;
      run.suggestions += await saveGeminiGroupAnswers(portfolioId, parsed.answers);
      await saveGeminiGroupChecks(portfolioId, checks, parsed.divergences);
      run.checked += checks.length;
      run.divergences += parsed.divergences.length;
    }
    span.setAttributes({
      "koinos.merchant_groups.portfolios": run.portfolios,
      "koinos.merchant_groups.calls": run.calls,
      "koinos.merchant_groups.asked": run.asked,
      "koinos.merchant_groups.checked": run.checked,
      "koinos.merchant_groups.suggestions": run.suggestions,
      "koinos.merchant_groups.divergences": run.divergences,
    });
    return run;
  });
}

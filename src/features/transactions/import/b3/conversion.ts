// Origem de uma conversão (incorporação ou troca de ticker): spec importacao-b3 §5.4 e
// 2026-11-27-incorporacao-sem-resgate-design.md.

/** Um FII que pode ter virado o destino: tem posição e nada depois da data. */
export type ConversionCandidate = {
  ticker: string;
  /** Posição na data da conversão. */
  quantity: number;
  /**
   * O sinal mais forte: a B3 mandou uma "Atualização" do próprio FII no mesmo dia. Na incorporação
   * do SNFF11 no SNME11 (23/11/2026), foram as duas únicas "Atualização" do extrato.
   */
  sameDay: boolean;
  /** Sinal forte: fora do catálogo ou com Resgate em até 30 dias (a regra de antes). */
  strong: boolean;
  /** Nome do produto no extrato (o texto depois de " - "), quando houver. */
  name: string | null;
  /** Subtipo no catálogo da brapi (`fii`, `fi-agro`…), quando houver. */
  subType: string | null;
};

export type ConversionDestination = {
  quantity: number;
  name: string | null;
  subType: string | null;
};

// Palavras que todo nome de fundo tem: não dizem nada sobre o gestor.
const GENERIC_WORDS = new Set(
  (
    "FII FIAGRO FUNDO FUNDOS FDO FD DE DO DA DOS DAS E EM INVESTIMENTO INVESTIMENTOS INVEST INV " +
    "IMOBILIARIO IMOBILIARIOS IMOB RESPONSABILIDADE LIMITADA RL RESP COTAS FIC FI SA LTDA"
  ).split(" "),
);

function significantTokens(name: string | null): Set<string> {
  if (!name) return new Set();
  const normalized = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ");
  return new Set(normalized.split(" ").filter((t) => t.length >= 2 && !GENERIC_WORDS.has(t)));
}

/** Quantas palavras significativas (sem as genéricas de fundo) os dois nomes têm em comum. */
export function productNameScore(a: string | null, b: string | null): number {
  const left = significantTokens(a);
  let score = 0;
  for (const token of significantTokens(b)) if (left.has(token)) score++;
  return score;
}

/**
 * Ordena os candidatos e escolhe a sugestão, em três faixas:
 *
 * 1. "Atualização" do próprio FII no mesmo dia (`sameDay`): sozinho nessa faixa, é a sugestão; com
 *    outros, decidem o nome e o subtipo, como na faixa 3.
 * 2. Sinal forte (fora do catálogo ou Resgate): a regra de antes, pela quantidade mais próxima, e o
 *    primeiro é a sugestão.
 * 3. O resto, pelo nome em comum com o destino (o gestor), depois pelo mesmo subtipo no catálogo,
 *    depois pela quantidade. Só há sugestão quando o primeiro tem algo do nome em comum e vence o
 *    segundo nesses dois critérios; senão, o dono escolhe na lista.
 */
export function rankConversionSources(
  destination: ConversionDestination,
  candidates: readonly ConversionCandidate[],
): { candidates: string[]; suggestion: string | null } {
  const scored = candidates.map((candidate) => ({
    candidate,
    tier: candidate.sameDay ? 0 : candidate.strong ? 1 : 2,
    name: productNameScore(destination.name, candidate.name),
    sameType:
      destination.subType !== null &&
      candidate.subType !== null &&
      destination.subType.toLowerCase() === candidate.subType.toLowerCase()
        ? 1
        : 0,
    distance: Math.abs(candidate.quantity - destination.quantity),
  }));
  scored.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.tier !== 1) {
      if (a.name !== b.name) return b.name - a.name;
      if (a.sameType !== b.sameType) return b.sameType - a.sameType;
    }
    return a.distance - b.distance || a.candidate.ticker.localeCompare(b.candidate.ticker);
  });

  const [best, second] = scored;
  if (!best) return { candidates: [], suggestion: null };
  // O rival é o segundo da mesma faixa: um da faixa de baixo nunca tira a sugestão.
  const rival = second && second.tier === best.tier ? second : undefined;
  const winsByName =
    best.name >= 1 &&
    (!rival ||
      best.name > rival.name ||
      (best.name === rival.name && best.sameType > rival.sameType));
  const suggests = best.tier === 0 ? !rival || winsByName : best.tier === 1 || winsByName;
  return {
    candidates: scored.map((item) => item.candidate.ticker),
    suggestion: suggests ? best.candidate.ticker : null,
  };
}

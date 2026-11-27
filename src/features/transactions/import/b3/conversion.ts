// Origem de uma conversão (incorporação ou troca de ticker): spec importacao-b3 §5.4 e
// 2026-11-27-incorporacao-sem-resgate-design.md.

/** Um FII que pode ter virado o destino: tem posição, nada depois da data e nenhum saldo confirmado no dia. */
export type ConversionCandidate = {
  ticker: string;
  /** Posição na data da conversão. */
  quantity: number;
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
 * Ordena os candidatos e escolhe a sugestão.
 *
 * - Com sinal forte (fora do catálogo ou Resgate), vale a regra de antes: os fortes primeiro, pela
 *   quantidade mais próxima, e o primeiro é a sugestão.
 * - Sem nenhum forte, os candidatos seguem pelo nome em comum com o destino (o gestor), depois pelo
 *   mesmo subtipo no catálogo, depois pela quantidade. Só há sugestão quando o primeiro tem algo do
 *   nome em comum e vence o segundo nesses dois critérios; senão, o dono escolhe na lista.
 */
export function rankConversionSources(
  destination: ConversionDestination,
  candidates: readonly ConversionCandidate[],
): { candidates: string[]; suggestion: string | null } {
  const scored = candidates.map((candidate) => ({
    candidate,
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
    if (a.candidate.strong !== b.candidate.strong) return a.candidate.strong ? -1 : 1;
    if (!a.candidate.strong) {
      if (a.name !== b.name) return b.name - a.name;
      if (a.sameType !== b.sameType) return b.sameType - a.sameType;
    }
    return a.distance - b.distance || a.candidate.ticker.localeCompare(b.candidate.ticker);
  });

  const [best, second] = scored;
  let suggestion: string | null = null;
  if (best?.candidate.strong) suggestion = best.candidate.ticker;
  else if (best && best.name >= 1) {
    const beats =
      !second ||
      best.name > second.name ||
      (best.name === second.name && best.sameType > second.sameType);
    if (beats) suggestion = best.candidate.ticker;
  }
  return { candidates: scored.map((item) => item.candidate.ticker), suggestion };
}

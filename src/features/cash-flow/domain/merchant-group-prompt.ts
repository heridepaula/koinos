import { normalizeName } from "./categories";
import {
  brandOf,
  GROUP_LABEL_MAX,
  groupOfBase,
  titleOf,
  type GroupBook,
  type MerchantGroupRule,
} from "./merchant-groups";

// O Gemini sugere grupos para os nomes de loja que a lista de marcas e as decisões do dono não
// resolvem (spec cartões §14.3, escolha do dono de 2026-11-28: plano gratuito, só os nomes). Vão só
// os nomes das lojas do cartão: nenhum valor, data, cidade, cartão ou Pix. O que ele responde é
// sugestão: o dono aceita ou recusa, e essas decisões voltam como exemplos na próxima chamada.
// Na mesma chamada, ele confere os grupos que o Koinos formou sozinho (a lista de marcas): um nome
// que não seja do grupo vira divergência, e a tela avisa o dono (pedido de 2026-11-28).

/** Quantos nomes cabem numa chamada. */
export const GROUPING_BATCH = 40;
/** Quantas decisões do dono vão como exemplo. */
export const GROUPING_EXAMPLES = 40;

/** Quantos nomes de grupos formados vão para conferência numa chamada. */
export const CHECK_BATCH = 60;

/** Um nome com 3 dígitos seguidos (CPF, CNPJ, telefone) nunca vai ao Gemini. */
const HAS_DOCUMENT = /\d{3}/;

/**
 * Os nomes para perguntar: sem marca, sem decisão do dono, nunca perguntados (qualquer regra do
 * nome conta), sem número de documento, os mais frequentes primeiro.
 */
export function groupingCandidates(input: {
  counts: ReadonlyMap<string, number>;
  rules: readonly MerchantGroupRule[];
}): string[] {
  const known = new Set(input.rules.map((rule) => rule.name));
  return [...input.counts]
    .filter(([name]) => name.length >= 3 && !HAS_DOCUMENT.test(name))
    .filter(([name]) => !known.has(name) && brandOf(name) === null)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, GROUPING_BATCH)
    .map(([name]) => name);
}

export type GroupMembership = { name: string; label: string };

/**
 * Os nomes que o Koinos pôs num grupo sozinho (a lista de marcas), para o Gemini conferir: fora o
 * que o dono decidiu e o que já foi conferido nesse mesmo grupo.
 */
export function groupMemberships(input: {
  counts: ReadonlyMap<string, number>;
  rules: readonly MerchantGroupRule[];
  book: GroupBook;
}): GroupMembership[] {
  const checked = new Set(
    input.rules
      .filter((rule) => rule.status === "CHECKED" || rule.status === "FLAGGED")
      .map((rule) => `${rule.name}→${normalizeName(rule.label)}`),
  );
  return [...input.counts]
    .filter(([name]) => !HAS_DOCUMENT.test(name) && !input.book.joins.has(name))
    .map(([name, count]) => ({ name, count, group: groupOfBase(name, input.book) }))
    .filter(({ name, group }) => normalizeName(titleOf(name)) !== group.key)
    .filter(({ name, group }) => !checked.has(`${name}→${group.key}`))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, CHECK_BATCH)
    .map(({ name, group }) => ({ name, label: group.label }));
}

export function buildGroupingPrompt(input: {
  names: readonly string[];
  /** Os grupos formados pelo Koinos, para conferir. */
  checks?: readonly GroupMembership[];
  /** Os grupos que já existem (marcas e grupos do dono). */
  groups: readonly string[];
  rules: readonly MerchantGroupRule[];
  book: GroupBook;
}): string {
  const examples = input.rules
    .filter(
      (rule) =>
        !rule.name.startsWith("=") && (rule.status === "ACCEPTED" || rule.status === "DECLINED"),
    )
    .slice(-GROUPING_EXAMPLES)
    .map((rule) =>
      rule.status === "ACCEPTED"
        ? `- "${rule.name}" pertence ao grupo "${rule.label}" (confirmado pelo dono)`
        : `- "${rule.name}" NÃO pertence ao grupo "${rule.label}" (recusado pelo dono)`,
    );
  return [
    "Você organiza a fatura de cartão de crédito de uma pessoa no Brasil. Cada nome abaixo é o",
    "estabelecimento como o banco escreve: em maiúsculas, sem acento, às vezes cortado em 22 letras.",
    "Para cada nome, diga a qual grupo ele pertence, para as compras do mesmo lugar ficarem juntas.",
    "",
    "Regras:",
    "1. Junte só o que é o mesmo estabelecimento, a mesma rede ou o mesmo aplicativo (ex.: as lojas",
    "   de uma rede de farmácias, os pedidos de um app de entrega).",
    "2. Use um grupo existente quando o nome pertencer a ele; escreva o nome do grupo igual à lista.",
    "3. Um grupo novo só quando dois ou mais nomes da lista forem do mesmo lugar; dê a ele um nome",
    `   curto e legível em português (até ${GROUP_LABEL_MAX} letras, com acentos, sem números de loja).`,
    "4. Na dúvida, ou se o nome for de uma pessoa ou de uma loja sem par, responda grupo null.",
    "5. Não invente nomes: responda exatamente os nomes da lista, cada um uma vez.",
    '6. Confira também os grupos já formados: em "divergencias", liste só os nomes que NÃO são',
    "   do grupo indicado, com um motivo curto em português. Os que estão certos não entram.",
    "",
    "<dados>",
    "Grupos que já existem:",
    ...(input.groups.length > 0 ? input.groups.map((group) => `- ${group}`) : ["- (nenhum)"]),
    "",
    "Decisões anteriores do dono (siga o mesmo critério):",
    ...(examples.length > 0 ? examples : ["- (nenhuma ainda)"]),
    "",
    "Nomes para agrupar:",
    ...(input.names.length > 0 ? input.names.map((name) => `- ${name}`) : ["- (nenhum)"]),
    "",
    "Grupos já formados para conferir (nome → grupo):",
    ...((input.checks ?? []).length > 0
      ? (input.checks ?? []).map((check) => `- ${check.name} → ${check.label}`)
      : ["- (nenhum)"]),
    "</dados>",
  ].join("\n");
}

/** O JSON da resposta (`responseJsonSchema`). */
export const groupingSchema = {
  type: "object",
  properties: {
    grupos: {
      type: "array",
      items: {
        type: "object",
        properties: {
          nome: { type: "string" },
          grupo: { type: ["string", "null"] },
        },
        required: ["nome", "grupo"],
      },
    },
    divergencias: {
      type: "array",
      items: {
        type: "object",
        properties: {
          nome: { type: "string" },
          grupo: { type: "string" },
          motivo: { type: "string" },
        },
        required: ["nome", "grupo", "motivo"],
      },
    },
  },
  required: ["grupos", "divergencias"],
} as const;

export type GroupingAnswer = { name: string; label: string | null };
export type GroupDivergence = { name: string; label: string; reason: string };

/** O motivo de uma divergência cabe no alerta. */
export const REASON_MAX = 200;

/**
 * A resposta validada: só os nomes perguntados, cada um uma vez; um grupo vazio, longo demais, só
 * com números ou igual ao próprio nome vira null (sozinho). Nula quando o JSON não serve.
 */
export function parseGrouping(
  text: string,
  asked: readonly string[],
  book: GroupBook,
  checks: readonly GroupMembership[] = [],
): { answers: GroupingAnswer[]; divergences: GroupDivergence[] } | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const rows = (data as { grupos?: unknown })?.grupos;
  if (!Array.isArray(rows)) return null;
  const wanted = new Set(asked);
  const seen = new Set<string>();
  const out: GroupingAnswer[] = [];
  for (const row of rows) {
    const name = typeof row?.nome === "string" ? row.nome.trim() : "";
    if (!wanted.has(name) || seen.has(name)) continue;
    seen.add(name);
    const raw = typeof row.grupo === "string" ? row.grupo.trim().replace(/\s+/g, " ") : "";
    const usable =
      raw.length > 0 &&
      raw.length <= GROUP_LABEL_MAX &&
      /\p{L}/u.test(raw) &&
      normalizeName(raw) !== groupOfBase(name, book).key;
    out.push({ name, label: usable ? raw : null });
  }
  // Só o que foi mandado conferir, no grupo em que estava; o motivo cortado no limite.
  const checking = new Map(checks.map((check) => [check.name, check.label]));
  const flagged = new Set<string>();
  const divergences: GroupDivergence[] = [];
  const rawDivergences = (data as { divergencias?: unknown }).divergencias;
  for (const row of Array.isArray(rawDivergences) ? rawDivergences : []) {
    const name = typeof row?.nome === "string" ? row.nome.trim() : "";
    const label = checking.get(name);
    if (label === undefined || flagged.has(name)) continue;
    if (typeof row.grupo !== "string" || normalizeName(row.grupo) !== normalizeName(label))
      continue;
    flagged.add(name);
    const reason = typeof row.motivo === "string" ? row.motivo.trim().replace(/\s+/g, " ") : "";
    divergences.push({ name, label, reason: reason.slice(0, REASON_MAX) });
  }
  return { answers: out, divergences };
}

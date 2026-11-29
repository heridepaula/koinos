import { normalizeName } from "./categories";

// O agrupamento das compras do cartão por estabelecimento (spec cartões §14): uma linha por loja
// com o total, que abre as compras. A chave sai da descrição, na hora (nunca do `merchantKey`
// guardado, que ficou com a regra antiga nos meses que a Pluggy não devolve mais), e passa por
// três camadas: o nome limpo, a lista de marcas e as decisões do dono (que também guardam as
// sugestões do Gemini e as recusas). Só o cartão: a conta corrente já agrupa pelo recebedor.

export type MerchantGroupStatus =
  "ACCEPTED" | "PENDING" | "DECLINED" | "ALONE" | "CHECKED" | "FLAGGED";
export type MerchantGroupSource = "OWNER" | "SIMILAR" | "GEMINI";

/**
 * Uma decisão sobre um nome: ACCEPTED junta o nome ao grupo `label` (do dono); PENDING é uma
 * sugestão do Gemini à espera; DECLINED é uma junção recusada; ALONE é um nome que o Gemini já viu
 * e deixou sozinho (para não ser perguntado de novo). Na validação dos grupos já formados, CHECKED
 * é um nome que o Gemini confirmou no grupo `label` e FLAGGED, um que ele acha que não é de lá
 * (com o motivo): o alerta do dono. Um `name` que começa com "=" renomeia um grupo.
 */
export type MerchantGroupRule = {
  name: string;
  label: string;
  status: MerchantGroupStatus;
  source: MerchantGroupSource;
  /** O motivo da divergência (FLAGGED), escrito pelo Gemini. */
  reason?: string | null;
};

/** Intermediários de pagamento: a loja é o que vem depois deles ("MP  LUCIDIO"). */
const PROCESSORS = new Set(["MP", "EC", "DL", "EBN", "JIM.COM", "PAG", "PAGSEGURO", "SUMUP", "ZP"]);

/** As marcas que aparecem com vários nomes nas faturas do dono (análise de 2026-11-28). */
const BRANDS: readonly (readonly [RegExp, string])[] = [
  [/UBERRIDES|^UBER\b/, "Uber"],
  [/^99FOOD/, "99Food"],
  [/^99APP\b|^99\b/, "99"],
  [/^IFD\b|^IFOOD/, "iFood"],
  [/^KEETA|^KEE\b/, "Keeta"],
  [/MERCADOLIVRE|^MERCADO MERCADOLIVRE|^MELIMAIS/, "Mercado Livre"],
  [/SHEIN/, "Shein"],
  [/^SHOPEE/, "Shopee"],
  [/TIKTOK/, "TikTok Shop"],
  [/^ALIEXPRESS/, "AliExpress"],
  [/LOTERIA/, "Lotérica"],
  [/^SWIFT\b/, "Swift"],
  [/^DROGASIL/, "Drogasil"],
  [/POSTO METROPOLIT/, "Posto Metropolitano"],
  [/^AMAZON PRIME/, "Amazon Prime"],
  [/^AMAZON/, "Amazon"],
  [/^GOOGLE YOUTUBE/, "YouTube Premium"],
  [/^ASSAI\b/, "Assaí"],
  [/RENNER/, "Renner"],
  [/^CARREFOUR/, "Carrefour"],
  [/^CONTA VIVO|^VIVO\b/, "Vivo"],
  [/^BILHUNICO/, "Bilhete Único"],
  [/^RECARGA CELULAR/, "Recarga de celular"],
];

/** O nome de um grupo cabe numa linha; o mesmo limite das categorias. */
export const GROUP_LABEL_MAX = 40;

const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

/**
 * O nome da loja, maiúsculo e sem acento. As maquininhas mandam 22 letras de nome e depois a
 * cidade e o país ("SWIFT PARQUE DO CARMO  SAO PAULO     BRA"): o corte pelas 22 letras pega o
 * nome mesmo quando ele encosta na cidade, o que o corte por dois espaços não pegava ("DL
 * UBERRIDES SAO PAULO"). Depois sai o intermediário, o CNPJ na frente e o número da loja.
 */
export function merchantBase(description: string): string {
  const text = plain(description).trim();
  const field = text.length >= 36 && /\s[A-Z]{2,3}$/.test(text) ? text.slice(0, 22) : text;
  const parts = field
    .trim()
    .split(/\s{2,}/)
    .filter(Boolean);
  let name = parts[0] ?? "";
  if (parts.length >= 2) name = PROCESSORS.has(parts[0]!) ? parts[1]! : parts[0]!;
  // "EC      MP MELIMAIS": um intermediário dentro do outro.
  for (let round = 0; round < 2; round += 1) {
    const [head = "", ...rest] = name.split(" ");
    if (PROCESSORS.has(head) && rest.length > 0) name = rest.join(" ");
  }
  return name
    .replace(/^[\d.\-/]+\s+/, "")
    .replace(/\s+(LJ|FL|LOJA|FIL)\s*\d+\w*$/, "")
    .replace(/[\d\s.,;:/\\#*-]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A marca da lista, ou nula. */
export function brandOf(base: string): string | null {
  for (const [pattern, label] of BRANDS) if (pattern.test(base)) return label;
  return null;
}

const LOWER = new Set(["E", "DE", "DA", "DO", "DAS", "DOS"]);

/** "JADI PERFUMARIA E COSM" → "Jadi Perfumaria e Cosm". */
export function titleOf(base: string): string {
  if (base === "") return "Sem nome";
  return base
    .split(" ")
    .map((word, index) =>
      index > 0 && LOWER.has(word)
        ? word.toLowerCase()
        : word.charAt(0) + word.slice(1).toLowerCase(),
    )
    .join(" ");
}

/** A chave de uma renomeação de grupo: "=" + o nome antigo normalizado. */
export const renameName = (label: string) => `=${normalizeName(label)}`;

export type GroupBook = {
  joins: ReadonlyMap<string, string>;
  renames: ReadonlyMap<string, string>;
};

/** As decisões aceitas, prontas para consulta. A mais nova vence (a lista vem da mais velha). */
export function groupBook(
  rules: readonly Pick<MerchantGroupRule, "name" | "label" | "status">[],
): GroupBook {
  const joins = new Map<string, string>();
  const renames = new Map<string, string>();
  for (const rule of rules) {
    if (rule.status !== "ACCEPTED") continue;
    if (rule.name.startsWith("=")) renames.set(rule.name, rule.label);
    else joins.set(rule.name, rule.label);
  }
  return { joins, renames };
}

export const EMPTY_BOOK: GroupBook = { joins: new Map(), renames: new Map() };

export type MerchantGroup = {
  /** O nome limpo da loja (a chave das decisões). */
  base: string;
  label: string;
  /** Para juntar: o rótulo normalizado. */
  key: string;
};

/** O grupo de uma loja já limpa: a decisão do dono, a marca ou o próprio nome. */
export function groupOfBase(base: string, book: GroupBook): MerchantGroup {
  const label = book.joins.get(base) ?? brandOf(base) ?? titleOf(base);
  const renamed = book.renames.get(renameName(label)) ?? label;
  return { base, label: renamed, key: normalizeName(renamed) };
}

/** O grupo de uma compra do cartão. */
export function merchantGroup(description: string, book: GroupBook = EMPTY_BOOK): MerchantGroup {
  return groupOfBase(merchantBase(description), book);
}

/** Quantas compras cada loja teve, pelas descrições do cartão. */
export function merchantCounts(descriptions: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const description of descriptions) {
    const base = merchantBase(description);
    if (base !== "") counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  return counts;
}

/** Os grupos que já existem entre as lojas: as marcas e as junções, o que não é o próprio nome. */
export function knownGroups(counts: ReadonlyMap<string, number>, book: GroupBook): string[] {
  const labels = new Set<string>();
  for (const name of counts.keys()) {
    const group = groupOfBase(name, book);
    if (group.key !== normalizeName(titleOf(name))) labels.add(group.label);
  }
  return [...labels].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export type MerchantSuggestion = {
  /** A loja que entraria no grupo. */
  name: string;
  /** O nome dela hoje, para mostrar. */
  current: string;
  /** O grupo em que entraria. */
  label: string;
  source: "SIMILAR" | "GEMINI";
};

const glued = (text: string) => text.replace(/\s+/g, "");

/**
 * Dois nomes da mesma loja, pelo jeito certo: o mesmo nome sem os espaços ou cortado no fim
 * ("JELIBEAUTYSTU" e "JELIBEAUTYSTUDIO"), ou as palavras de um todas no outro, em qualquer ordem,
 * com a última podendo estar cortada ("ABDALLAH FRUTAS" e "FRUTAS ABDALLAH", "LINCON" e "LINCON
 * FRUTAS"). Uma comparação mais solta errava metade ("COMERCIODEGAS" com "COMERCIO DE PASTEIS").
 */
export function sameMerchant(a: string, b: string): boolean {
  if (a === b) return false;
  const [ga, gb] = [glued(a), glued(b)];
  const [shortGlued, longGlued] = ga.length <= gb.length ? [ga, gb] : [gb, ga];
  if (shortGlued.length >= 8 && longGlued.startsWith(shortGlued)) return true;
  const [wa, wb] = [a.split(" "), b.split(" ")];
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  if (!short.some((word) => word.length >= 5)) return false;
  return short.every(
    (word, index) =>
      long.includes(word) ||
      (index === short.length - 1 &&
        word.length >= 5 &&
        long.some((other) => other.startsWith(word))),
  );
}

/**
 * As sugestões para o dono validar: as do Gemini à espera e os nomes parecidos (`sameMerchant`),
 * sem o que ele já decidiu. A loja com menos compras entra no grupo da que tem mais.
 */
export function groupSuggestions(input: {
  /** As lojas do cartão, com quantas compras cada uma teve. */
  counts: ReadonlyMap<string, number>;
  rules: readonly MerchantGroupRule[];
  book: GroupBook;
}): MerchantSuggestion[] {
  const { counts, rules, book } = input;
  const declined = new Set(
    rules
      .filter((rule) => rule.status === "DECLINED")
      .map((rule) => `${rule.name}→${normalizeName(rule.label)}`),
  );
  const decided = (name: string, label: string) =>
    declined.has(`${name}→${normalizeName(label)}`) || book.joins.has(name);
  const out = new Map<string, MerchantSuggestion>();
  const add = (name: string, label: string, source: MerchantSuggestion["source"]) => {
    const current = groupOfBase(name, book);
    if (current.key === normalizeName(label) || decided(name, label) || out.has(name)) return;
    out.set(name, { name, current: current.label, label, source });
  };
  for (const rule of rules) {
    if (rule.status === "PENDING" && counts.has(rule.name)) add(rule.name, rule.label, "GEMINI");
  }
  const names = [...counts.keys()].sort();
  for (let i = 0; i < names.length; i += 1) {
    for (let j = i + 1; j < names.length; j += 1) {
      const [a, b] = [names[i]!, names[j]!];
      if (!sameMerchant(a, b)) continue;
      const [ga, gb] = [groupOfBase(a, book), groupOfBase(b, book)];
      if (ga.key === gb.key) continue;
      const [from, into] = (counts.get(a) ?? 0) < (counts.get(b) ?? 0) ? [a, gb] : [b, ga];
      add(from, into.label, "SIMILAR");
    }
  }
  return [...out.values()].sort((x, y) => x.label.localeCompare(y.label, "pt-BR"));
}

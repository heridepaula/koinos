// Perfil da empresa pela usebolsai (`GET /companies/{ticker}`, plano gratuito desde nov/2026):
// CNPJ e razão social para o relatório de IR, e a descrição das atividades (texto do FCA da CVM)
// para o prompt da tese e da leitura da semana. Puro: sem rede nem banco.

export type CompanyProfile = {
  /** Como a API mandou ("33.000.167/0001-01"); o relatório de IR confere os dígitos. */
  cnpj: string | null;
  legalName: string | null;
  tradeName: string | null;
  description: string | null;
};

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/** A resposta de `/companies/{ticker}`; null quando não é um objeto. */
export function parseBolsaiCompany(json: unknown): CompanyProfile | null {
  if (!json || typeof json !== "object") return null;
  const data = json as Record<string, unknown>;
  return {
    cnpj: text(data.cnpj),
    legalName: text(data.corporate_name),
    tradeName: text(data.trade_name),
    description: text(data.description),
  };
}

export const COMPANY_ACTIVITY = {
  /** Tamanho máximo do resumo que vai ao prompt. */
  maxLength: 220,
  /** Menos que isso não diz o que a empresa faz. */
  minLength: 25,
} as const;

const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Regex que acha o nome sem caixa nem acento, com "a"/"o" antes, como palavra inteira. */
function nameMatcher(name: string): RegExp | null {
  const words = fold(name)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  if (words.length === 0 || words.join("").length < 3) return null;
  return new RegExp(
    `\\b(?:(?:a|o|as|os)\\s+)?${words.map(escapeRegExp).join("[^a-z0-9]*")}\\b`,
    "g",
  );
}

/**
 * O que a empresa faz, para o prompt (spec 2026-11-16-relatorio-ir-design.md §4 e
 * 2026-11-13-tese-do-ativo-design.md): a primeira frase da descrição sem número (os prompts aceitam
 * só os números dos dados), o nome da empresa e o ticker trocados por "a empresa" (o prompt não
 * nomeia o ativo) e cortada em `maxLength` numa palavra. Null sem frase útil.
 */
export function companyActivity(
  description: string | null,
  names: readonly (string | null)[],
): string | null {
  if (!description) return null;
  const sentences = description
    .replace(/\s+/g, " ")
    // "S.A." e "Ltda." não terminam frase.
    .replace(/\bS\.\s?A\./g, "SA")
    .replace(/\bLtda\./gi, "Ltda")
    .split(/(?<=[.;!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/\d/.test(s));
  const matchers = names.flatMap((name) => {
    const re = name ? nameMatcher(name) : null;
    return re ? [re] : [];
  });
  for (const sentence of sentences) {
    // Troca no texto "dobrado" (sem acento) e aplica as posições no original, que tem o mesmo tamanho
    // quando a NFD de cada letra cabe num caractere (o caso do português).
    let out = sentence;
    for (const re of matchers) {
      const folded = fold(out);
      if (folded.length !== out.length) break;
      let result = "";
      let last = 0;
      for (const match of folded.matchAll(re)) {
        result += out.slice(last, match.index) + "a empresa";
        last = match.index + match[0].length;
      }
      out = result + out.slice(last);
    }
    out = out
      .replace(/\b(a empresa)(\s+a empresa)+\b/gi, "$1")
      .replace(/\s+/g, " ")
      .replace(/[\s.;!?]+$/, "")
      .replace(/^[\s\-–—:,]+/, "")
      .trim();
    // Texto todo em maiúsculas ("EMPRESA DE DESENVOLVIMENTO AGROPECUARIO") vira frase normal.
    if (!/\p{Ll}/u.test(out)) out = out.toLowerCase();
    if (out.length < COMPANY_ACTIVITY.minLength) continue;
    if (out.length > COMPANY_ACTIVITY.maxLength) {
      const cut = out.slice(0, COMPANY_ACTIVITY.maxLength);
      out = cut
        .slice(0, Math.max(cut.lastIndexOf(" "), COMPANY_ACTIVITY.minLength))
        .replace(/[,;:\s]+$/, "");
    }
    return out.charAt(0).toUpperCase() + out.slice(1);
  }
  return null;
}

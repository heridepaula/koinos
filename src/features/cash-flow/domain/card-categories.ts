import type { CardTransaction } from "@/features/credit-cards";
import type { CategoryDef } from "./types";

// A categoria do fluxo de caixa de cada compra do cartão (spec cartões §6.2): a correção do dono
// para a compra, a regra dele para o estabelecimento, o mapa da Pluggy e, por fim, Outros gastos.

/** A Pluggy pelo categoryId (o exato, o pai XXXX0000 ou o XX000000) → a categoria do catálogo. */
export const PLUGGY_CATEGORY_MAP: Readonly<Record<string, string>> = {
  "01000000": "outros-gastos",
  "02000000": "outros-gastos",
  "03000000": "outros-gastos",
  "04000000": "outros-gastos",
  "05000000": "outros-gastos",
  "06000000": "outros-gastos",
  "07000000": "outros-gastos",
  "07010000": "internet-celular",
  "07010003": "assinaturas",
  "07020000": "educacao",
  "07030000": "academia-beleza",
  "07040000": "lazer",
  "08000000": "compras",
  "08030000": "pets",
  "08050000": "filhos",
  "09000000": "assinaturas",
  "09010000": "lazer",
  "10000000": "mercado",
  "11000000": "restaurantes",
  "12000000": "viagens",
  "13000000": "presentes-doacoes",
  "14000000": "lazer",
  "15000000": "impostos-seguros",
  "15030000": "outros-gastos",
  "16000000": "outros-gastos",
  "17000000": "moradia",
  "17020000": "contas-casa",
  "17030000": "compras",
  "17040000": "impostos-seguros",
  "18000000": "saude",
  "19000000": "transporte",
  "19050004": "impostos-seguros",
  "20000000": "impostos-seguros",
  "200300000": "plano-saude",
  "21000000": "lazer",
  "99999999": "outros-gastos",
};

const FALLBACK = "outros-gastos";
const UNDETAILED_CARD = "cartao";

export type CardRule = { scope: "TX" | "MERCHANT"; key: string; category: string };

/** Uma categoria que pode receber uma compra do cartão: saída de consumo, ativa, não "Cartão". */
export function isCardCategory(category: CategoryDef | undefined): boolean {
  return (
    category !== undefined &&
    category.direction === "OUT" &&
    (category.group === "essencial" || category.group === "estilo") &&
    !category.archived &&
    category.key !== UNDETAILED_CARD
  );
}

function mapped(categoryId: string | null): string {
  if (!categoryId) return FALLBACK;
  const candidates = [
    categoryId,
    `${categoryId.slice(0, 4)}0000`,
    `${categoryId.slice(0, 2)}000000`,
  ];
  for (const id of candidates) {
    const key = PLUGGY_CATEGORY_MAP[id];
    if (key) return key;
  }
  return FALLBACK;
}

export function cardCategoryOf(
  tx: Pick<CardTransaction, "id" | "merchantKey" | "categoryId">,
  rules: readonly CardRule[],
  categories: ReadonlyMap<string, CategoryDef>,
): string {
  const usable = (rule: CardRule | undefined) =>
    rule && isCardCategory(categories.get(rule.category)) ? rule.category : null;
  const own = usable(rules.find((rule) => rule.scope === "TX" && rule.key === tx.id));
  if (own) return own;
  const merchant =
    tx.merchantKey === ""
      ? null
      : usable(rules.find((rule) => rule.scope === "MERCHANT" && rule.key === tx.merchantKey));
  return merchant ?? mapped(tx.categoryId);
}

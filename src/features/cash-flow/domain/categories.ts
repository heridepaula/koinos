import { B3_DIVIDENDS, REQUIRED_CATEGORIES } from "./constants";
import type { CategoryIconKey } from "./icon-keys";
import type { CategoryDef, CategoryGroup, Direction } from "./types";

// O catálogo padrão (spec fluxo de caixa §6): as entradas e saídas mais comuns de quem tem renda PJ,
// família, escola e convênio. Fica no código e nunca é gravado; o dono esconde as que não usa.

type DefaultInput = {
  key: string;
  name: string;
  direction: Direction;
  group: CategoryGroup;
  icon: CategoryIconKey;
  fixed?: boolean;
  offsets?: string;
  help?: string;
};

const required = new Set<string>(REQUIRED_CATEGORIES);

const define = (input: DefaultInput): CategoryDef => ({
  key: input.key,
  name: input.name,
  direction: input.direction,
  group: input.group,
  icon: input.icon,
  fixed: input.fixed ?? false,
  offsets: input.offsets ?? null,
  required: required.has(input.key),
  custom: false,
  hidden: false,
  archived: false,
  help: input.help ?? null,
});

const income = (input: Omit<DefaultInput, "direction">) => define({ ...input, direction: "IN" });
const expense = (input: Omit<DefaultInput, "direction">) => define({ ...input, direction: "OUT" });

export const DEFAULT_CATEGORIES: readonly CategoryDef[] = [
  // §6.1 Entradas
  income({
    key: "salario-pj",
    name: "Salário PJ",
    group: "trabalho",
    icon: "briefcase",
    help: "Pró-labore e lucros que caem na conta, já líquidos.",
  }),
  income({
    key: "renda-extra",
    name: "Renda extra",
    group: "trabalho",
    icon: "laptop",
    help: "Freelas, consultorias, bônus.",
  }),
  income({
    key: "aluguel-recebido",
    name: "Aluguel recebido",
    group: "passiva",
    icon: "key-round",
    help: "Imóvel alugado.",
  }),
  income({
    key: "rendimentos",
    name: "Rendimentos fora da B3",
    group: "passiva",
    icon: "piggy-bank",
    help: "Juros de CDB, Tesouro e poupança que caíram na conta.",
  }),
  income({
    key: "reembolso-convenio",
    name: "Reembolso do convênio",
    group: "reembolso",
    icon: "stethoscope",
    offsets: "saude",
    help: "Consultas, exames e terapias pagos por fora. Abate o gasto de Farmácia e consultas.",
  }),
  income({ key: "restituicao-ir", name: "Restituição do IR", group: "eventual", icon: "landmark" }),
  income({
    key: "venda-bens",
    name: "Venda de bens",
    group: "eventual",
    icon: "tag",
    help: "Carro, celular, móveis usados.",
  }),
  income({
    key: "estornos",
    name: "Estornos e devoluções",
    group: "eventual",
    icon: "rotate-ccw",
    help: "Compra devolvida, estorno no cartão, conta dividida.",
  }),
  income({
    key: "presentes-recebidos",
    name: "Presentes recebidos",
    group: "eventual",
    icon: "gift",
  }),
  income({ key: "outras-entradas", name: "Outras entradas", group: "eventual", icon: "coins" }),
  income({
    key: "resgate-reserva",
    name: "Resgate da reserva",
    group: "reserva",
    icon: "umbrella",
    help: "Dinheiro que saiu da reserva de emergência para a conta.",
  }),
  // §6.2 Saídas
  expense({
    key: "reinvestimento",
    name: "Reinvestimento",
    group: "investimento",
    icon: "repeat",
    help: "Aportes na carteira (FIIs e ações).",
  }),
  expense({
    key: "outros-investimentos",
    name: "Outros investimentos",
    group: "investimento",
    icon: "vault",
    help: "Tesouro, CDB, previdência.",
  }),
  expense({
    key: "guardar-reserva",
    name: "Guardar na reserva",
    group: "reserva",
    icon: "umbrella",
    help: "Dinheiro que saiu da conta para a reserva de emergência.",
  }),
  expense({
    key: "moradia",
    name: "Moradia",
    group: "essencial",
    icon: "house",
    fixed: true,
    help: "Aluguel ou financiamento, condomínio.",
  }),
  expense({
    key: "contas-casa",
    name: "Água, luz e gás",
    group: "essencial",
    icon: "zap",
    fixed: true,
  }),
  expense({
    key: "internet-celular",
    name: "Internet e celular",
    group: "essencial",
    icon: "wifi",
    fixed: true,
  }),
  expense({
    key: "plano-saude",
    name: "Plano de saúde",
    group: "essencial",
    icon: "heart-pulse",
    fixed: true,
    help: "Mensalidade do convênio.",
  }),
  expense({
    key: "educacao",
    name: "Escola e educação",
    group: "essencial",
    icon: "graduation-cap",
    fixed: true,
    help: "Mensalidade, material, cursos.",
  }),
  expense({
    key: "impostos-seguros",
    name: "IPTU, IPVA e seguros",
    group: "essencial",
    icon: "scroll-text",
    fixed: true,
  }),
  expense({
    key: "mercado",
    name: "Mercado",
    group: "essencial",
    icon: "shopping-cart",
    help: "Supermercado, feira, padaria.",
  }),
  expense({
    key: "saude",
    name: "Farmácia e consultas",
    group: "essencial",
    icon: "pill",
    help: "Remédios, consultas, exames, dentista.",
  }),
  expense({
    key: "transporte",
    name: "Transporte",
    group: "essencial",
    icon: "car",
    help: "Combustível, app, estacionamento.",
  }),
  expense({
    key: "casa-servicos",
    name: "Casa e serviços",
    group: "essencial",
    icon: "wrench",
    help: "Diarista, reparos, manutenção.",
  }),
  expense({
    key: "filhos",
    name: "Filhos",
    group: "essencial",
    icon: "baby",
    help: "Atividades, roupas, mesada.",
  }),
  expense({
    key: "pets",
    name: "Pets",
    group: "essencial",
    icon: "paw-print",
    help: "Ração, veterinário.",
  }),
  expense({
    key: "restaurantes",
    name: "Restaurantes e delivery",
    group: "estilo",
    icon: "utensils-crossed",
  }),
  expense({
    key: "lazer",
    name: "Lazer e passeios",
    group: "estilo",
    icon: "ticket",
    help: "Cinema, shows, saídas.",
  }),
  expense({
    key: "viagens",
    name: "Viagens",
    group: "estilo",
    icon: "plane",
    help: "Passagens, hospedagem.",
  }),
  expense({
    key: "compras",
    name: "Compras",
    group: "estilo",
    icon: "shopping-bag",
    help: "Roupas, eletrônicos, casa.",
  }),
  expense({
    key: "assinaturas",
    name: "Assinaturas",
    group: "estilo",
    icon: "tv",
    fixed: true,
    help: "Streaming, apps.",
  }),
  expense({ key: "academia-beleza", name: "Academia e beleza", group: "estilo", icon: "dumbbell" }),
  expense({ key: "presentes-doacoes", name: "Presentes e doações", group: "estilo", icon: "gift" }),
  expense({
    key: "cartao",
    name: "Cartão sem detalhar",
    group: "estilo",
    icon: "credit-card",
    help: "Só se não lançar as compras uma a uma: senão a fatura conta duas vezes.",
  }),
  expense({ key: "outros-gastos", name: "Outros gastos", group: "estilo", icon: "receipt" }),
];

/** A linha automática dos proventos da B3: renda passiva, com o ícone do menu Proventos. */
export const B3_CATEGORY: CategoryDef = income({
  key: B3_DIVIDENDS,
  name: "Proventos B3",
  group: "passiva",
  icon: "hand-coins",
  help: "Rendimentos, dividendos, JCP líquido e aluguel de ações, pelos extratos da B3.",
});

export const GROUP_LABELS: Record<CategoryGroup, string> = {
  trabalho: "Trabalho",
  passiva: "Renda passiva",
  reembolso: "Reembolsos",
  eventual: "Eventuais",
  reserva: "Reserva",
  essencial: "Essencial",
  estilo: "Estilo de vida",
  investimento: "Investimento",
};

/** Todos os grupos, para validar uma entrada. */
export const CATEGORY_GROUPS = [
  "trabalho",
  "passiva",
  "reembolso",
  "eventual",
  "reserva",
  "essencial",
  "estilo",
  "investimento",
] as const satisfies readonly CategoryGroup[];

/** Os grupos de cada sentido, na ordem da tela. */
export const GROUPS_BY_DIRECTION: Record<Direction, readonly CategoryGroup[]> = {
  IN: ["trabalho", "passiva", "reembolso", "eventual", "reserva"],
  OUT: ["essencial", "estilo", "investimento", "reserva"],
};

/** Os grupos de uma categoria própria: reembolso e reserva são só das padrão (§12, decisão 5). */
export const CUSTOM_GROUPS: Record<Direction, readonly CategoryGroup[]> = {
  IN: ["trabalho", "passiva", "eventual"],
  OUT: ["essencial", "estilo", "investimento"],
};

/** As padrão, com as escondidas marcadas (nunca as obrigatórias), mais as próprias. */
export function buildCategories(
  custom: readonly CategoryDef[],
  hidden: readonly string[],
): Map<string, CategoryDef> {
  const hiddenKeys = new Set(hidden);
  const categories = new Map<string, CategoryDef>();
  for (const category of DEFAULT_CATEGORIES) {
    categories.set(category.key, {
      ...category,
      hidden: !category.required && hiddenKeys.has(category.key),
    });
  }
  for (const category of custom) categories.set(category.key, category);
  return categories;
}

/**
 * As categorias do seletor de um sentido: sem as escondidas e as arquivadas (a não ser `keep`, a
 * do lançamento que se edita), na ordem dos grupos; as padrão na ordem do catálogo, e as próprias
 * depois delas, pelo nome.
 */
export function pickableCategories(
  categories: ReadonlyMap<string, CategoryDef>,
  direction: Direction,
  keep?: string,
): CategoryDef[] {
  const visible = [...categories.values()].filter(
    (category) =>
      category.direction === direction &&
      (category.key === keep || (!category.hidden && !category.archived)),
  );
  return GROUPS_BY_DIRECTION[direction].flatMap((group) => {
    const ofGroup = visible.filter((category) => category.group === group);
    const custom = ofGroup
      .filter((category) => category.custom)
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    return [...ofGroup.filter((category) => !category.custom), ...custom];
  });
}

/** O nome para comparar: sem acento, sem caixa, com os espaços colapsados. */
export function normalizeName(name: string): string {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

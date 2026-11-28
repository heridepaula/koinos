import { formatMonth } from "@/shared/lib/format";
import { monthKeyOfTradeDate } from "@/shared/lib/time";
import { normalizeName } from "./categories";
import { CUSTOM_CATEGORIES_MAX } from "./constants";
import type { CategoryDef, Direction } from "./types";

// As regras das actions que dependem do que está gravado ou da data de hoje (spec §5.1 e §8.2).
// Cada uma devolve a mensagem para o dono, ou null quando está tudo certo.

export function entryProblem(input: {
  category: CategoryDef | undefined;
  /** A categoria que o lançamento editado já tinha: vale mesmo arquivada ou escondida. */
  keepCategory: string | null;
  date: Date;
  startMonth: string;
  /** Hoje em São Paulo, como data de negócio. */
  today: Date;
}): string | null {
  const { category } = input;
  if (!category) return "Categoria não encontrada.";
  if (category.key !== input.keepCategory) {
    if (category.archived) return "Categoria arquivada.";
    if (category.hidden) return "Categoria escondida: mostre-a na configuração.";
  }
  if (input.date.getTime() > input.today.getTime()) return "A data não pode ser depois de hoje.";
  if (monthKeyOfTradeDate(input.date) < input.startMonth) {
    return `O controle começa em ${formatMonth(input.startMonth)}: mude o início na configuração.`;
  }
  return null;
}

/** O início não passa do mês atual nem do mês do lançamento mais antigo. */
export function startMonthProblem(
  startMonth: string,
  earliestEntryMonth: string | null,
  currentMonth: string,
): string | null {
  if (startMonth > currentMonth) return "O início não pode ser depois do mês atual.";
  if (earliestEntryMonth !== null && startMonth > earliestEntryMonth) {
    return `Há lançamentos desde ${formatMonth(earliestEntryMonth)}: o início precisa ser até esse mês.`;
  }
  return null;
}

export function categoryProblem(input: {
  /** A chave da própria que se edita; null ao criar. */
  id: string | null;
  name: string;
  direction: Direction;
  categories: ReadonlyMap<string, CategoryDef>;
  customCount: number;
  entriesOfCategory: number;
}): string | null {
  const name = normalizeName(input.name);
  // Único entre as visíveis (§5.1): uma padrão escondida ou uma própria arquivada não contam.
  const clash = [...input.categories.values()].some(
    (category) =>
      category.key !== input.id &&
      !category.archived &&
      !category.hidden &&
      normalizeName(category.name) === name,
  );
  if (clash) return "Já existe uma categoria com esse nome.";
  if (input.id === null && input.customCount >= CUSTOM_CATEGORIES_MAX) {
    return `Limite de ${CUSTOM_CATEGORIES_MAX} categorias próprias.`;
  }
  const current = input.id === null ? undefined : input.categories.get(input.id);
  if (current && current.direction !== input.direction && input.entriesOfCategory > 0) {
    return "Essa categoria tem lançamentos: o sentido não pode mudar.";
  }
  return null;
}

/**
 * Mostrar de novo uma padrão não pode repetir o nome de uma própria visível: o nome é único entre
 * as visíveis (§5.1), e a própria pode ter sido criada enquanto a padrão estava escondida.
 */
export function unhideProblem(
  categories: ReadonlyMap<string, CategoryDef>,
  hidden: readonly string[],
): string | null {
  const stillHidden = new Set(hidden);
  const customs = [...categories.values()].filter(
    (category) => category.custom && !category.archived,
  );
  for (const category of categories.values()) {
    if (category.custom || stillHidden.has(category.key)) continue;
    const name = normalizeName(category.name);
    const clash = customs.find((custom) => normalizeName(custom.name) === name);
    if (clash) {
      return `Já existe uma categoria própria chamada "${clash.name}": renomeie ou arquive a sua antes de mostrar a padrão.`;
    }
  }
  return null;
}

/** O card "Comece o controle" só cria: numa aba antiga, ele não sobrescreve a configuração. */
export function startedProblem(input: { initial: boolean; configured: boolean }): string | null {
  return input.initial && input.configured
    ? "O controle já foi começado, talvez em outra aba: recarregue a página."
    : null;
}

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
  const clash = [...input.categories.values()].some(
    (category) =>
      category.key !== input.id && !category.archived && normalizeName(category.name) === name,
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

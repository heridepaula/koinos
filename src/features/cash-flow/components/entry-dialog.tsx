import { useAction } from "next-safe-action/hooks";
import { useId, useState } from "react";
import { toast } from "sonner";
import { MoneyInput } from "@/shared/components/money-input";
import { actionErrorMessage } from "@/shared/lib/action-error";
import { toIsoDate, todayTradeDate } from "@/shared/lib/time";
import { Button } from "@/shared/ui/button";
import { Field, FieldError, FieldLabel, FieldTitle } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/shared/ui/responsive-dialog";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import { Spinner } from "@/shared/ui/spinner";
import { Switch } from "@/shared/ui/switch";
import { saveCashFlowEntryAction } from "../actions";
import { DESCRIPTION_MAX } from "../domain/constants";
import type { CashEntry, CategoryDef, Direction } from "../domain/types";
import { entryInputSchema } from "../schemas";
import { CategoryPicker } from "./category-picker";
import { DeleteEntryButton } from "./delete-entry-button";

// Só usado dentro do card dos lançamentos (cliente): sem "use client" próprio.

type Draft = {
  direction: Direction;
  category: string;
  amount: number | null;
  date: string;
  description: string;
  recurring: boolean;
};

type DraftErrors = Partial<Record<"category" | "amount" | "date" | "description", string>>;

const DIRECTIONS = [
  { value: "OUT", label: "Saída" },
  { value: "IN", label: "Entrada" },
] as const;

// Mês por extenso: o abreviado termina em ponto e somava outro na frase da confirmação ("nov..").
const dayLabel = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/**
 * O rascunho de quando o formulário abre: o lançamento editado ou um em branco com a data padrão
 * (hoje, ou o último dia do mês passado na tela), calculada no evento que abre, nunca no render.
 */
function draftOf(entry: CashEntry | null, defaultDate: string): Draft {
  if (entry) {
    return {
      direction: entry.direction,
      category: entry.category,
      amount: entry.amount,
      date: toIsoDate(entry.date),
      description: entry.description ?? "",
      recurring: entry.recurring,
    };
  }
  return {
    direction: "OUT",
    category: "",
    amount: null,
    date: defaultDate,
    description: "",
    recurring: false,
  };
}

/**
 * O formulário de um lançamento (spec §9.3): folha macOS na mesa e folha de baixo no iPhone. Sem
 * `entry`, registra um novo; com ele, edita e mostra o Excluir.
 */
export function EntryDialog({
  open,
  onOpenChange,
  entry,
  defaultDate,
  categories,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entry: CashEntry | null;
  /** AAAA-MM-DD de um lançamento novo, calculada por quem abre o formulário. */
  defaultDate: string;
  categories: ReadonlyMap<string, CategoryDef>;
}) {
  const formId = useId();
  const [draft, setDraft] = useState<Draft>(() => draftOf(entry, defaultDate));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [today, setToday] = useState<string>();
  // Ao abrir (ou trocar de lançamento), o rascunho recomeça do lançamento certo.
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const key = open ? (entry?.id ?? "novo") : null;
  if (key !== openedFor) {
    setOpenedFor(key);
    if (key !== null) {
      setDraft(draftOf(entry, defaultDate));
      setErrors({});
      setToday(toIsoDate(todayTradeDate(new Date())));
    }
  }

  const { execute, isPending } = useAction(saveCashFlowEntryAction, {
    onSuccess: () => {
      toast.success(entry ? "Lançamento atualizado." : "Lançamento registrado.");
      onOpenChange(false);
    },
    onError: ({ error }) => toast.error(actionErrorMessage(error)),
  });

  const set = <K extends keyof Draft>(field: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [field]: value }));

  function changeDirection(direction: Direction) {
    setDraft((current) => ({
      ...current,
      direction,
      // A categoria é de um sentido: trocar o sentido limpa a escolha.
      category: categories.get(current.category)?.direction === direction ? current.category : "",
    }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.category) {
      setErrors({ category: "Escolha uma categoria" });
      return;
    }
    const parsed = entryInputSchema.safeParse({
      id: entry?.id,
      category: draft.category,
      amount: draft.amount ?? 0,
      date: draft.date,
      description: draft.description,
      recurring: draft.recurring,
    });
    if (!parsed.success) {
      const fieldErrors: DraftErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof DraftErrors;
        fieldErrors[field] ??= issue.message;
      }
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    execute(parsed.data);
  }

  const editedCategory = entry ? categories.get(entry.category) : undefined;
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>
            {entry ? "Editar lançamento" : "Novo lançamento"}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Os proventos da B3 entram sozinhos; aqui vão o salário, os reembolsos, os gastos e o
            reinvestimento.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          <form id={formId} onSubmit={submit} className="grid gap-5" noValidate>
            <SegmentedControl
              label="Sentido"
              value={draft.direction}
              options={DIRECTIONS}
              onChange={changeDirection}
              className="w-full"
            />
            <Field data-invalid={Boolean(errors.amount) || undefined}>
              <FieldLabel htmlFor={`${formId}-amount`}>Valor</FieldLabel>
              <MoneyInput
                id={`${formId}-amount`}
                size="lg"
                allowEmpty
                placeholder="0,00"
                defaultValue={draft.amount}
                onValueChange={(value) => set("amount", value)}
              />
              <FieldError>{errors.amount}</FieldError>
            </Field>
            <Field data-invalid={Boolean(errors.category) || undefined}>
              <FieldTitle>Categoria</FieldTitle>
              <CategoryPicker
                categories={categories}
                direction={draft.direction}
                value={draft.category}
                onChange={(category) => set("category", category)}
                keep={editedCategory?.key}
                name={`${formId}-category`}
                invalid={Boolean(errors.category)}
              />
              <FieldError>{errors.category}</FieldError>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.date) || undefined}>
                <FieldLabel htmlFor={`${formId}-date`}>Data</FieldLabel>
                <Input
                  id={`${formId}-date`}
                  type="date"
                  value={draft.date}
                  max={today}
                  onChange={(event) => set("date", event.target.value)}
                />
                <FieldError>{errors.date}</FieldError>
              </Field>
              <Field data-invalid={Boolean(errors.description) || undefined}>
                <FieldLabel htmlFor={`${formId}-description`}>Descrição (opcional)</FieldLabel>
                <Input
                  id={`${formId}-description`}
                  value={draft.description}
                  maxLength={DESCRIPTION_MAX}
                  placeholder="Cliente X, feira…"
                  onChange={(event) => set("description", event.target.value)}
                />
                <FieldError>{errors.description}</FieldError>
              </Field>
            </div>
            <Field orientation="horizontal">
              <Switch
                id={`${formId}-recurring`}
                checked={draft.recurring}
                onCheckedChange={(checked) => set("recurring", checked)}
              />
              <FieldLabel htmlFor={`${formId}-recurring`} className="font-normal">
                Repete todo mês (vira sugestão no mês seguinte)
              </FieldLabel>
            </Field>
          </form>
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <Button type="submit" form={formId} disabled={isPending}>
            {isPending ? <Spinner /> : null}
            {entry ? "Salvar" : "Registrar"}
          </Button>
          {entry ? (
            <DeleteEntryButton
              id={entry.id}
              label={`${editedCategory?.name ?? "Lançamento"} de ${dayLabel.format(entry.date)}`}
              onDeleted={() => onOpenChange(false)}
            />
          ) : null}
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

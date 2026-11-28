import { useAction } from "next-safe-action/hooks";
import { useId, useState } from "react";
import { toast } from "sonner";
import { actionErrorMessage } from "@/shared/lib/action-error";
import { Button } from "@/shared/ui/button";
import { Field, FieldError, FieldLabel, FieldTitle } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { NativeSelect } from "@/shared/ui/native-select";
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
import { saveCashFlowCategoryAction } from "../actions";
import { CUSTOM_GROUPS, GROUP_LABELS } from "../domain/categories";
import { CATEGORY_NAME_MAX } from "../domain/constants";
import type { CategoryIconKey } from "../domain/icon-keys";
import type { CategoryDef, CategoryGroup, Direction } from "../domain/types";
import { categoryInputSchema } from "../schemas";
import { IconPicker } from "./icon-picker";

// Só usado dentro da configuração (cliente): sem "use client" próprio.

type Draft = {
  name: string;
  direction: Direction;
  group: CategoryGroup;
  icon: CategoryIconKey;
  fixed: boolean;
  archived: boolean;
};

const DIRECTIONS = [
  { value: "OUT", label: "Saída" },
  { value: "IN", label: "Entrada" },
] as const;

const draftOf = (category: CategoryDef | null): Draft =>
  category
    ? {
        name: category.name,
        direction: category.direction,
        group: category.group,
        icon: category.icon,
        fixed: category.fixed,
        archived: category.archived,
      }
    : {
        name: "",
        direction: "OUT",
        group: "estilo",
        icon: "wallet",
        fixed: false,
        archived: false,
      };

/** Criar ou editar uma categoria própria (spec §5.1 e §9.3). */
export function CategoryDialog({
  open,
  onOpenChange,
  category,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: CategoryDef | null;
}) {
  const formId = useId();
  const [draft, setDraft] = useState<Draft>(() => draftOf(category));
  const [error, setError] = useState<string>();
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const key = open ? (category?.key ?? "nova") : null;
  if (key !== openedFor) {
    setOpenedFor(key);
    if (key !== null) {
      setDraft(draftOf(category));
      setError(undefined);
    }
  }
  const { execute, isPending } = useAction(saveCashFlowCategoryAction, {
    onSuccess: () => {
      toast.success(category ? "Categoria atualizada." : "Categoria criada.");
      onOpenChange(false);
    },
    onError: ({ error: failure }) => toast.error(actionErrorMessage(failure)),
  });
  const set = <K extends keyof Draft>(field: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [field]: value }));

  function changeDirection(direction: Direction) {
    setDraft((current) => ({
      ...current,
      direction,
      group: CUSTOM_GROUPS[direction].includes(current.group)
        ? current.group
        : CUSTOM_GROUPS[direction][0]!,
      fixed: direction === "OUT" ? current.fixed : false,
    }));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = categoryInputSchema.safeParse({ ...draft, id: category?.key });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    execute(parsed.data);
  }

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>
            {category ? "Editar categoria" : "Nova categoria"}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Categorias próprias não são apagadas: arquivada, some do seletor e os lançamentos
            antigos continuam com ela.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          <form id={formId} onSubmit={submit} className="grid gap-5" noValidate>
            <Field data-invalid={Boolean(error) || undefined}>
              <FieldLabel htmlFor={`${formId}-name`}>Nome</FieldLabel>
              <Input
                id={`${formId}-name`}
                value={draft.name}
                maxLength={CATEGORY_NAME_MAX}
                onChange={(event) => set("name", event.target.value)}
              />
              <FieldError>{error}</FieldError>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldTitle>Sentido</FieldTitle>
                <SegmentedControl
                  label="Sentido"
                  value={draft.direction}
                  options={DIRECTIONS}
                  onChange={changeDirection}
                  className="w-full"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${formId}-group`}>Grupo</FieldLabel>
                <NativeSelect
                  id={`${formId}-group`}
                  value={draft.group}
                  onChange={(event) => set("group", event.target.value as CategoryGroup)}
                  wrapperClassName="w-full"
                  className="w-full"
                >
                  {CUSTOM_GROUPS[draft.direction].map((group) => (
                    <option key={group} value={group}>
                      {GROUP_LABELS[group]}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <Field>
              <FieldTitle>Ícone</FieldTitle>
              <IconPicker
                value={draft.icon}
                onChange={(icon) => set("icon", icon)}
                group={draft.group}
                name={`${formId}-icon`}
              />
            </Field>
            {draft.direction === "OUT" ? (
              <Field orientation="horizontal">
                <Switch
                  id={`${formId}-fixed`}
                  checked={draft.fixed}
                  onCheckedChange={(checked) => set("fixed", checked)}
                />
                <FieldLabel htmlFor={`${formId}-fixed`} className="font-normal">
                  Conta fixa (não puxa o ritmo do dia para Atenção)
                </FieldLabel>
              </Field>
            ) : null}
            {category ? (
              <Field orientation="horizontal">
                <Switch
                  id={`${formId}-archived`}
                  checked={draft.archived}
                  onCheckedChange={(checked) => set("archived", checked)}
                />
                <FieldLabel htmlFor={`${formId}-archived`} className="font-normal">
                  Arquivada
                </FieldLabel>
              </Field>
            ) : null}
          </form>
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <Button type="submit" form={formId} disabled={isPending}>
            {isPending ? <Spinner /> : null}
            {category ? "Salvar" : "Criar"}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

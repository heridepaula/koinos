"use client";

import { PencilIcon, PlusIcon, SlidersHorizontalIcon } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { actionErrorMessage } from "@/shared/lib/action-error";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/shared/ui/responsive-dialog";
import { Spinner } from "@/shared/ui/spinner";
import { Switch } from "@/shared/ui/switch";
import { saveCashFlowSettingsAction } from "../actions";
import { GROUP_LABELS } from "../domain/categories";
import type { CashFlowSettings, CategoryDef, Direction } from "../domain/types";
import type { ConfiguredCashFlowView } from "../domain/view";
import { CardConnections } from "./card-connections";
import { CategoryDialog } from "./category-dialog";
import { CategoryTile } from "./category-tile";
import { startMonthChoices } from "./format";
import { SettingsFields, type SettingsDraft } from "./settings-fields";

const SIDES: { direction: Direction; label: string }[] = [
  { direction: "IN", label: "Entradas" },
  { direction: "OUT", label: "Saídas" },
];

const draftOf = (settings: CashFlowSettings): SettingsDraft => ({
  startMonth: settings.startMonth,
  // O teto saiu da configuração (2026-11-29): é a soma das entradas do mês.
  monthlyBudget: null,
  reserveStart: settings.reserveStart,
  autoCoverDeficit: settings.autoCoverDeficit,
});

/**
 * "Configurar" (spec §9.3): início, reserva e cobertura (o teto é a soma das entradas do mês); as categorias padrão a mostrar (as
 * obrigatórias sempre aparecem) e as próprias, com criar, editar e arquivar.
 */
export function SettingsDialog({
  settings,
  categories,
  currentMonth,
  cardSetup,
  className,
}: {
  settings: CashFlowSettings;
  categories: CategoryDef[];
  currentMonth: string;
  cardSetup: ConfiguredCashFlowView["cardSetup"];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<SettingsDraft>(() => draftOf(settings));
  const [hidden, setHidden] = useState<string[]>(settings.hiddenCategories);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryDef | null>(null);
  const { execute, isPending } = useAction(saveCashFlowSettingsAction, {
    onSuccess: () => {
      toast.success("Configuração salva.");
      setOpen(false);
    },
    onError: ({ error }) => toast.error(actionErrorMessage(error)),
  });

  function handleOpenChange(next: boolean) {
    if (next) {
      setDraft(draftOf(settings));
      setHidden(settings.hiddenCategories);
    }
    setOpen(next);
  }

  const toggle = (key: string, visible: boolean) =>
    setHidden((current) =>
      visible ? current.filter((item) => item !== key) : [...new Set([...current, key])],
    );

  const defaults = categories.filter((category) => !category.custom);
  const custom = categories.filter((category) => category.custom);
  return (
    <ResponsiveDialog open={open} onOpenChange={handleOpenChange}>
      <ResponsiveDialogTrigger
        render={
          <Button variant="outline" className={className}>
            <SlidersHorizontalIcon />
            Configurar
          </Button>
        }
      />
      <ResponsiveDialogContent className="sm:max-w-2xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Configurar o fluxo de caixa</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            O início, a reserva, os cartões e as categorias que aparecem ao lançar.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="@container/settings grid gap-6">
          <SettingsFields
            draft={draft}
            onChange={setDraft}
            months={startMonthChoices(currentMonth, settings.startMonth)}
            idPrefix="settings"
          />

          <CardConnections enabled={cardSetup.enabled} connections={cardSetup.connections} />

          <section className="grid gap-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-headline">Suas categorias</h3>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingCategory(null);
                  setCategoryOpen(true);
                }}
              >
                <PlusIcon />
                Nova categoria
              </Button>
            </div>
            {custom.length === 0 ? (
              <p className="text-footnote text-muted-foreground">
                Nenhuma ainda. As padrão cobrem o comum; crie uma para o que faltar.
              </p>
            ) : (
              <ul className="grid gap-1">
                {custom.map((category) => (
                  <li key={category.key} className="flex items-center gap-3 py-1 text-sm">
                    <CategoryTile icon={category.icon} group={category.group} />
                    <span className={cn("flex-1", category.archived && "text-muted-foreground")}>
                      {category.name}
                      <span className="text-footnote text-muted-foreground">
                        {" "}
                        · {GROUP_LABELS[category.group]}
                        {category.archived ? " · arquivada" : ""}
                      </span>
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Editar ${category.name}`}
                      onClick={() => {
                        setEditingCategory(category);
                        setCategoryOpen(true);
                      }}
                    >
                      <PencilIcon />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="grid gap-4">
            <h3 className="text-headline">Categorias padrão</h3>
            <div className="grid gap-6 @min-[560px]/settings:grid-cols-2">
              {SIDES.map((side) => (
                <div key={side.direction} className="grid content-start gap-1">
                  <h4 className="text-footnote font-medium text-muted-foreground">{side.label}</h4>
                  <ul className="grid">
                    {defaults
                      .filter((category) => category.direction === side.direction)
                      .map((category) => (
                        <li key={category.key} className="flex items-center gap-3 py-1 text-sm">
                          <CategoryTile icon={category.icon} group={category.group} />
                          <span className="flex-1">{category.name}</span>
                          {category.required ? (
                            <span className="text-caption text-muted-foreground">sempre</span>
                          ) : (
                            <Switch
                              aria-label={`Mostrar ${category.name}`}
                              checked={!hidden.includes(category.key)}
                              onCheckedChange={(checked) => toggle(category.key, checked)}
                            />
                          )}
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <Button
            disabled={isPending}
            onClick={() => execute({ ...draft, hiddenCategories: hidden })}
          >
            {isPending ? <Spinner /> : null}
            Salvar
          </Button>
        </ResponsiveDialogFooter>
        {/* Dentro da folha: o Base UI trata a categoria como diálogo filho, e o Esc (ou o toque
            fora) fecha só ela, sem perder o que já foi mudado no Configurar. */}
        <CategoryDialog
          open={categoryOpen}
          onOpenChange={setCategoryOpen}
          category={editingCategory}
        />
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

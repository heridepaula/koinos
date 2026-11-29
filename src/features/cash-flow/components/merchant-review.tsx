"use client";

import { SparklesIcon, TriangleAlertIcon } from "lucide-react";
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
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/shared/ui/responsive-dialog";
import { decideMerchantGroupAction } from "../actions";
import { titleOf } from "../domain/merchant-groups";
import type { MerchantGroupsView } from "../domain/view";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * O alerta do agrupamento das compras (spec cartões §14): as divergências que o Gemini viu nos
 * grupos já formados e as sugestões de junção, para o dono validar. Cada resposta vira regra e
 * volta ao Gemini como exemplo na próxima leitura da fatura.
 */
export function MerchantReview({ groups }: { groups: MerchantGroupsView }) {
  const [open, setOpen] = useState(false);
  // O que já foi respondido some na hora, sem esperar o refresh.
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const { execute, isPending } = useAction(decideMerchantGroupAction, {
    onError: ({ error }) => toast.error(actionErrorMessage(error)),
  });
  const divergences = groups.divergences.filter((item) => !done.has(`d:${item.name}`));
  const suggestions = groups.suggestions.filter((item) => !done.has(`s:${item.name}`));
  if (divergences.length === 0 && suggestions.length === 0) return null;
  const answer = (key: string, input: Parameters<typeof execute>[0]) => {
    setDone((current) => new Set(current).add(key));
    execute(input);
  };
  const warn = divergences.length > 0;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          warn ? "bg-warn/8 hover:bg-warn/12 dark:bg-warn/10" : "bg-muted/60 hover:bg-muted",
        )}
      >
        {warn ? (
          <TriangleAlertIcon className="size-4 shrink-0 text-warn" aria-hidden="true" />
        ) : (
          <SparklesIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <span className="flex-1">
          <span className="font-medium">Agrupamento das compras:</span>{" "}
          {[
            divergences.length > 0
              ? plural(
                  divergences.length,
                  "loja pode estar no grupo errado",
                  "lojas podem estar no grupo errado",
                )
              : null,
            suggestions.length > 0
              ? plural(suggestions.length, "sugestão para validar", "sugestões para validar")
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <span className="text-footnote text-muted-foreground">Revisar</span>
      </button>

      <ResponsiveDialog open={open} onOpenChange={setOpen}>
        <ResponsiveDialogContent className="sm:max-w-xl">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Agrupamento das compras</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              Cada resposta vira regra e ensina o Gemini na próxima leitura da fatura.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody className="grid content-start gap-6">
            {divergences.length > 0 ? (
              <section className="grid gap-2">
                <h3 className="text-headline">Podem estar no grupo errado</h3>
                <ul className="grid gap-3">
                  {divergences.map((item) => (
                    <li key={item.name} className="grid gap-2 rounded-xl bg-muted/50 p-3">
                      <p className="text-sm">
                        <span className="font-medium">{titleOf(item.name)}</span> está em{" "}
                        <span className="font-medium">{item.label}</span>
                      </p>
                      {item.reason ? (
                        <p className="text-footnote text-muted-foreground">Gemini: {item.reason}</p>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={isPending}
                          onClick={() =>
                            answer(`d:${item.name}`, {
                              kind: "JOIN",
                              name: item.name,
                              label: titleOf(item.name),
                            })
                          }
                        >
                          Separar
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isPending}
                          onClick={() =>
                            answer(`d:${item.name}`, {
                              kind: "JOIN",
                              name: item.name,
                              label: item.label,
                            })
                          }
                        >
                          Está certo
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {suggestions.length > 0 ? (
              <section className="grid gap-2">
                <h3 className="text-headline">Sugestões de grupo</h3>
                <ul className="grid gap-3">
                  {suggestions.map((item) => (
                    <li key={item.name} className="grid gap-2 rounded-xl bg-muted/50 p-3">
                      <p className="text-sm">
                        Juntar <span className="font-medium">{item.current}</span> em{" "}
                        <span className="font-medium">{item.label}</span>?
                      </p>
                      <p className="text-footnote text-muted-foreground">
                        {item.source === "GEMINI" ? "Sugestão do Gemini" : "Nome parecido"}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={isPending}
                          onClick={() =>
                            answer(`s:${item.name}`, {
                              kind: "JOIN",
                              name: item.name,
                              label: item.label,
                              source: item.source,
                            })
                          }
                        >
                          Juntar
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isPending}
                          onClick={() =>
                            answer(`s:${item.name}`, {
                              kind: "DECLINE",
                              name: item.name,
                              label: item.label,
                              source: item.source,
                            })
                          }
                        >
                          Não
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </ResponsiveDialogBody>
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </>
  );
}

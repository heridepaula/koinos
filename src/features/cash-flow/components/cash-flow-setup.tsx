"use client";

import { WalletIcon } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { actionErrorMessage } from "@/shared/lib/action-error";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import { Spinner } from "@/shared/ui/spinner";
import { saveCashFlowSettingsAction } from "../actions";
import { startMonthChoices } from "./format";
import { SettingsFields, type SettingsDraft } from "./settings-fields";

/** A primeira configuração (spec §9.1): sem ela, a página mostra só este card. */
export function CashFlowSetup({ currentMonth }: { currentMonth: string }) {
  const [draft, setDraft] = useState<SettingsDraft>({
    startMonth: currentMonth,
    monthlyBudget: null,
    reserveStart: 0,
    autoCoverDeficit: true,
  });
  const { execute, isPending } = useAction(saveCashFlowSettingsAction, {
    onSuccess: () => toast.success("Controle começado."),
    onError: ({ error }) => toast.error(actionErrorMessage(error)),
  });
  return (
    <Card className="mx-auto max-w-3xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="tile size-6 rounded-sm [--tile:var(--tile-teal)]">
            <WalletIcon className="size-3.5" aria-hidden="true" />
          </span>
          Comece o controle
        </CardTitle>
        <CardDescription>
          Lance o salário e as saídas do mês; os proventos da B3 entram sozinhos. Dá para mudar tudo
          depois em Configurar.
        </CardDescription>
      </CardHeader>
      <CardContent className="@container/settings grid gap-6">
        <SettingsFields
          draft={draft}
          onChange={setDraft}
          months={startMonthChoices(currentMonth, null)}
          idPrefix="setup"
        />
        <Button
          className="w-fit"
          disabled={isPending}
          onClick={() => execute({ ...draft, hiddenCategories: [], initial: true })}
        >
          {isPending ? <Spinner /> : null}
          Começar
        </Button>
      </CardContent>
    </Card>
  );
}

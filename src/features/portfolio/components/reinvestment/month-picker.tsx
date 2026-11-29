"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { useTransition } from "react";
import { formatMonth } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";
import { Spinner } from "@/shared/ui/spinner";
import { NativeSelect } from "@/shared/ui/native-select";

/**
 * Mês do relatório na URL (?mes=). shallow: false faz o servidor montar a tela do mês novo.
 * `months` vem do mais recente ao mais antigo.
 *
 * O seletor mostra na hora o mês escolhido (o da URL), sem esperar o servidor: sem isso, o
 * select controlado voltava ao mês antigo até a resposta chegar, e pelo teclado só andava um
 * mês por requisição. Enquanto o mês novo carrega, um indicador avisa.
 */
export function MonthPicker({
  month,
  months,
  labels,
}: {
  month: string;
  months: readonly string[];
  /** Um rótulo próprio para alguns meses (o fluxo de caixa marca os de previsão). */
  labels?: Readonly<Record<string, string>>;
}) {
  const [loading, startTransition] = useTransition();
  const [requested, setMonth] = useQueryState(
    "mes",
    parseAsString.withOptions({ shallow: false, history: "replace", startTransition }),
  );
  const shown = requested && months.includes(requested) ? requested : month;
  const index = months.indexOf(shown);
  const newer = index > 0 ? months[index - 1] : undefined;
  const older = index >= 0 && index < months.length - 1 ? months[index + 1] : undefined;
  // Cápsula de vidro como os seletores de data do iOS: ‹ mês ›. A cápsula tem 40 px e os botões
  // 32 (52 e 44 no toque), concêntricos; o select fica sem borda, só o texto e o chevron.
  return (
    <div className="flex items-center gap-2" aria-busy={loading}>
      {/* No iPhone, a cápsula ocupa a largura toda, com o mês no meio, como o seletor do Saúde. */}
      <div className="flex h-10 w-fit items-center gap-1 rounded-full glass p-1 max-md:flex-1 max-md:justify-between pointer-coarse:h-13">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Mês anterior"
          disabled={!older}
          onClick={() => older && void setMonth(older)}
        >
          <ChevronLeftIcon />
        </Button>
        <NativeSelect
          aria-label="Mês do relatório"
          className="h-8 border-transparent bg-transparent font-medium dark:bg-transparent"
          value={shown}
          onChange={(event) => void setMonth(event.target.value)}
        >
          {months.map((key) => (
            <option key={key} value={key}>
              {labels?.[key] ?? formatMonth(key)}
            </option>
          ))}
        </NativeSelect>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Próximo mês"
          disabled={!newer}
          onClick={() => newer && void setMonth(newer)}
        >
          <ChevronRightIcon />
        </Button>
      </div>
      {loading ? <Spinner className="text-muted-foreground" aria-label="Carregando o mês" /> : null}
    </div>
  );
}

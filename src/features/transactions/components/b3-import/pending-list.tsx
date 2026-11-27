"use client";

import { formatBRL, formatQuantity, formatTradeDate } from "@/shared/lib/format";
import { numberToInput } from "@/shared/lib/parse-number";
import { Badge } from "@/shared/ui/badge";
import { Input } from "@/shared/ui/input";
import { NativeSelect } from "@/shared/ui/native-select";
import type { B3ImportPreview } from "../../import/b3/types";
import type { AnswersDraft } from "./answers";

type Pending = B3ImportPreview["pending"][number];

/** De onde veio um preço já preenchido. */
const PRICE_ORIGIN: Record<string, string> = {
  USUARIO: "informado por você",
  ESTIMADO: "estimado",
  PLANILHA: "da sua planilha",
  B3: "da B3",
};

/** Ainda sem resposta no servidor (a conversão com sugestão vai confirmada junto). */
export const isOpen = (item: Pending) =>
  item.type === "CONVERSAO" ? item.source === null : item.price === null;

/** A pergunta de cada pendência: o fato com o ticker em destaque e a pergunta em texto secundário. */
function Question({
  item,
  priorDate,
  units,
}: {
  item: Pending;
  priorDate: Date;
  /** "cotas" ou "ações", pela classe do ativo. */
  units: string;
}) {
  const ticker = <strong className="font-semibold">{item.ticker}</strong>;
  const quantity = formatQuantity(item.quantity);
  if (item.type === "CUSTO_BONIFICACAO") {
    return (
      <>
        Bonificação de {ticker}: {quantity} {units} em {formatTradeDate(item.date)}.{" "}
        <span className="text-muted-foreground">
          Qual o custo atribuído por ação? Ele consta no fato relevante da empresa; use 0 se ela não
          atribuiu custo.
        </span>
      </>
    );
  }
  if (item.type === "PRECO_SUBSCRICAO") {
    return (
      <>
        Subscrição de {ticker}: {quantity} cotas em {formatTradeDate(item.date)}.{" "}
        <span className="text-muted-foreground">Qual foi o preço por cota?</span>
      </>
    );
  }
  if (item.type === "POSICAO_ANTERIOR") {
    return (
      <>
        {ticker} já tinha {quantity} {units} antes do extrato (em {formatTradeDate(priorDate)}).{" "}
        <span className="text-muted-foreground">Qual era o preço médio?</span>
      </>
    );
  }
  return (
    <>
      {ticker} recebeu {quantity} cotas em {formatTradeDate(item.date)} sem compra.{" "}
      <span className="text-muted-foreground">Vieram de qual FII?</span>
    </>
  );
}

/** Campo de preço em R$, com o texto do jeito que foi digitado. */
function PriceField({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (text: string) => void;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground dark:text-foreground/70">
        R$
      </span>
      <Input
        aria-label={label}
        inputMode="decimal"
        className="w-36 pl-9 tabular-nums"
        disabled={disabled}
        placeholder="0,00"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

/**
 * Valores do fato relevante de uma incorporação (opcionais, os dois juntos): com eles, a origem sai
 * pelo valor de alienação e realiza o resultado, e o destino entra pelo custo informado.
 */
function ConversionValues({
  item,
  source,
  draft,
  disabled,
  onChange,
}: {
  item: Extract<Pending, { type: "CONVERSAO" }>;
  source: string;
  draft: AnswersDraft;
  disabled: boolean;
  onChange: (draft: AnswersDraft) => void;
}) {
  const rest = item.id.slice("conv:".length);
  const field = (prefix: "incv" | "incc", stored: number | null) => {
    const id = `${prefix}:${rest}`;
    return {
      value: draft.prices[id] ?? (stored !== null ? numberToInput(stored) : ""),
      onChange: (text: string) => onChange({ ...draft, prices: { ...draft.prices, [id]: text } }),
    };
  };
  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted-foreground">
        A incorporação realizou resultado? Preencha os dois valores do fato relevante; vazios, o
        custo de {source} passa inteiro para {item.ticker}.
      </p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <label className="flex items-center gap-2 text-sm">
          Valor por cota de {source}
          <PriceField
            label={`Valor de alienação por cota de ${source}`}
            disabled={disabled}
            {...field("incv", item.salePrice)}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          Custo por cota de {item.ticker}
          <PriceField
            label={`Custo por cota de ${item.ticker}`}
            disabled={disabled}
            {...field("incc", item.costPrice)}
          />
        </label>
      </div>
    </div>
  );
}

/** Pendências da prévia: o que a B3 não informa e só o usuário sabe. */
export function PendingList({
  preview,
  draft,
  onChange,
}: {
  preview: B3ImportPreview;
  draft: AnswersDraft;
  onChange: (draft: AnswersDraft) => void;
}) {
  const excluded = new Set(draft.exclude);
  const classes = new Map(preview.tickers.map((row) => [row.ticker, row.assetClass]));
  const unitsOf = (ticker: string) => (classes.get(ticker) === "ACAO" ? "ações" : "cotas");
  const toggleExclude = (ticker: string) =>
    onChange({
      ...draft,
      exclude: excluded.has(ticker)
        ? draft.exclude.filter((item) => item !== ticker)
        : [...draft.exclude, ticker],
    });

  // As que esperam resposta vêm primeiro; as já preenchidas seguem abaixo, para conferir.
  const ordered = [...preview.pending].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)));

  return (
    <ul className="grid gap-4">
      {ordered.map((item) => {
        const out = excluded.has(item.ticker);
        const stored =
          item.type !== "CONVERSAO" && item.price !== null && draft.prices[item.id] === undefined;
        const source =
          item.type === "CONVERSAO"
            ? (draft.conversions[item.id] ?? item.source ?? item.suggestion)
            : null;
        return (
          <li
            key={item.id}
            className="grid gap-3 border-b border-border pb-4 last:border-0 last:pb-0"
          >
            <p className="text-sm">
              <Question item={item} priorDate={preview.priorDate} units={unitsOf(item.ticker)} />
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {item.type === "CONVERSAO" ? (
                <NativeSelect
                  aria-label={`Origem das cotas de ${item.ticker}`}

                  disabled={out}
                  value={draft.conversions[item.id] ?? item.source ?? item.suggestion ?? ""}
                  onChange={(event) =>
                    onChange({
                      ...draft,
                      conversions: { ...draft.conversions, [item.id]: event.target.value },
                    })
                  }
                >
                  <option value="" disabled>
                    Escolha a origem
                  </option>
                  {item.candidates.map((candidate) => (
                    <option key={candidate} value={candidate}>
                      {candidate}
                      {candidate === item.suggestion ? " (sugestão)" : ""}
                    </option>
                  ))}
                  <option value="NONE">Não é conversão</option>
                </NativeSelect>
              ) : (
                <PriceField
                  label={
                    item.type === "CUSTO_BONIFICACAO"
                      ? `Custo por ação da bonificação de ${item.ticker}`
                      : `Preço de ${item.ticker}`
                  }
                  disabled={out}
                  value={
                    draft.prices[item.id] ?? (item.price !== null ? numberToInput(item.price) : "")
                  }
                  onChange={(text) =>
                    onChange({ ...draft, prices: { ...draft.prices, [item.id]: text } })
                  }
                />
              )}
              {stored ? (
                <Badge variant="outline">
                  {PRICE_ORIGIN[item.priceSource ?? ""] ?? "já preenchido"} ·{" "}
                  {formatBRL(item.price ?? 0)}
                </Badge>
              ) : null}
              <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  className="size-4 cursor-pointer accent-(--primary) pointer-coarse:size-5"
                  checked={out}
                  onChange={() => toggleExclude(item.ticker)}
                />
                Deixar {item.ticker} de fora
              </label>
            </div>
            {item.type === "CONVERSAO" && source && source !== "NONE" ? (
              <ConversionValues
                item={item}
                source={source}
                draft={draft}
                disabled={out}
                onChange={onChange}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

"use client";

import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { useState, useTransition } from "react";
import { useIsMobile } from "@/shared/hooks/use-mobile";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Drawer, DrawerBody, DrawerContent, DrawerHeader, DrawerTitle } from "@/shared/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { Spinner } from "@/shared/ui/spinner";

const LONG = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });
const SHORT = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });

const dateOf = (key: string) => {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, 1));
};
const yearOf = (key: string) => Number(key.slice(0, 4));
const keyOf = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

/** "Novembro 2026". */
export function monthTitle(key: string): string {
  const name = LONG.format(dateOf(key));
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${yearOf(key)}`;
}

/** "nov", sem o ponto que o Intl põe na abreviação. */
const monthShort = (key: string) => SHORT.format(dateOf(key)).replace(".", "");

/**
 * O mês da tela como título (comitê de 2026-11-29, escolha do dono): "Novembro 2026 ▾" abre o ano em
 * grade, num popover na mesa e numa folha no iPhone. Os meses sem dado ficam apagados; as previsões
 * ficam numa fila própria embaixo ("Próximos meses"), fora da grade dos meses reais.
 */
export function MonthTitlePicker({
  month,
  months,
  forecasts,
  currentMonth,
}: {
  month: string;
  /** Os meses reais, de qualquer ordem. */
  months: readonly string[];
  /** Os meses de previsão, do mais próximo ao mais distante. */
  forecasts: readonly string[];
  currentMonth: string;
}) {
  const mobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [loading, startTransition] = useTransition();
  const [requested, setMonth] = useQueryState(
    "mes",
    parseAsString.withOptions({ shallow: false, history: "replace", startTransition }),
  );
  const all = [...months, ...forecasts];
  const shown = requested && all.includes(requested) ? requested : month;
  const isForecast = forecasts.includes(shown);
  const pick = (key: string) => {
    setOpen(false);
    // O mês atual é o padrão da tela: sem ?mes= na URL.
    void setMonth(key === currentMonth ? null : key);
  };
  const trigger = (onClick?: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-center gap-2 rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      aria-label={`Mês: ${monthTitle(shown)}. Trocar o mês`}
    >
      <span className="text-title-2 tabular-nums">{monthTitle(shown)}</span>
      {isForecast ? (
        <span className="rounded-full bg-muted px-2 py-0.5 text-footnote text-muted-foreground">
          previsão
        </span>
      ) : null}
      <ChevronDownIcon
        className="size-5 text-muted-foreground transition-transform duration-200 ease-snappy group-aria-expanded:rotate-180"
        aria-hidden="true"
      />
    </button>
  );
  const body = (
    <MonthGrid
      shown={shown}
      months={months}
      forecasts={forecasts}
      currentMonth={currentMonth}
      onPick={pick}
    />
  );
  return (
    <div className="flex items-center gap-2" aria-busy={loading}>
      {mobile ? (
        <>
          {trigger(() => setOpen(true))}
          <Drawer open={open} onOpenChange={setOpen}>
            <DrawerContent>
              <DrawerHeader>
                <DrawerTitle>Escolha o mês</DrawerTitle>
              </DrawerHeader>
              <DrawerBody className="pb-6">{body}</DrawerBody>
            </DrawerContent>
          </Drawer>
        </>
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={trigger()} />
          <PopoverContent align="start" className="w-80 rounded-2xl p-4">
            {body}
          </PopoverContent>
        </Popover>
      )}
      {loading ? <Spinner className="text-muted-foreground" aria-label="Carregando o mês" /> : null}
    </div>
  );
}

function MonthGrid({
  shown,
  months,
  forecasts,
  currentMonth,
  onPick,
}: {
  shown: string;
  months: readonly string[];
  forecasts: readonly string[];
  currentMonth: string;
  onPick: (key: string) => void;
}) {
  const years = [...new Set(months.map(yearOf))].toSorted((a, b) => a - b);
  const [year, setYear] = useState(() =>
    forecasts.includes(shown) ? yearOf(currentMonth) : yearOf(shown),
  );
  const available = new Set(months);
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Ano anterior"
          disabled={year <= years[0]!}
          onClick={() => setYear(year - 1)}
        >
          <ChevronLeftIcon />
        </Button>
        <span className="text-headline tabular-nums">{year}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Próximo ano"
          disabled={year >= years.at(-1)!}
          onClick={() => setYear(year + 1)}
        >
          <ChevronRightIcon />
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label={`Meses de ${year}`}>
        {Array.from({ length: 12 }, (_, index) => {
          const key = keyOf(year, index + 1);
          const enabled = available.has(key);
          const selected = key === shown;
          return (
            <button
              key={key}
              type="button"
              disabled={!enabled}
              aria-pressed={selected}
              aria-label={monthTitle(key)}
              onClick={() => onPick(key)}
              className={cn(
                "relative h-11 rounded-xl text-subheadline capitalize transition-colors duration-150",
                selected
                  ? "bg-primary font-semibold text-primary-foreground"
                  : enabled
                    ? "hover:bg-muted"
                    : "text-muted-foreground/40",
              )}
            >
              {monthShort(key)}
              {key === currentMonth && !selected ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary"
                />
              ) : null}
            </button>
          );
        })}
      </div>
      {forecasts.length > 0 ? (
        <section className="grid gap-2 border-t border-border/70 pt-3">
          <h3 className="text-footnote text-muted-foreground">Próximos meses (previsão)</h3>
          <div className="flex flex-wrap gap-1.5">
            {forecasts.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === shown}
                aria-label={`${monthTitle(key)}, previsão`}
                onClick={() => onPick(key)}
                className={cn(
                  "h-9 rounded-full border border-dashed border-border px-3 text-footnote capitalize transition-colors duration-150 pointer-coarse:h-11",
                  key === shown
                    ? "border-solid border-primary bg-primary text-primary-foreground"
                    : "hover:bg-muted",
                )}
              >
                {monthShort(key)}
                {yearOf(key) !== yearOf(currentMonth) ? ` ${String(yearOf(key)).slice(2)}` : ""}
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

"use client";

import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import type { DailySpending } from "../domain/daily-spending";
import type { CategoryDef } from "../domain/types";

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];
const WEEKDAY_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

/** A intensidade da casa, de 0 (nada) a 4 (o dia mais caro), em quartos do maior dia. */
const level = (amount: number, peak: number) =>
  amount <= 0 || peak <= 0 ? 0 : Math.min(4, Math.ceil((amount / peak) * 4));

const FILL = [
  "bg-muted/60",
  "bg-chart-4/20",
  "bg-chart-4/40",
  "bg-chart-4/65",
  "bg-chart-4 text-black/80",
];

/**
 * O calendário do mês (comitê de 2026-11-29, conceito da Kare): cada dia pintado pelo que se gastou
 * nele, os dias que faltam tracejados. O dia mais caro já vem aberto embaixo: é o momento da tela
 * em que o gasto ganha um lugar ("foi aqui"). Tocar num dia mostra os gastos dele.
 */
export function DayCalendar({
  month,
  daily,
  daysInMonth,
  selected,
  onSelect,
}: {
  month: string;
  daily: DailySpending;
  daysInMonth: number;
  selected: number | null;
  onSelect: (day: number | null) => void;
}) {
  const [year, monthNumber] = month.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(year!, monthNumber! - 1, 1)).getUTCDay();
  const byDay = new Map(daily.days.map((day) => [day.day, day]));
  const peakAmount = daily.peak === null ? 0 : (byDay.get(daily.peak)?.amount ?? 0);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <div
        className="grid grid-cols-7 gap-1.5 text-center"
        role="group"
        aria-label="Gastos por dia"
      >
        {WEEKDAYS.map((weekday, index) => (
          <span
            key={`${weekday}-${index}`}
            className="text-caption text-muted-foreground"
            aria-hidden="true"
          >
            {weekday}
          </span>
        ))}
        {Array.from({ length: firstWeekday }, (_, index) => (
          <span key={`blank-${index}`} aria-hidden="true" />
        ))}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const dayNumber = index + 1;
          const day = byDay.get(dayNumber);
          const weekday = WEEKDAY_NAMES[(firstWeekday + index) % 7];
          if (!day) {
            return (
              <span
                key={dayNumber}
                className="flex aspect-square items-center justify-center rounded-lg border border-dashed border-border text-caption text-muted-foreground"
                aria-label={`Dia ${dayNumber}, ${weekday}: ainda não chegou`}
              >
                {dayNumber}
              </span>
            );
          }
          const isPeak = daily.peak === dayNumber;
          return (
            <button
              key={dayNumber}
              type="button"
              aria-pressed={selected === dayNumber}
              aria-label={`Dia ${dayNumber}, ${weekday}: ${formatBRL(Math.max(0, day.amount))}${isPeak ? ", o dia mais caro" : ""}`}
              onClick={() => onSelect(selected === dayNumber ? null : dayNumber)}
              className={cn(
                "relative flex aspect-square items-center justify-center rounded-lg text-caption tabular-nums transition-[transform,box-shadow] duration-200 ease-snappy hover:scale-105",
                FILL[level(day.amount, peakAmount)],
                isPeak && "font-semibold",
                selected === dayNumber && "ring-2 ring-foreground ring-offset-2 ring-offset-card",
              )}
            >
              {dayNumber}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** O que foi gasto no dia escolhido; sem dia escolhido, o convite e o que cabe por dia. */
export function DayPanel({
  month,
  daily,
  selected,
  categories,
  futureLabel,
}: {
  month: string;
  daily: DailySpending;
  selected: number | null;
  categories: ReadonlyMap<string, CategoryDef>;
  /** O que cabe por dia nos dias que faltam ("R$ 180"), ou nulo. */
  futureLabel: string | null;
}) {
  const chosen =
    selected === null ? null : (daily.days.find((day) => day.day === selected) ?? null);
  return (
    <div className="grid min-w-0 grid-cols-1">
      <div className="min-h-24 rounded-xl bg-muted/50 px-4 py-3" aria-live="polite">
        {chosen ? (
          <DayDetail
            month={month}
            day={chosen}
            isPeak={daily.peak === chosen.day}
            categories={categories}
          />
        ) : (
          <p className="text-footnote text-muted-foreground">
            Toque num dia para ver o que foi gasto nele.
            {futureLabel ? <> Nos dias que faltam, cabem {futureLabel} por dia.</> : null}
          </p>
        )}
      </div>
    </div>
  );
}

function DayDetail({
  month,
  day,
  isPeak,
  categories,
}: {
  month: string;
  day: DailySpending["days"][number];
  isPeak: boolean;
  categories: ReadonlyMap<string, CategoryDef>;
}) {
  const items = day.items.slice(0, 4);
  const rest = day.items.length - items.length;
  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-subheadline font-semibold">
          {String(day.day).padStart(2, "0")}/{month.slice(5)}
          {isPeak ? (
            <span className="font-normal text-muted-foreground"> · o dia mais caro</span>
          ) : null}
        </span>
        <span className="text-subheadline font-semibold tabular-nums">
          {money(Math.max(0, day.amount))}
        </span>
      </div>
      {items.length === 0 ? (
        <p className="text-footnote text-muted-foreground">Nenhum gasto neste dia.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-1">
          {items.map((item) => (
            <li key={item.id} className="flex items-baseline justify-between gap-3 text-footnote">
              <span className="min-w-0 truncate">
                {item.description ?? categories.get(item.category)?.name ?? "Gasto"}
                <span className="text-muted-foreground">
                  {" "}
                  · {categories.get(item.category)?.name ?? "Outros gastos"}
                </span>
              </span>
              <span className={cn("shrink-0 tabular-nums", item.amount < 0 && "text-gain")}>
                {money(item.amount)}
              </span>
            </li>
          ))}
          {rest > 0 ? (
            <li className="text-footnote text-muted-foreground">
              e mais {rest} {rest === 1 ? "gasto" : "gastos"}
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}

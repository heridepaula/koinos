"use client";

import {
  CalendarClockIcon,
  ChevronDownIcon,
  FlagIcon,
  GaugeIcon,
  PiggyBankIcon,
  WalletIcon,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { MetricCard, StatList, StatRow } from "@/shared/components/metric";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatMonth, formatPercent } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import type { ForecastMonthView, RecurringItem } from "../domain/forecast";
import type { HealthTone } from "../domain/insights";
import type { InstallmentItem } from "../domain/installments";
import { groupBook, merchantGroup } from "../domain/merchant-groups";
import type { FreedomSummary } from "../domain/ratios";
import type { CategoryDef } from "../domain/types";
import type { MerchantGroupsView } from "../domain/view";
import { CategoryTile } from "./category-tile";
import { ratioText } from "./format";
import { InfoButton } from "./info-button";
import { MerchantGroupedList } from "./merchant-grouped-list";
import { ToneChip } from "./tone-chip";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;
const signed = (value: number) => (
  <span className={cn(value < 0 && "text-loss")}>{money(value)}</span>
);

/** O semáforo da previsão: falta, aperto (mais de 80% comprometido) ou verde. */
function forecastHealth(forecast: ForecastMonthView): { tone: HealthTone; label: string } {
  if (forecast.free < 0) return { tone: "loss", label: "O comprometido passa das entradas" };
  if (forecast.share !== null && forecast.share > 0.8) {
    return { tone: "warn", label: "Mais de 80% já comprometido" };
  }
  return { tone: "gain", label: "No verde pela previsão" };
}

/**
 * Um mês futuro na mesma tela dos outros (spec 2026-11-29-parcelas-a-vencer §3.1, escolhas do dono):
 * o topo com o que deve sobrar, os três cards de apoio, para onde vai e os lançamentos previstos.
 * Entradas: os proventos previstos e as entradas fixas; saídas: as parcelas e as saídas fixas. O
 * que não é previsível fica de fora, e a tela diz isso.
 */
export function ForecastMonth({
  forecast,
  freedom,
  categories: list,
  merchantGroups,
}: {
  forecast: ForecastMonthView;
  freedom: FreedomSummary;
  categories: readonly CategoryDef[];
  merchantGroups: MerchantGroupsView;
}) {
  const categories = useMemo(
    () => new Map<string, CategoryDef>(list.map((category) => [category.key, category])),
    [list],
  );
  const book = useMemo(() => groupBook(merchantGroups.rules), [merchantGroups.rules]);
  const health = forecastHealth(forecast);
  const label = formatMonth(forecast.month);
  const nameOf = (key: string) => categories.get(key)?.name ?? "Outros";
  const savings = forecast.inflows > 0 ? forecast.free / forecast.inflows : null;
  // A janela dos índices: os meses fechados ou, sem nenhum, o mês atual (como nos outros meses).
  const windowLabel = freedom.usesMonth
    ? "o mês atual"
    : freedom.windowMonths === 1
      ? "1 mês"
      : `${freedom.windowMonths} meses`;

  const installmentRow = (item: InstallmentItem) => (
    <div className="flex items-center gap-3 px-2 py-1.5">
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-sm font-medium">{item.description}</span>
        <span className="truncate text-footnote text-muted-foreground">
          {item.card} · parcela {item.number} de {item.total} · termina em{" "}
          {formatMonth(item.lastMonth)}
        </span>
      </span>
      <span className="text-sm font-medium tabular-nums">{money(item.amount)}</span>
    </div>
  );
  const byStore = (items: readonly InstallmentItem[]) => (
    <MerchantGroupedList
      entries={items.map((item) => {
        const store = merchantGroup(item.description, book);
        return {
          item,
          key: store.key,
          label: store.label,
          category: item.category,
          amount: item.amount,
        };
      })}
      categories={categories}
      signed={false}
      itemKey={(item) => `${item.id}#${item.number}`}
      renderItem={installmentRow}
    />
  );
  const fixedRow = (item: RecurringItem) => (
    <div className="flex items-center gap-3 px-2 py-1.5">
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-sm font-medium">
          {item.description ?? nameOf(item.category)}
        </span>
        <span className="truncate text-footnote text-muted-foreground">
          {nameOf(item.category)} · fixo, dia {item.day}
        </span>
      </span>
      <span
        className={cn("text-sm font-medium tabular-nums", item.direction === "IN" && "text-gain")}
      >
        <Sensitive>
          {item.direction === "IN" ? "+" : ""}
          {formatBRL(item.amount)}
        </Sensitive>
      </span>
    </div>
  );

  // Para onde vai: as parcelas e as saídas fixas, por categoria, do maior total para o menor.
  const categoryKeys = [
    ...new Set([
      ...forecast.installments.map((item) => item.category),
      ...forecast.recurringOut.map((item) => item.category),
    ]),
  ];
  const byCategory = categoryKeys
    .map((key) => {
      const parcelas = forecast.installments.filter((item) => item.category === key);
      const fixos = forecast.recurringOut.filter((item) => item.category === key);
      return { key, parcelas, fixos, amount: total([...parcelas, ...fixos]) };
    })
    .sort((a, b) => b.amount - a.amount);
  const cards = [...new Set(forecast.installments.map((item) => item.card))].map((card) => {
    const items = forecast.installments.filter((item) => item.card === card);
    return { card, items, amount: total(items) };
  });
  const scale = Math.max(forecast.inflows, forecast.committed);
  const segments = [
    { key: "parcelas", label: "Parcelas", amount: forecast.installmentsTotal, color: "bg-chart-5" },
    {
      key: "fixos",
      label: "Saídas fixas",
      amount: forecast.recurringOutTotal,
      color: "bg-chart-2",
    },
    { key: "livre", label: "Livre", amount: Math.max(0, forecast.free), color: "bg-chart-3" },
  ].filter((segment) => segment.amount > 0);

  return (
    <div className="grid gap-6">
      {/* O topo: o que deve sobrar, como o "Sobrou para investir" dos outros meses. */}
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center gap-2 text-subheadline text-muted-foreground">
            <span className="tile size-6 rounded-sm [--tile:var(--tile-teal)]">
              <WalletIcon className="size-3.5" aria-hidden="true" />
            </span>
            Deve sobrar para investir em {label}
            <span className="rounded-full bg-muted px-2 py-0.5 text-caption font-medium text-foreground">
              Previsão
            </span>
          </div>
          <CardAction>
            <InfoButton title="Como a previsão é feita" label="Sobre a previsão do mês">
              <p>
                Entradas: os proventos da B3 (a média dos 12 últimos meses, ou o que a B3 já
                anunciou para o mês, o que for maior: somar os dois contaria o mesmo pagamento duas
                vezes) e os lançamentos de entrada marcados &quot;repete todo mês&quot;.
              </p>
              <p>
                Saídas: as parcelas das compras já feitas e os lançamentos de saída marcados
                &quot;repete todo mês&quot;.
              </p>
              <p>
                Ficam de fora o que não dá para prever: reembolsos, Pix recebidos e as compras
                novas, que entram quando acontecerem.
              </p>
            </InfoButton>
          </CardAction>
          <div className="text-display tabular-nums">{signed(forecast.free)}</div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <ToneChip tone={health.tone}>{health.label}</ToneChip>
            <span className="text-subheadline text-muted-foreground">
              {forecast.share !== null
                ? `Já comprometido: ${formatPercent(forecast.share, 0)} das entradas previstas.`
                : "Nenhuma entrada prevista para o mês."}
            </span>
          </div>
        </CardHeader>
        <CardContent className="grid gap-6">
          {segments.length > 0 && scale > 0 ? (
            <div className="grid gap-3">
              <div
                role="img"
                aria-label={`Previsão: ${segments
                  .map((segment) => `${segment.label} ${formatPercent(segment.amount / scale, 0)}`)
                  .join(", ")}`}
                className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-muted"
              >
                {segments.map((segment) => (
                  <span
                    key={segment.key}
                    className={cn("h-full min-w-1", segment.color)}
                    style={{ width: `${(segment.amount / scale) * 100}%` }}
                  />
                ))}
              </div>
              <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-footnote">
                {segments.map((segment) => (
                  <li key={segment.key} className="flex items-center gap-1.5">
                    <span aria-hidden="true" className={cn("size-2 rounded-full", segment.color)} />
                    <span className="text-muted-foreground">{segment.label}</span>
                    <span className="font-medium tabular-nums">{money(segment.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {forecast.recurringIn.length === 0 ? (
            <p className="rounded-xl bg-warn/8 px-3 py-2.5 text-footnote dark:bg-warn/10">
              Nenhuma entrada fixa prevista: marque o salário como &quot;repete todo mês&quot; ao
              lançá-lo, para ele entrar na previsão. Por enquanto, as entradas são só os proventos.
            </p>
          ) : null}
          <StatList>
            <StatRow label="Proventos previstos" value={money(forecast.dividends.amount)} />
            <StatRow
              label="Média de 12 meses · anunciados"
              value={
                <>
                  {money(forecast.dividends.average)} · {money(forecast.dividends.announced)}
                </>
              }
            />
            <StatRow label="Entradas fixas" value={money(total(forecast.recurringIn))} />
            <StatRow label="Parcelas" value={money(forecast.installmentsTotal)} />
            <StatRow label="Saídas fixas" value={money(forecast.recurringOutTotal)} />
          </StatList>
        </CardContent>
      </Card>

      {/* Os três cards de apoio, previstos. */}
      <div className="@container">
        <div className="grid gap-4 @min-[720px]:grid-cols-3">
          <MetricCard
            icon={GaugeIcon}
            tile="[--tile:var(--tile-purple)]"
            label="Ritmo previsto"
            value={
              <span>
                {money(forecast.dailyFree)}
                <span className="text-subheadline text-muted-foreground"> por dia</span>
              </span>
            }
          >
            <StatList>
              <StatRow label="Entradas previstas" value={money(forecast.inflows)} />
              <StatRow label="Já comprometido" value={money(forecast.committed)} />
              <StatRow
                label={`Livre (${forecast.daysInMonth} dias)`}
                value={signed(forecast.free)}
              />
            </StatList>
          </MetricCard>
          <MetricCard
            icon={PiggyBankIcon}
            tile="[--tile:var(--tile-indigo)]"
            label="Taxa de poupança prevista"
            value={ratioText(savings)}
          >
            <StatList>
              <StatRow
                label={freedom.usesMonth ? "No mês atual" : `Média de ${windowLabel}`}
                value={ratioText(freedom.savingsRate)}
              />
            </StatList>
          </MetricCard>
          <MetricCard
            icon={FlagIcon}
            tile="[--tile:var(--tile-green)]"
            label={`Proventos pagam (${windowLabel})`}
            value={
              <span>
                {ratioText(freedom.freedom)}
                <span className="text-subheadline text-muted-foreground"> dos gastos</span>
              </span>
            }
          >
            <StatList>
              <StatRow label="Do essencial" value={ratioText(freedom.essentialCovered)} />
            </StatList>
          </MetricCard>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Para onde vai</CardTitle>
          <CardDescription>As parcelas e as saídas fixas previstas, por categoria.</CardDescription>
        </CardHeader>
        <CardContent>
          {byCategory.length === 0 ? (
            <p className="text-footnote text-muted-foreground">Nada comprometido para {label}.</p>
          ) : (
            <ul className="grid">
              {byCategory.map((row) => {
                const category = categories.get(row.key);
                return (
                  <Expandable
                    key={row.key}
                    title={category?.name ?? "Outros gastos"}
                    subtitle={[
                      row.parcelas.length > 0
                        ? count(row.parcelas.length, "parcela", "parcelas")
                        : null,
                      row.fixos.length > 0 ? count(row.fixos.length, "fixo", "fixos") : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    amount={row.amount}
                    share={forecast.committed > 0 ? row.amount / forecast.committed : null}
                    tile={
                      category ? (
                        <CategoryTile icon={category.icon} group={category.group} size="md" />
                      ) : null
                    }
                  >
                    {row.fixos.map((item) => (
                      <div key={item.key}>{fixedRow(item)}</div>
                    ))}
                    {row.parcelas.length > 0 ? byStore(row.parcelas) : null}
                  </Expandable>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClockIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            Lançamentos previstos de {label}
          </CardTitle>
          <CardDescription>
            Os fixos (&quot;repete todo mês&quot;) e as faturas com as parcelas já compradas. Os
            lançamentos de verdade entram quando o mês chegar.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-1">
          {[...forecast.recurringIn, ...forecast.recurringOut]
            .sort((a, b) => a.day - b.day)
            .map((item) => (
              <div key={item.key}>{fixedRow(item)}</div>
            ))}
          <ul className="grid">
            {cards.map((row) => (
              <Expandable
                key={row.card}
                title={`Fatura prevista ${row.card}`}
                subtitle={count(row.items.length, "parcela", "parcelas")}
                amount={row.amount}
                share={null}
                tile={null}
              >
                {byStore(row.items)}
              </Expandable>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

const total = (rows: readonly { amount: number }[]) =>
  rows.reduce((sum, row) => Math.round((sum + row.amount) * 100) / 100, 0);

function Expandable({
  title,
  subtitle,
  amount,
  share,
  tile,
  children,
}: {
  title: string;
  subtitle: string;
  amount: number;
  share: number | null;
  tile: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {tile}
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="truncate text-sm font-medium">{title}</span>
          <span className="text-footnote text-muted-foreground">
            {subtitle}
            {share !== null ? ` · ${formatPercent(share, 0)}` : ""}
          </span>
        </span>
        <span className="text-sm font-medium tabular-nums">{money(amount)}</span>
        <ChevronDownIcon
          aria-hidden="true"
          className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? <div className="mb-2 ml-6 border-l border-border/70 pl-2">{children}</div> : null}
    </li>
  );
}

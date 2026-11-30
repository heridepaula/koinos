"use client";

import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { Disclosure } from "@/shared/components/disclosure";
import { StatList, StatRow } from "@/shared/components/metric";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL, formatMonth, formatPercent } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";
import type { ForecastMonthView, RecurringItem } from "../domain/forecast";
import { installmentRelief, type InstallmentItem } from "../domain/installments";
import { groupBook, merchantGroup } from "../domain/merchant-groups";
import type { CategoryDef } from "../domain/types";
import type { MerchantGroupsView } from "../domain/view";
import { CategoryTile } from "./category-tile";
import { InfoButton } from "./info-button";
import { MerchantGroupedList } from "./merchant-grouped-list";

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

const SHORT = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });
const monthShort = (key: string) => {
  const [year, month] = key.split("-").map(Number);
  return SHORT.format(new Date(Date.UTC(year!, month! - 1, 1))).replace(".", "");
};

/**
 * Um mês futuro (spec 2026-11-29-parcelas-a-vencer §3.1; comitê de 2026-11-29): a mesma frase do mês
 * atual (quanto vai dar para gastar por dia), a escada das parcelas nos meses seguintes com o mês em
 * que elas caem, para onde vai e os lançamentos previstos, fechados. Entradas: os proventos previstos
 * e as entradas fixas; saídas: as parcelas e as saídas fixas. O que não é previsível fica de fora.
 */
export function ForecastMonth({
  forecast,
  forecasts,
  categories: list,
  merchantGroups,
}: {
  forecast: ForecastMonthView;
  /** Todos os meses de previsão, do mais próximo ao mais distante: a escada. */
  forecasts: readonly ForecastMonthView[];
  categories: readonly CategoryDef[];
  merchantGroups: MerchantGroupsView;
}) {
  const categories = useMemo(
    () => new Map<string, CategoryDef>(list.map((category) => [category.key, category])),
    [list],
  );
  const book = useMemo(() => groupBook(merchantGroups.rules), [merchantGroups.rules]);
  const label = formatMonth(forecast.month);
  const nameOf = (key: string) => categories.get(key)?.name ?? "Outros";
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
  const fixedCount = forecast.recurringIn.length + forecast.recurringOut.length;
  const fromHere = forecasts.slice(forecasts.findIndex((item) => item.month === forecast.month));
  const relief = installmentRelief(
    fromHere.map((item) => ({ month: item.month, amount: item.installmentsTotal, items: [] })),
  );

  return (
    <div className="grid gap-6">
      <Card>
        <CardContent className="@container">
          <div className="grid gap-8 @min-[760px]:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] @min-[760px]:items-start">
            <div className="grid content-start gap-4">
              <div className="grid gap-2">
                <h2 className="text-title-1 text-balance tabular-nums">
                  {forecast.inflows === 0 ? (
                    "Nada previsto para entrar."
                  ) : forecast.free < 0 ? (
                    <>
                      Vai faltar <span className="text-loss">{money(-forecast.free)}</span>.
                    </>
                  ) : (
                    <>
                      Pode gastar{" "}
                      <span
                        className={
                          forecast.share !== null && forecast.share > 0.8
                            ? "text-warn"
                            : "text-gain"
                        }
                      >
                        {money(forecast.dailyFree)}
                      </span>{" "}
                      por dia.
                    </>
                  )}
                </h2>
                <div className="text-subheadline text-muted-foreground tabular-nums">
                  {money(forecast.committed)} já comprometidos
                  {forecast.inflows > 0 ? (
                    <> de {money(forecast.inflows)} que devem entrar</>
                  ) : null}{" "}
                  {/* Na mesma linha do texto, também quando ele quebra no iPhone. */}
                  <span className="inline-flex align-middle">
                    <InfoButton title="Como a previsão é feita" label="Sobre a previsão do mês">
                      <StatList>
                        <StatRow
                          label="Proventos previstos"
                          value={money(forecast.dividends.amount)}
                        />
                        <StatRow
                          label="Média de 12 meses · anunciados"
                          value={
                            <>
                              {money(forecast.dividends.average)} ·{" "}
                              {money(forecast.dividends.announced)}
                            </>
                          }
                        />
                        <StatRow
                          label="Entradas fixas"
                          value={money(total(forecast.recurringIn))}
                        />
                        <StatRow label="Parcelas" value={money(forecast.installmentsTotal)} />
                        <StatRow label="Saídas fixas" value={money(forecast.recurringOutTotal)} />
                      </StatList>
                      <p>
                        Entradas: os proventos da B3 (a média dos 12 últimos meses, ou o que a B3 já
                        anunciou para o mês, o que for maior: somar os dois contaria o mesmo
                        pagamento duas vezes) e os lançamentos de entrada marcados &quot;repete todo
                        mês&quot;.
                      </p>
                      <p>
                        Saídas: as parcelas das compras já feitas e os lançamentos de saída marcados
                        &quot;repete todo mês&quot;. Ficam de fora reembolsos, Pix recebidos e
                        compras novas.
                      </p>
                    </InfoButton>
                  </span>
                </div>
              </div>
              {forecast.recurringIn.length === 0 ? (
                <p className="rounded-xl bg-warn/8 px-3 py-2.5 text-footnote dark:bg-warn/10">
                  O salário não está na previsão: marque-o como &quot;repete todo mês&quot; ao
                  lançar.
                </p>
              ) : null}
            </div>
            <InstallmentSteps forecasts={forecasts} month={forecast.month} relief={relief} />
          </div>
        </CardContent>
      </Card>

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
          <CardTitle>Lançamentos previstos</CardTitle>
          <CardDescription>
            {[
              fixedCount > 0 ? count(fixedCount, "fixo", "fixos") : null,
              cards.length > 0 ? `${count(cards.length, "fatura", "faturas")} com parcelas` : null,
            ]
              .filter(Boolean)
              .join(" · ") || "Nada previsto"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Disclosure summary="Conferir" summaryClassName="text-muted-foreground">
            <div className="grid gap-1">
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
            </div>
          </Disclosure>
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

/**
 * A escada das parcelas (comitê de 2026-11-29, conceito da Kare): um degrau por mês de previsão com
 * as parcelas daquela fatura, o mês na tela destacado. Cada degrau leva ao mês dele. Embaixo, o mês
 * em que as parcelas caem pela metade ou mais (`installmentRelief`): o momento da tela.
 */
function InstallmentSteps({
  forecasts,
  month,
  relief,
}: {
  forecasts: readonly ForecastMonthView[];
  month: string;
  relief: { month: string; amount: number; freed: number } | null;
}) {
  const highest = Math.max(0, ...forecasts.map((item) => item.installmentsTotal));
  return (
    <section className="grid min-w-0 gap-3" aria-label="As parcelas nos próximos meses">
      <h3 className="text-subheadline text-muted-foreground">As parcelas nos próximos meses</h3>
      <ol className="flex h-32 items-end gap-1">
        {forecasts.map((item) => {
          const selected = item.month === month;
          const height = highest > 0 ? Math.max(4, (item.installmentsTotal / highest) * 100) : 4;
          return (
            <li key={item.month} className="flex h-full min-w-0 flex-1 flex-col justify-end">
              <Link
                href={`/fluxo-de-caixa?mes=${item.month}`}
                aria-current={selected ? "page" : undefined}
                aria-label={`${formatMonth(item.month)}: ${formatBRL(item.installmentsTotal)} em parcelas`}
                title={`${formatMonth(item.month)} · ${formatBRL(item.installmentsTotal)}`}
                className="group flex h-full flex-col justify-end rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span
                  className={cn(
                    "block rounded-t-md transition-colors duration-150",
                    selected ? "bg-chart-5" : "bg-chart-5/35 group-hover:bg-chart-5/60",
                  )}
                  style={{ height: `${height}%` }}
                />
              </Link>
            </li>
          );
        })}
      </ol>
      <ol className="flex gap-1" aria-hidden="true">
        {forecasts.map((item) => (
          <li
            key={item.month}
            className={cn(
              "min-w-0 flex-1 truncate text-center text-caption capitalize",
              item.month === month ? "font-semibold text-foreground" : "text-muted-foreground",
            )}
          >
            {monthShort(item.month)}
          </li>
        ))}
      </ol>
      <p className="text-footnote text-muted-foreground">
        {relief ? (
          <>
            Em <span className="text-foreground">{formatMonth(relief.month)}</span>, caem para{" "}
            {money(relief.amount)}: <span className="text-gain">{money(relief.freed)}</span> a menos
            por mês.
          </>
        ) : (
          "As parcelas seguem perto disso nos próximos meses."
        )}
      </p>
    </section>
  );
}

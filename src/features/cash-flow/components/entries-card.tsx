"use client";

import { ChevronRightIcon, PlusIcon, RepeatIcon } from "lucide-react";
import Link from "next/link";
import { useAction } from "next-safe-action/hooks";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Disclosure } from "@/shared/components/disclosure";
import { Sensitive } from "@/shared/components/sensitive";
import { useTabBarAction } from "@/shared/components/tab-bar-action";
import { actionErrorMessage } from "@/shared/lib/action-error";
import { formatBRL, formatTradeDate } from "@/shared/lib/format";
import { toIsoDate, todayTradeDate } from "@/shared/lib/time";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { Spinner } from "@/shared/ui/spinner";
import { launchRecurringAction } from "../actions";
import { newEntryDate } from "../domain/calendar";
import { B3_CATEGORY } from "../domain/categories";
import type { CardBillView } from "../domain/card-month";
import { groupBook } from "../domain/merchant-groups";
import type { CashEntry, CategoryDef } from "../domain/types";
import type { ConfiguredCashFlowView } from "../domain/view";
import { BankInflowsDialog } from "./bank-inflows-dialog";
import { BankOutflowsDialog, CardBillDialog } from "./card-bill-dialog";
import { CategoryTile } from "./category-tile";
import { EntryDialog } from "./entry-dialog";
import { billSubtitle, dividendsHref, launchedText } from "./format";

const dayLabel = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** Os lançamentos agrupados por dia, do mais novo ao mais velho (a ordem já vem do servidor). */
function byDay(entries: readonly CashEntry[]): { day: string; date: Date; items: CashEntry[] }[] {
  const days = new Map<string, { day: string; date: Date; items: CashEntry[] }>();
  for (const entry of entries) {
    const day = entry.date.toISOString().slice(0, 10);
    const group = days.get(day) ?? { day, date: entry.date, items: [] };
    group.items.push(entry);
    days.set(day, group);
  }
  return [...days.values()];
}

/** Quantos lançamentos a lista mostra antes do "Ver todos". */
const SHOWN_ENTRIES = 10;

function Amount({ entry }: { entry: Pick<CashEntry, "direction" | "amount"> }) {
  const income = entry.direction === "IN";
  return (
    <span className={cn("font-medium tabular-nums", income && "text-gain")}>
      <Sensitive>
        {income ? "+" : "−"}
        {formatBRL(entry.amount)}
      </Sensitive>
    </span>
  );
}

/**
 * Os lançamentos do mês (spec §9.2, item 4): a linha automática dos proventos da B3 no topo, depois
 * os lançamentos por dia. Clicar numa linha abre o formulário preenchido; "Novo lançamento" também
 * é o botão redondo da tab bar no iPhone.
 */
export function EntriesCard({
  view,
}: {
  view: Pick<
    ConfiguredCashFlowView,
    | "month"
    | "isCurrent"
    | "entries"
    | "categories"
    | "b3"
    | "suggestions"
    | "cards"
    | "bank"
    | "bankIn"
    | "merchantGroups"
  >;
}) {
  const categories = useMemo(
    () => new Map<string, CategoryDef>(view.categories.map((category) => [category.key, category])),
    [view.categories],
  );
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CashEntry | null>(null);
  const [newDate, setNewDate] = useState("");
  // Pelo id: depois de trocar uma categoria ou um grupo, a folha lê a fatura nova.
  const [billId, setBillId] = useState<string | null>(null);
  const bill: CardBillView | null = view.cards.bills.find((item) => item.id === billId) ?? null;
  const book = useMemo(() => groupBook(view.merchantGroups.rules), [view.merchantGroups.rules]);
  const [billOpen, setBillOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [bankInOpen, setBankInOpen] = useState(false);
  const openNew = () => {
    // No evento, nunca no render: hoje em São Paulo, ou o último dia do mês passado que está na tela.
    setNewDate(toIsoDate(newEntryDate(view.month, todayTradeDate(new Date()))));
    setEditing(null);
    setOpen(true);
  };
  const openEntry = (entry: CashEntry) => {
    setEditing(entry);
    setOpen(true);
  };
  useTabBarAction({ label: "Novo lançamento", icon: PlusIcon, onPress: openNew });

  const launch = useAction(launchRecurringAction, {
    onSuccess: ({ data }) => toast.success(launchedText(data?.count ?? 0)),
    onError: ({ error }) => toast.error(actionErrorMessage(error)),
  });

  // "Ver todos" fica na URL (?lancamentos=todos), como as outras listas, para sobreviver ao recarregar.
  const [expanded, setExpanded] = useQueryState(
    "lancamentos",
    parseAsStringLiteral(["todos"]).withOptions({ history: "replace" }),
  );
  const showAll = expanded === "todos" || view.entries.length <= SHOWN_ENTRIES;
  const days = byDay(showAll ? view.entries : view.entries.slice(0, SHOWN_ENTRIES));
  // As linhas automáticas: os proventos da B3, as faturas e as duas da conta corrente.
  const automatic =
    1 +
    view.cards.bills.length +
    (view.bankIn && view.bankIn.items.length > 0 ? 1 : 0) +
    (view.bank && view.bank.count > 0 ? 1 : 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Lançamentos</CardTitle>
        <CardDescription>
          {automatic} {automatic === 1 ? "automático" : "automáticos"} ·{" "}
          {view.entries.length === 0 ? "nada lançado à mão" : `${view.entries.length} à mão`}
        </CardDescription>
        <CardAction className="flex flex-wrap items-center justify-end gap-2">
          {view.isCurrent && view.suggestions.length > 0 ? (
            <Button
              variant="outline"
              disabled={launch.isPending}
              onClick={() => launch.execute({ month: view.month })}
            >
              {launch.isPending ? <Spinner /> : <RepeatIcon />}
              Lançar fixos ({view.suggestions.length})
            </Button>
          ) : null}
          {/* No iPhone, o botão redondo da tab bar é o "Novo lançamento". */}
          <Button onClick={openNew} className="max-md:hidden">
            <PlusIcon />
            Novo lançamento
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {/* Comitê de 2026-11-29: a lista é conferência, não leitura; fica fechada até ser pedida. */}
        <Disclosure summary="Conferir" summaryClassName="text-muted-foreground">
          <div className="grid gap-4">
            <Link
              href={dividendsHref(view.month)}
              className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-muted/60"
            >
              <CategoryTile icon={B3_CATEGORY.icon} group={B3_CATEGORY.group} b3 size="md" />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="text-sm font-medium">Proventos B3</span>
                <span className="text-footnote text-muted-foreground">
                  {view.b3.count === 0
                    ? "Nada neste mês ainda; chegam com o extrato da B3."
                    : `${view.b3.count} ${view.b3.count === 1 ? "pagamento" : "pagamentos"}`}
                  {view.b3.asOf ? ` · extrato da B3 de ${formatTradeDate(view.b3.asOf)}` : ""}
                </span>
              </span>
              <Amount entry={{ direction: "IN", amount: view.b3.amount }} />
              <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            </Link>

            {view.cards.bills.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setBillId(item.id);
                  setBillOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <CategoryTile icon="credit-card" group="estilo" size="md" />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate text-sm font-medium">Fatura {item.card}</span>
                  <span className="text-footnote text-muted-foreground">{billSubtitle(item)}</span>
                  {/* O adiantado durante o ciclo, como o app do banco mostra: o total a pagar é menor
                  por ele, mas as compras contam no gasto da fatura. */}
                  {item.paidBefore > 0 ? (
                    <span className="text-footnote text-muted-foreground">
                      <Sensitive>{formatBRL(item.paidBefore)}</Sensitive> adiantados
                      {item.passThrough > 0 ? (
                        <>
                          {" "}
                          (<Sensitive>{formatBRL(item.passThrough)}</Sensitive> de repasse)
                        </>
                      ) : null}{" "}
                      · a pagar <Sensitive>{formatBRL(item.totalAmount)}</Sensitive>
                    </span>
                  ) : null}
                </span>
                <Amount entry={{ direction: "OUT", amount: item.spending }} />
                <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              </button>
            ))}

            {/* As entradas da conta (spec cartões §15): o reembolso do plano conta sozinho. */}
            {view.bankIn && view.bankIn.items.length > 0 ? (
              <button
                type="button"
                onClick={() => setBankInOpen(true)}
                className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <CategoryTile icon="banknote" group="eventual" size="md" />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate text-sm font-medium">Entradas da conta</span>
                  <span className="text-footnote text-muted-foreground">
                    {view.bankIn.count === 1 ? "1 contada" : `${view.bankIn.count} contadas`}
                    {view.bankIn.ignored > 0
                      ? ` · ${view.bankIn.ignored} ${view.bankIn.ignored === 1 ? "ignorada" : "ignoradas"}`
                      : ""}
                  </span>
                </span>
                <Amount entry={{ direction: "IN", amount: view.bankIn.amount }} />
                <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              </button>
            ) : null}

            {view.bank && view.bank.count > 0 ? (
              <button
                type="button"
                onClick={() => setBankOpen(true)}
                className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <CategoryTile icon="banknote" group="essencial" size="md" />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate text-sm font-medium">Pix e boletos da conta</span>
                  <span className="text-footnote text-muted-foreground">
                    {view.bank.count === 1 ? "1 saída" : `${view.bank.count} saídas`} da conta
                    corrente
                  </span>
                </span>
                <Amount entry={{ direction: "OUT", amount: view.bank.amount }} />
                <ChevronRightIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              </button>
            ) : null}

            {days.map((group) => (
              <section key={group.day} className="grid gap-1">
                <h3 className="px-2 text-footnote font-medium text-muted-foreground first-letter:uppercase">
                  {dayLabel.format(group.date)}
                </h3>
                <ul className="grid gap-1">
                  {group.items.map((entry) => {
                    const category = categories.get(entry.category);
                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          onClick={() => openEntry(entry)}
                          className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                          {category ? (
                            <CategoryTile icon={category.icon} group={category.group} size="md" />
                          ) : (
                            <CategoryTile
                              icon={entry.direction === "IN" ? "coins" : "receipt"}
                              group={entry.direction === "IN" ? "eventual" : "estilo"}
                              size="md"
                            />
                          )}
                          <span className="grid min-w-0 flex-1 gap-0.5">
                            <span className="truncate text-sm font-medium">
                              {category?.name ?? "Sem categoria"}
                            </span>
                            <span className="flex flex-wrap items-center gap-1.5 text-footnote text-muted-foreground">
                              {entry.description ? (
                                <span className="truncate">{entry.description}</span>
                              ) : null}
                              {entry.recurring ? (
                                <span className="rounded-full bg-muted px-1.5 py-0.5 text-caption">
                                  fixo
                                </span>
                              ) : null}
                              {entry.source === "TURNOVER" ? (
                                <span className="rounded-full bg-muted px-1.5 py-0.5 text-caption">
                                  virada
                                </span>
                              ) : null}
                            </span>
                          </span>
                          <Amount entry={entry} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}

            {view.entries.length > SHOWN_ENTRIES ? (
              <Button
                variant="outline"
                className="w-fit"
                onClick={() => void setExpanded(expanded === "todos" ? null : "todos")}
              >
                {expanded === "todos" ? "Mostrar menos" : `Ver todos (${view.entries.length})`}
              </Button>
            ) : null}
          </div>
        </Disclosure>
      </CardContent>
      {view.bank ? (
        <BankOutflowsDialog
          items={view.bank.items}
          amount={view.bank.amount}
          open={bankOpen}
          onOpenChange={setBankOpen}
          categories={categories}
        />
      ) : null}
      {view.bankIn ? (
        <BankInflowsDialog
          items={view.bankIn.items}
          amount={view.bankIn.amount}
          open={bankInOpen}
          onOpenChange={setBankInOpen}
          categories={categories}
        />
      ) : null}
      <CardBillDialog
        bill={bill}
        open={billOpen}
        onOpenChange={setBillOpen}
        categories={categories}
        book={book}
      />
      <EntryDialog
        open={open}
        onOpenChange={setOpen}
        entry={editing}
        defaultDate={newDate}
        categories={categories}
      />
    </Card>
  );
}

import { useState, type ReactNode } from "react";
import { Sensitive } from "@/shared/components/sensitive";
import { formatBRL } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/shared/ui/responsive-dialog";
import { SegmentedControl } from "@/shared/ui/segmented-control";
import type { CardBillView, CardItemView } from "../domain/card-month";
import { merchantGroup, type GroupBook } from "../domain/merchant-groups";
import type { CategoryDef } from "../domain/types";
import { CardCategoryDialog } from "./card-category-dialog";
import { CategoryTile } from "./category-tile";
import { billSubtitle } from "./format";
import { MerchantGroupedList } from "./merchant-grouped-list";

// Só usado dentro da lista de lançamentos (cliente): sem "use client" próprio.

const money = (value: number) => <Sensitive>{formatBRL(value)}</Sensitive>;

const dayLabel = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
});

function Row({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <span className="grid gap-0.5">
        <span>{label}</span>
        {note ? <span className="text-footnote text-muted-foreground">{note}</span> : null}
      </span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}

/**
 * A fatura fechada (spec cartões §8): o gasto que entrou no mês, o total a pagar do banco e a
 * diferença explicada, o gasto por categoria e as compras, cada uma com a categoria para trocar.
 */
export function CardBillDialog({
  bill,
  open,
  onOpenChange,
  categories,
  book,
}: {
  bill: CardBillView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: ReadonlyMap<string, CategoryDef>;
  /** As decisões de grupo do dono: as compras da fatura ficam agrupadas por loja (§14). */
  book: GroupBook;
}) {
  if (!bill) return null;
  const nameOf = (key: string) => categories.get(key)?.name ?? "Outros gastos";
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-2xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Fatura {bill.card}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{billSubtitle(bill)}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="grid gap-6">
          <section className="grid divide-y divide-border/60">
            <Row label="Gasto da fatura" value={money(bill.spending)} note="O que entra no mês." />
            {bill.split.installments > 0 ? (
              <>
                <Row
                  label="Gasto novo"
                  value={money(bill.split.newSpend)}
                  note="Compras à vista e 1ª parcela das compras deste ciclo."
                />
                <Row
                  label="Parcelas já feitas"
                  value={money(bill.split.installments)}
                  note="Da 2ª parcela em diante, de compras de faturas anteriores."
                />
              </>
            ) : null}
            {bill.other !== 0 ? (
              <Row
                label="Outros da fatura"
                value={money(bill.other)}
                note="Cobrado pelo banco sem aparecer como compra. Entra em Outros gastos."
              />
            ) : null}
            <Row label="Total a pagar no banco" value={money(bill.totalAmount)} />
            {bill.paidBefore > 0 ? (
              <p className="py-1.5 text-footnote text-muted-foreground">
                {money(bill.paidBefore)} já pagos antes do fechamento: saíram da conta durante o
                ciclo e por isso o total a pagar é menor que o gasto.
              </p>
            ) : null}
            {bill.passThrough > 0 ? (
              <Row
                label="Repasses"
                value={money(bill.passThrough)}
                note="Compras para outras pessoas, devolvidas e adiantadas na fatura: fora do gasto."
              />
            ) : null}
            {!bill.reconciled ? (
              <p className="py-1.5 text-footnote text-muted-foreground">
                Sem a fatura anterior ou os pagamentos dela, o gasto é a soma das compras menos os
                estornos.
              </p>
            ) : null}
          </section>

          <section className="grid gap-1">
            <h3 className="text-headline">Por categoria</h3>
            <ul className="grid">
              {bill.lines.map((line) => {
                const category = categories.get(line.category);
                return (
                  <li key={line.category} className="flex items-center gap-3 py-1 text-sm">
                    {category ? <CategoryTile icon={category.icon} group={category.group} /> : null}
                    <span className="flex-1">{nameOf(line.category)}</span>
                    <span className="tabular-nums">{money(line.amount)}</span>
                  </li>
                );
              })}
            </ul>
          </section>

          <CardItemsList
            title={`Compras (${bill.items.length})`}
            items={bill.items}
            categories={categories}
            book={book}
          />
        </ResponsiveDialogBody>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

type View = "grupos" | "data";

/**
 * As compras (ou saídas da conta), cada uma com a categoria para trocar. Com `book` (as compras do
 * cartão), ficam agrupadas por loja, com a opção de ver por data (spec cartões §14).
 */
export function CardItemsList({
  title,
  items,
  categories,
  book,
}: {
  title: string;
  items: readonly CardItemView[];
  categories: ReadonlyMap<string, CategoryDef>;
  book?: GroupBook;
}) {
  const [editing, setEditing] = useState<CardItemView | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [view, setView] = useState<View>("grupos");
  const nameOf = (key: string) => categories.get(key)?.name ?? "Outros gastos";
  const grouped = book !== undefined && view === "grupos";
  // Os grupos que existem nesta lista: as opções de "Juntar com" na folha da compra.
  const groupLabels = book
    ? [...new Set(items.map((item) => merchantGroup(item.description, book).label))].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      )
    : [];
  const row = (item: CardItemView) => {
    const category = categories.get(item.category);
    const refund = item.kind === "REFUND";
    return (
      <button
        type="button"
        onClick={() => {
          setEditing(item);
          setEditOpen(true);
        }}
        className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {category ? <CategoryTile icon={category.icon} group={category.group} size="md" /> : null}
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="truncate text-sm font-medium">{item.description}</span>
          <span className="text-footnote text-muted-foreground">
            {dayLabel.format(item.day)} · {nameOf(item.category)}
            {item.installment ? ` · parcela ${item.installment}` : ""}
            {refund ? " · estorno" : ""}
            {item.passThrough ? " · repasse, fora dos gastos" : ""}
          </span>
        </span>
        <span
          className={cn(
            "font-medium tabular-nums",
            refund && "text-gain",
            item.passThrough && "text-muted-foreground line-through",
          )}
        >
          <Sensitive>
            {refund ? "+" : "−"}
            {formatBRL(Math.abs(item.amount))}
          </Sensitive>
        </span>
      </button>
    );
  };
  return (
    <section className="grid gap-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-headline">{title}</h3>
        {book ? (
          <SegmentedControl
            label="Ver as compras"
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "grupos", label: "Por loja" },
              { value: "data", label: "Por data" },
            ]}
          />
        ) : null}
      </div>
      <p className="text-footnote text-muted-foreground">
        {grouped
          ? "As compras do mesmo lugar ficam juntas: toque na loja para abrir, e numa compra para trocar a categoria ou o grupo."
          : "Toque numa linha para trocar a categoria."}
      </p>
      {grouped ? (
        <MerchantGroupedList
          entries={items.map((item) => {
            const group = merchantGroup(item.description, book);
            return {
              item,
              key: group.key,
              label: group.label,
              category: item.category,
              // O repasse aparece no grupo, mas não soma no total dele.
              amount: item.passThrough ? 0 : item.amount,
            };
          })}
          categories={categories}
          itemKey={(item) => item.id}
          renderItem={row}
        />
      ) : (
        <ul className="grid">
          {items.map((item) => (
            <li key={item.id}>{row(item)}</li>
          ))}
        </ul>
      )}
      <CardCategoryDialog
        item={editing}
        open={editOpen}
        onOpenChange={setEditOpen}
        categories={categories}
        book={book}
        groupLabels={groupLabels}
      />
    </section>
  );
}

/** As saídas da conta corrente no mês (Pix e boletos, spec cartões §12). */
export function BankOutflowsDialog({
  items,
  amount,
  open,
  onOpenChange,
  categories,
}: {
  items: readonly CardItemView[];
  amount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: ReadonlyMap<string, CategoryDef>;
}) {
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-2xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Pix e boletos da conta</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            As saídas da conta corrente no mês, sem o pagamento da fatura do cartão, as
            transferências entre contas suas e os investimentos.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="grid gap-6">
          <section className="grid divide-y divide-border/60">
            <Row label="Total no mês" value={money(amount)} note="Cada saída conta no dia dela." />
          </section>
          <CardItemsList title={`Saídas (${items.length})`} items={items} categories={categories} />
        </ResponsiveDialogBody>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

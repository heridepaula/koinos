import type { Metadata } from "next";
import { Suspense } from "react";
import { getCashFlowView } from "@/features/cash-flow/server";
import {
  BreakdownCard,
  CashFlowSetup,
  CashFlowSummaryCards,
  EntriesCard,
  SettingsDialog,
  TurnoverCard,
} from "@/features/cash-flow/ui";
import { MonthPicker } from "@/features/portfolio/ui";
import { PageHeader } from "@/shared/components/page-header";
import { CardSkeleton } from "@/shared/components/skeletons";

export const metadata: Metadata = { title: "Fluxo de caixa" };

export default function CashFlowPage({ searchParams }: PageProps<"/fluxo-de-caixa">) {
  return (
    <>
      <PageHeader
        title="Fluxo de caixa"
        description="Entradas, saídas e o que sobra para aportar."
      />
      <div className="mt-6">
        {/* searchParams é dado da requisição: fica dentro de <Suspense>. */}
        <Suspense fallback={<CardSkeleton height="h-96" />}>
          <CashFlowContent searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}

async function CashFlowContent({
  searchParams,
}: Pick<PageProps<"/fluxo-de-caixa">, "searchParams">) {
  const params = await searchParams;
  const view = await getCashFlowView(typeof params.mes === "string" ? params.mes : null);
  if (!view.configured) return <CashFlowSetup currentMonth={view.currentMonth} />;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthPicker month={view.month} months={view.months} />
        {/* No iPhone, o Configurar fica no fim da página. */}
        <SettingsDialog
          settings={view.settings}
          categories={view.categories}
          currentMonth={view.currentMonth}
          cardSetup={view.cardSetup}
          className="max-md:hidden"
        />
      </div>
      {view.turnover ? (
        <TurnoverCard turnover={view.turnover} yieldSource={view.yieldSource} />
      ) : null}
      <CashFlowSummaryCards view={view} />
      {/* Só o que a lista usa vai para o navegador. */}
      <EntriesCard
        view={{
          month: view.month,
          isCurrent: view.isCurrent,
          entries: view.entries,
          categories: view.categories,
          b3: view.b3,
          suggestions: view.suggestions,
          cards: view.cards,
          bank: view.bank,
        }}
      />
      <BreakdownCard view={view} />
      <SettingsDialog
        settings={view.settings}
        categories={view.categories}
        currentMonth={view.currentMonth}
        cardSetup={view.cardSetup}
        className="w-full md:hidden"
      />
    </div>
  );
}

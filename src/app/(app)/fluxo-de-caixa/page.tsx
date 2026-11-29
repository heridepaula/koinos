import type { Metadata } from "next";
import { Suspense } from "react";
import { getCashFlowView } from "@/features/cash-flow/server";
import {
  BreakdownCard,
  CashFlowSetup,
  CashFlowSummaryCards,
  EntriesCard,
  HeroCard,
  InstallmentsCard,
  MerchantReview,
  SettingsDialog,
  TurnoverCard,
  VillainsCard,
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
  // A ordem (spec redesign §4): a virada, a resposta do mês, os números de apoio, para onde foi e,
  // por último, os lançamentos.
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthPicker month={view.month} months={view.months} />
        <SettingsDialog
          settings={view.settings}
          categories={view.categories}
          currentMonth={view.currentMonth}
          cardSetup={view.cardSetup}
        />
      </div>
      {view.turnover ? (
        <TurnoverCard turnover={view.turnover} yieldSource={view.yieldSource} />
      ) : null}
      {/* O alerta do agrupamento das compras: divergências do Gemini e sugestões (§14). */}
      <MerchantReview groups={view.merchantGroups} />
      {/* Só o que cada card usa vai para o navegador. */}
      <HeroCard
        view={{
          month: view.month,
          isCurrent: view.isCurrent,
          cashMonth: view.cashMonth,
          pacing: view.pacing,
          budgetUse: view.budgetUse,
          freedom: view.freedom,
          opportunity: view.opportunity,
          yieldSource: view.yieldSource,
          history: view.history,
          turnover: view.turnover,
        }}
      />
      <CashFlowSummaryCards view={view} />
      {/* As parcelas a vencer olham para a frente: só no mês atual. */}
      {view.isCurrent ? (
        <InstallmentsCard
          view={{
            installments: view.installments,
            settings: view.settings,
            categories: view.categories,
            merchantGroups: view.merchantGroups,
          }}
        />
      ) : null}
      <BreakdownCard
        view={{
          month: view.month,
          cashMonth: view.cashMonth,
          categories: view.categories,
          ledgerCheck: view.ledgerCheck,
          history: view.history,
        }}
      />
      <VillainsCard
        view={{
          month: view.month,
          isCurrent: view.isCurrent,
          categories: view.categories,
          cashMonth: view.cashMonth,
          spendItems: view.spendItems,
        }}
      />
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
          bankIn: view.bankIn,
          merchantGroups: view.merchantGroups,
        }}
      />
    </div>
  );
}

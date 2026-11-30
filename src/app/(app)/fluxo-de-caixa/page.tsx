import type { Metadata } from "next";
import { Suspense } from "react";
import { getCashFlowView } from "@/features/cash-flow/server";
import {
  BreakdownCard,
  CashFlowSetup,
  EntriesCard,
  HeroCard,
  ForecastMonth,
  MerchantReview,
  MonthTitlePicker,
  SettingsDialog,
  TurnoverCard,
} from "@/features/cash-flow/ui";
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
  const requested = typeof params.mes === "string" ? params.mes : null;
  const view = await getCashFlowView(requested);
  if (!view.configured) return <CashFlowSetup currentMonth={view.currentMonth} />;
  // O mês é o título da tela e abre o ano em grade; as previsões (spec parcelas-a-vencer §3.1) ficam
  // numa fila própria, "Próximos meses" (comitê de 2026-11-29).
  const forecastMonth = view.forecasts.find((item) => item.month === requested) ?? null;
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <MonthTitlePicker
        month={forecastMonth?.month ?? view.month}
        months={view.months}
        forecasts={view.forecasts.map((item) => item.month)}
        currentMonth={view.currentMonth}
      />
      <SettingsDialog
        settings={view.settings}
        categories={view.categories}
        currentMonth={view.currentMonth}
        cardSetup={view.cardSetup}
      />
    </div>
  );
  if (forecastMonth) {
    return (
      <div className="grid gap-6">
        {header}
        <ForecastMonth
          forecast={forecastMonth}
          forecasts={view.forecasts}
          categories={view.categories}
          merchantGroups={view.merchantGroups}
        />
      </div>
    );
  }
  // A ordem (spec redesign §4): a virada, a resposta do mês, os números de apoio, para onde foi e,
  // por último, os lançamentos.
  return (
    <div className="grid gap-6">
      {header}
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
          budget: view.budget,
          spending: view.spending,
          daily: view.daily,
          freedom: view.freedom,
          opportunity: view.opportunity,
          yieldSource: view.yieldSource,
          history: view.history,
          turnover: view.turnover,
          carriedInstallments: view.carriedInstallments,
          categories: view.categories,
        }}
      />
      <BreakdownCard
        view={{
          month: view.month,
          cashMonth: view.cashMonth,
          categories: view.categories,
          ledgerCheck: view.ledgerCheck,
          history: view.history,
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

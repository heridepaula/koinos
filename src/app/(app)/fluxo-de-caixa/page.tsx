import { CalendarCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCashFlowView } from "@/features/cash-flow/server";
import {
  BreakdownCard,
  CashFlowSetup,
  CashFlowSummaryCards,
  EntriesCard,
  HeroCard,
  ForecastMonth,
  MerchantReview,
  SettingsDialog,
  TurnoverCard,
  VillainsCard,
} from "@/features/cash-flow/ui";
import { MonthPicker } from "@/features/portfolio/ui";
import { PageHeader } from "@/shared/components/page-header";
import { formatMonth } from "@/shared/lib/format";
import { CardSkeleton } from "@/shared/components/skeletons";
import { Button } from "@/shared/ui/button";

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
  // Os meses futuros com parcelas a vencer entram no mesmo seletor, como previsão (spec
  // parcelas-a-vencer §3): o mais novo primeiro, como os outros.
  // Os meses de previsão (spec parcelas-a-vencer §3.1) entram no mesmo seletor, o mais novo
  // primeiro, como os outros.
  const forecast = view.forecasts.toReversed();
  const forecastMonth = forecast.find((item) => item.month === requested) ?? null;
  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2 max-md:w-full">
        <MonthPicker
          month={forecastMonth?.month ?? view.month}
          months={[...forecast.map((item) => item.month), ...view.months]}
          labels={Object.fromEntries(
            forecast.map((item) => [item.month, `${formatMonth(item.month)} (previsão)`]),
          )}
        />
        {/* Num mês passado ou de previsão, um toque volta ao mês corrente. */}
        {forecastMonth || !view.isCurrent ? (
          <Button variant="outline" nativeButton={false} render={<Link href="/fluxo-de-caixa" />}>
            <CalendarCheckIcon />
            Mês atual ({formatMonth(view.currentMonth)})
          </Button>
        ) : null}
      </div>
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
          freedom={view.freedom}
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
          budgetUse: view.budgetUse,
          freedom: view.freedom,
          opportunity: view.opportunity,
          yieldSource: view.yieldSource,
          history: view.history,
          turnover: view.turnover,
          carriedInstallments: view.carriedInstallments,
          categories: view.categories,
        }}
      />
      <CashFlowSummaryCards view={view} />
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

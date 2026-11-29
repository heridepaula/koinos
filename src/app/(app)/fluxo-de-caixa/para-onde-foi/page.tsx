import { ArrowLeftIcon, CalendarCheckIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCashFlowView } from "@/features/cash-flow/server";
import { BreakdownPage } from "@/features/cash-flow/ui";
import { MonthPicker } from "@/features/portfolio/ui";
import { PageHeader } from "@/shared/components/page-header";
import { CardSkeleton } from "@/shared/components/skeletons";
import { formatMonth } from "@/shared/lib/format";
import { Button } from "@/shared/ui/button";

export const metadata: Metadata = { title: "Para onde foi" };

/**
 * "Para onde foi" em página própria (spec 2026-11-29-para-onde-foi-pagina): fora do menu, aberta
 * pelos links do card da página do fluxo de caixa, com `?mes=` e `?abrir=`.
 */
export default function BreakdownRoute({
  searchParams,
}: PageProps<"/fluxo-de-caixa/para-onde-foi">) {
  return (
    <>
      <PageHeader
        title="Para onde foi"
        description="Cada real do mês, por categoria e por loja."
        actions={
          <Button variant="outline" nativeButton={false} render={<Link href="/fluxo-de-caixa" />}>
            <ArrowLeftIcon />
            Fluxo de caixa
          </Button>
        }
        mobileActions={false}
      />
      <div className="mt-6">
        {/* searchParams é dado da requisição: fica dentro de <Suspense>. */}
        <Suspense fallback={<CardSkeleton height="h-96" />}>
          <BreakdownContent searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}

async function BreakdownContent({
  searchParams,
}: Pick<PageProps<"/fluxo-de-caixa/para-onde-foi">, "searchParams">) {
  const params = await searchParams;
  const view = await getCashFlowView(typeof params.mes === "string" ? params.mes : null);
  if (!view.configured) redirect("/fluxo-de-caixa");
  return (
    <div className="@container grid gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <MonthPicker month={view.month} months={view.months} />
        {view.isCurrent ? null : (
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link href="/fluxo-de-caixa/para-onde-foi" />}
          >
            <CalendarCheckIcon />
            Mês atual ({formatMonth(view.currentMonth)})
          </Button>
        )}
      </div>
      {/* Só o que a página usa vai para o navegador. */}
      <BreakdownPage
        view={{
          month: view.month,
          cashMonth: view.cashMonth,
          categories: view.categories,
          ledgerCheck: view.ledgerCheck,
          history: view.history,
          spendItems: view.spendItems,
          incomeItems: view.incomeItems,
          entries: view.entries,
          cards: view.cards,
          merchantGroups: view.merchantGroups,
          carriedInstallments: view.carriedInstallments,
        }}
      />
    </div>
  );
}

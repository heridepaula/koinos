import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCashFlowView } from "@/features/cash-flow/server";
import { MonthTitlePicker, SpendingPage } from "@/features/cash-flow/ui";
import { PageHeader } from "@/shared/components/page-header";
import { CardSkeleton } from "@/shared/components/skeletons";
import { Button } from "@/shared/ui/button";

export const metadata: Metadata = { title: "Gastos" };

/**
 * Gastos (comitê de 2026-11-29; antes "Para onde foi", spec 2026-11-29-para-onde-foi-pagina): fora
 * do menu, aberta pelo card "Para onde foi" do fluxo de caixa, com `?mes=` e `?abrir=`.
 */
export default function SpendingRoute({ searchParams }: PageProps<"/fluxo-de-caixa/gastos">) {
  return (
    <>
      <PageHeader
        title="Gastos"
        description="O que você comprou no mês, por categoria."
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
          <SpendingContent searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}

async function SpendingContent({
  searchParams,
}: Pick<PageProps<"/fluxo-de-caixa/gastos">, "searchParams">) {
  const params = await searchParams;
  const view = await getCashFlowView(typeof params.mes === "string" ? params.mes : null);
  if (!view.configured) redirect("/fluxo-de-caixa");
  return (
    <div className="@container grid gap-6">
      <MonthTitlePicker
        month={view.month}
        months={view.months}
        forecasts={[]}
        currentMonth={view.currentMonth}
      />
      {/* Só o que a página usa vai para o navegador. */}
      <SpendingPage
        view={{
          month: view.month,
          cashMonth: view.cashMonth,
          categories: view.categories,
          history: view.history,
          byPurchase: view.byPurchase,
          incomeItems: view.incomeItems,
          entries: view.entries,
          merchantGroups: view.merchantGroups,
        }}
      />
    </div>
  );
}

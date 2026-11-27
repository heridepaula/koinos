import type { DividendEntry } from "@/features/transactions";
import { round2 } from "./format";
import { receitaCodesFor } from "./receita-codes";
import type { DividendFiscalItem, FiscalClass } from "./types";

/**
 * Alíquota de IRRF sobre o JCP pela data de pagamento do extrato: 15% até 2025 e 17,5% a partir
 * de 1º/1/2026 (LC 224/2025). A taxa se confirma nos extratos reais (retenção ~15% até 2025 e
 * ~17,4–17,9% em 2026, a diferença vem do arredondamento do bruto por cota). A vigência exata
 * (data do pagamento ou do crédito) não foi confirmada no texto da lei, então a regra usa a data
 * de pagamento do extrato.
 */
export function jcpWithholdingRate(paidAt: Date): number {
  return paidAt.getTime() < Date.UTC(2026, 0, 1) ? 0.15 : 0.175;
}

/**
 * O JCP vem líquido da retenção na fonte, então o bruto é líquido ÷ (1 − taxa), ao centavo (o
 * bruto por cota da B3 pode vir arredondado e não serve de base). Com bruto por cota e
 * quantidade, eles só conferem: `offRange` quando quantidade × bruto por cota × (1 − taxa) difere
 * do líquido em mais de max(R$ 0,05; 1% do líquido). Sem eles não há como conferir.
 */
export function grossUpJcp(
  net: number,
  perShare: number | null = null,
  quantity: number | null = null,
  rate = 0.15,
): { gross: number; withheld: number; offRange: boolean } {
  const gross = round2(net / (1 - rate));
  const withheld = round2(gross - net);
  let offRange = false;
  if (perShare !== null && quantity !== null && perShare > 0 && quantity > 0) {
    const tolerance = Math.max(0.05, Math.abs(net) * 0.01);
    offRange = Math.abs(round2(perShare * quantity * (1 - rate)) - net) > tolerance;
  }
  return { gross, withheld, offRange };
}

/** CNPJ da B3, a fonte pagadora do aluguel de ativos (ela retém e recolhe o IR, IN RFB 1.585, art. 73 §3). */
export const B3_CNPJ = "09.346.601/0001-25";

/** Um pagamento anunciado pela empresa (Fundamentus): o dia e o tipo. */
export type PayKind = { payDate: Date; kind: string };

const DAY_MS = 86_400_000;
/** Dias entre o pagamento da empresa e o crédito do reembolso que ainda contam como o mesmo. */
const REIMBURSE_TOLERANCE_DAYS = 3;

/**
 * De qual provento é o reembolso de uma ação: o tipo que a empresa pagou nesse dia (até 3 dias),
 * pelo histórico do Fundamentus. Dividendo e JCP no mesmo dia, ou nenhum, dão null: não há como
 * saber pela data. O extrato de Movimentação só diz "Reembolso".
 */
export function reimbursedKind(
  payKinds: readonly PayKind[],
  paidAt: Date,
): "DIVIDENDO" | "JCP" | null {
  const kinds = new Set(
    payKinds
      .filter(
        (p) =>
          (p.kind === "DIVIDENDO" || p.kind === "JCP") &&
          Math.abs(p.payDate.getTime() - paidAt.getTime()) <= REIMBURSE_TOLERANCE_DAYS * DAY_MS,
      )
      .map((p) => p.kind as "DIVIDENDO" | "JCP"),
  );
  return kinds.size === 1 ? [...kinds][0] : null;
}

export type UnclassifiedReason = "REEMBOLSO" | "SEM_CLASSE" | "TIPO_FORA_DA_FICHA";

export type UnclassifiedDividend = {
  ticker: string;
  kind: string;
  month: string;
  amount: number;
  reason: UnclassifiedReason;
};

export type YearDividends = {
  exempt: DividendFiscalItem[];
  exclusive: DividendFiscalItem[];
  unclassified: UnclassifiedDividend[];
  jcpOffRange: string[];
};

export function groupYearDividends(input: {
  year: number;
  dividends: readonly DividendEntry[];
  cnpjOf: (ticker: string) => string | null;
  classOf: (ticker: string) => FiscalClass | null;
  /** Pagamentos anunciados de cada ativo (Fundamentus), para saber de qual provento é um reembolso. */
  payKindsOf?: (ticker: string) => readonly PayKind[];
}): YearDividends {
  const { year, dividends, cnpjOf, classOf } = input;
  const payKindsOf = input.payKindsOf ?? (() => []);
  const codes = receitaCodesFor(year);
  const groups = new Map<string, DividendFiscalItem>();
  const unclassified: YearDividends["unclassified"] = [];
  const jcpOffRange = new Set<string>();

  const add = (
    sourceKey: string,
    ticker: string,
    cnpj: string | null,
    kind: "DIVIDENDO" | "RENDIMENTO" | "JCP" | "ALUGUEL",
    net: number,
    perShare: number | null,
    quantity: number | null,
    paidAt: Date,
    reimbursement = false,
  ) => {
    const sheet = kind === "JCP" || kind === "ALUGUEL" ? "EXCLUSIVA" : "ISENTO";
    const receita =
      kind === "JCP"
        ? codes.jcp
        : kind === "ALUGUEL"
          ? codes.aluguel
          : kind === "RENDIMENTO"
            ? codes.rendimentoFii
            : codes.dividendo;
    const key = `${sheet}|${receita.code}|${sourceKey}`;
    const item = groups.get(key) ?? {
      sourceKey,
      tickers: [],
      cnpj,
      sheet,
      receita,
      net: 0,
      gross: 0,
      withheld: 0,
      reimbursed: 0,
      netOnly: kind === "ALUGUEL",
    };
    if (!item.tickers.includes(ticker)) item.tickers.push(ticker);
    if (kind === "JCP") {
      const g = grossUpJcp(net, perShare, quantity, jcpWithholdingRate(paidAt));
      if (g.offRange) jcpOffRange.add(ticker);
      item.gross = round2(item.gross + g.gross);
      item.withheld = round2(item.withheld + g.withheld);
    } else {
      item.gross = round2(item.gross + net);
    }
    item.net = round2(item.net + net);
    if (reimbursement) item.reimbursed = round2(item.reimbursed + net);
    groups.set(key, item);
  };

  for (const d of dividends) {
    if (d.paidAt.getUTCFullYear() !== year) continue;
    const month = `${year}-${String(d.paidAt.getUTCMonth() + 1).padStart(2, "0")}`;
    const out = (reason: UnclassifiedReason) =>
      unclassified.push({ ticker: d.ticker, kind: d.kind, month, amount: d.amount, reason });
    // Aluguel (IN RFB 1.585, arts. 73 e 77): renda fixa, IR retido pela B3 e definitivo. Vai
    // para a tributação exclusiva com a B3 como fonte pagadora, pelo líquido do informe.
    if (d.kind === "ALUGUEL") {
      add(B3_CNPJ, d.ticker, B3_CNPJ, "ALUGUEL", d.amount, null, null, d.paidAt);
      continue;
    }
    const assetClass = classOf(d.ticker);
    if (!assetClass) {
      out("SEM_CLASSE");
      continue;
    }
    // Reembolso (art. 74): o de dividendo é isento; o de JCP vem descontado do IR que a empresa
    // reteria, como o próprio JCP. O de FII é do rendimento (art. 78), isento como ele.
    if (d.kind === "REEMBOLSO") {
      const kind =
        assetClass === "FII" ? "RENDIMENTO" : reimbursedKind(payKindsOf(d.ticker), d.paidAt);
      if (!kind) {
        out("REEMBOLSO");
        continue;
      }
      const cnpj = cnpjOf(d.ticker);
      add(cnpj ?? d.ticker, d.ticker, cnpj, kind, d.amount, null, null, d.paidAt, true);
      continue;
    }
    const known =
      (d.kind === "DIVIDENDO" && assetClass === "ACAO") ||
      (d.kind === "RENDIMENTO" && assetClass === "FII") ||
      (d.kind === "JCP" && assetClass === "ACAO");
    if (!known) {
      out("TIPO_FORA_DA_FICHA");
      continue;
    }
    const cnpj = cnpjOf(d.ticker);
    add(cnpj ?? d.ticker, d.ticker, cnpj, d.kind, d.amount, d.perShare, d.quantity, d.paidAt);
  }

  const items = [...groups.values()].sort((a, b) => a.sourceKey.localeCompare(b.sourceKey));
  return {
    exempt: items.filter((i) => i.sheet === "ISENTO"),
    exclusive: items.filter((i) => i.sheet === "EXCLUSIVA"),
    unclassified,
    jcpOffRange: [...jcpOffRange].sort(),
  };
}

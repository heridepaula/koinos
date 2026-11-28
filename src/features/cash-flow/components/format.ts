import { NOMINAL_ANNUAL_RETURN, type YieldSource } from "@/features/independence";
import { formatPercent } from "@/shared/lib/format";
import type { CardSyncErrorCode } from "@/features/credit-cards";
import { addMonths, SAO_PAULO_TZ } from "@/shared/lib/time";
import type { CardBillView } from "../domain/card-month";
import type { PaceStatus } from "../domain/pacing";
import type { CardConnectionView } from "../domain/view";

// Textos curtos da tela do fluxo de caixa, puros para testar.

export const PACE_LABELS: Record<PaceStatus, string> = {
  HEALTHY: "No ritmo",
  WARNING: "Atenção ao ritmo",
  EXCEEDED: "Teto estourado",
};

/** O tom do selo do ritmo: verde, âmbar ou vermelho. */
export function paceTone(status: PaceStatus): "gain" | "warn" | "loss" {
  if (status === "HEALTHY") return "gain";
  return status === "WARNING" ? "warn" : "loss";
}

/** Uma razão em porcentagem inteira ("43%"), ou o travessão quando não há. */
export function ratioText(value: number | null): string {
  return value === null ? "—" : formatPercent(value, 0);
}

const oneDecimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** "3 meses", "1,5 mês", "1 mês" ou o travessão. */
export function reserveMonthsText(months: number | null): string {
  if (months === null) return "—";
  return `${oneDecimal.format(months)} ${months < 2 ? "mês" : "meses"}`;
}

const longMonth = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });

/** O mês da virada por extenso e com maiúscula ("Outubro"): ele começa a frase do card. */
export function turnoverMonthName(month: string): string {
  const [year, number] = month.split("-").map(Number);
  const name = longMonth.format(new Date(Date.UTC(year!, number! - 1, 1)));
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** De onde vem o rendimento do custo de oportunidade: o DY da carteira ou, sem ele, a referência. */
export function yieldPhrase(source: YieldSource): string {
  return source === "dy"
    ? "pelo DY da carteira"
    : `pelo rendimento de referência de ${formatPercent(NOMINAL_ANNUAL_RETURN, 1)} ao ano`;
}

/** O aviso do "Lançar fixos"; zero quando outra aba já os tinha lançado. */
export function launchedText(count: number): string {
  if (count === 0) return "Os fixos deste mês já estavam lançados.";
  return count === 1 ? "1 lançamento fixo registrado." : `${count} lançamentos fixos registrados.`;
}

/** Os proventos do mês na página de Proventos (o mês aberto no histórico). */
export function dividendsHref(month: string): string {
  return `/proventos?mes=${month}`;
}

/** Meses oferecidos para o início do controle: os 24 até o atual, e o salvo se for mais antigo. */
export function startMonthChoices(currentMonth: string, keep: string | null): string[] {
  const choices = Array.from({ length: 24 }, (_, index) => addMonths(currentMonth, -index));
  return keep !== null && keep < choices[choices.length - 1]! ? [...choices, keep] : choices;
}

const dayMonth = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "UTC",
});
const dayMonthTime = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: SAO_PAULO_TZ,
});

/** "28/11 às 14:20", no horário de São Paulo. */
function whenText(instant: Date): string {
  return dayMonthTime.format(instant).replace(", ", " às ");
}

/** A linha de baixo da fatura: "BANCO INTER · fechou em 23/11 · vence em 01/12". */
export function billSubtitle(
  bill: Pick<CardBillView, "institution" | "closedOn" | "dueDate">,
): string {
  const dates = `fechou em ${dayMonth.format(bill.closedOn)} · vence em ${dayMonth.format(bill.dueDate)}`;
  return bill.institution ? `${bill.institution} · ${dates}` : dates;
}

/** "1 compra", "110 compras". */
export function purchasesCount(count: number): string {
  return count === 1 ? "1 compra" : `${count} compras`;
}

const SYNC_ERRORS: Record<CardSyncErrorCode, string> = {
  NOT_FOUND: "a Pluggy não achou esse item. Confira o ID no painel da Pluggy.",
  UNAUTHORIZED: "a Pluggy recusou as credenciais do servidor (Client ID e Secret).",
  UNAVAILABLE: "a Pluggy não respondeu. A próxima leitura tenta de novo.",
  INVALID_DATA: "a Pluggy mandou uma resposta que não deu para ler.",
};

export function syncErrorText(code: CardSyncErrorCode): string {
  return SYNC_ERRORS[code];
}

/** O estado de uma conexão no Configurar. */
export function connectionStatusText(conn: CardConnectionView): string {
  if (conn.state === "READING") return "Lendo a Pluggy…";
  if (conn.state === "NEVER" || conn.lastSyncAt === null) return "Ainda não lido.";
  if (conn.state === "ERROR" && conn.error) {
    return `Falhou em ${whenText(conn.lastSyncAt)}: ${syncErrorText(conn.error)}`;
  }
  const updated = conn.itemUpdatedAt
    ? ` · a Pluggy atualizou em ${whenText(conn.itemUpdatedAt)}`
    : "";
  return `Lido em ${whenText(conn.lastSyncAt)}${updated}`;
}

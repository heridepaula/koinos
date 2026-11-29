import { parseTradeDate, todayTradeDate } from "@/shared/lib/time";
import type { CardTxKind, CardTxStatus, PluggyTransaction } from "./types";

// O que cada transação de um cartão é (spec §5.1, §5.2 e §5.5). A Pluggy põe compra positiva e
// crédito negativo; o tipo da operação não ajuda (o Inter manda PAGAMENTO até nas compras).

const CARD_PAYMENT_CATEGORY = "05100000";
const PAYMENT_TEXT = /^(PAGAMENTO|PAGTO|PGTO)\b/;

/** Maiúsculas e sem acento. */
const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

export function cardTxKind(
  tx: Pick<PluggyTransaction, "amount" | "operationType" | "categoryId" | "description">,
): CardTxKind {
  if (tx.amount > 0) return "CHARGE";
  const payment =
    tx.operationType === "PAGAMENTO_FATURA" ||
    tx.categoryId === CARD_PAYMENT_CATEGORY ||
    PAYMENT_TEXT.test(plain(tx.description).trim());
  return payment ? "PAYMENT" : "REFUND";
}

/** Parcela que a fatura ainda não cobrou: chega pendente, com a data da compra (§5.2). */
export function isFutureInstallment(
  tx: Pick<PluggyTransaction, "status" | "installmentNumber">,
): boolean {
  return tx.status === "PENDING" && (tx.installmentNumber ?? 1) > 1;
}

/**
 * Conta corrente: as entradas por Pix e TED (spec §15). O fluxo de caixa decide quais contam: o
 * plano de saúde entra sozinho, o resto espera a escolha do dono.
 */
export function isBankInflow(tx: Pick<PluggyTransaction, "amount" | "operationType">): boolean {
  return tx.amount > 0 && (tx.operationType === "PIX" || tx.operationType === "TED");
}

/** O que a leitura guarda da conta corrente: as saídas por Pix e boleto e as entradas. */
export function isBankMovement(tx: Pick<PluggyTransaction, "amount" | "operationType">): boolean {
  return isBankOutflow(tx) || isBankInflow(tx);
}

/** Conta corrente: só as saídas por Pix e boleto entram no fluxo de caixa (spec §12). */
export function isBankOutflow(tx: Pick<PluggyTransaction, "amount" | "operationType">): boolean {
  return tx.amount < 0 && (tx.operationType === "PIX" || tx.operationType === "BOLETO");
}

/** O dia de São Paulo do instante, à meia-noite UTC, como as datas de negócio. */
export function saoPauloDay(instant: Date): Date {
  return todayTradeDate(instant);
}

/** Até 3 letras antes dos espaços é prefixo de maquininha (MP, do Mercado Pago), não a loja. */
const SHORT_PREFIX = 3;

/**
 * O estabelecimento de uma descrição: os bancos completam o nome com espaços e põem a cidade
 * depois, então vale o que vem antes do primeiro bloco de dois espaços, sem número no fim. Um
 * primeiro pedaço curto é o prefixo da maquininha ("MP  LOJA"): aí a loja vem junto.
 */
export function merchantKey(description: string): string {
  const [first = "", second = ""] = plain(description)
    .trim()
    .split(/\s{2,}/);
  const name = first.length <= SHORT_PREFIX && second !== "" ? `${first} ${second}` : first;
  return name
    .replace(/[\d\s.,;:/\\#*-]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * O "estabelecimento" de uma saída da conta corrente: a descrição inteira, porque o recebedor vem
 * depois do tipo ("Pix enviado  - Fulano"). Cortar nos dois espaços, como no cartão, juntaria
 * todos os Pix numa chave só.
 */
export function bankMerchantKey(description: string): string {
  return plain(description)
    .replace(/[\d\s.,;:/\\#*-]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Uma transação como é guardada: o dia de São Paulo, o tipo e o estabelecimento já decididos. */
export type StoredTransaction = {
  pluggyId: string;
  date: Date;
  amount: number;
  description: string;
  merchantKey: string;
  categoryId: string | null;
  status: CardTxStatus;
  kind: CardTxKind;
  billId: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  purchaseDate: Date | null;
  operationType: string | null;
  selfTransfer: boolean;
};

export function toStoredTransaction(
  tx: PluggyTransaction,
  accountType: "CREDIT" | "BANK" = "CREDIT",
): StoredTransaction {
  return {
    pluggyId: tx.id,
    date: saoPauloDay(tx.date),
    amount: tx.amount,
    description: tx.description,
    merchantKey:
      accountType === "BANK" ? bankMerchantKey(tx.description) : merchantKey(tx.description),
    categoryId: tx.categoryId,
    status: tx.status,
    kind: cardTxKind(tx),
    billId: tx.billId,
    installmentNumber: tx.installmentNumber,
    totalInstallments: tx.totalInstallments,
    purchaseDate: tx.purchaseDate ? parseTradeDate(tx.purchaseDate) : null,
    operationType: tx.operationType,
    selfTransfer: tx.selfTransfer,
  };
}

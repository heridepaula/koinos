// Tipos do espelho da Pluggy (spec 2026-11-28-cartoes-pluggy-design.md). Valores em reais; nas
// transações, o sinal é o da Pluggy: compra positiva, pagamento e estorno negativos.

/** Compra (inclui tarifa, IOF e juros), pagamento da fatura ou estorno (§5.2). */
export type CardTxKind = "CHARGE" | "PAYMENT" | "REFUND";

export type CardTxStatus = "PENDING" | "POSTED";

/** Por que a última leitura falhou. */
export type CardSyncErrorCode = "NOT_FOUND" | "UNAUTHORIZED" | "UNAVAILABLE" | "INVALID_DATA";

/** Uma transação como a Pluggy manda, já validada. `date` é o instante; `purchaseDate`, AAAA-MM-DD. */
export type PluggyTransaction = {
  id: string;
  date: Date;
  description: string;
  amount: number;
  status: CardTxStatus;
  operationType: string | null;
  categoryId: string | null;
  billId: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  purchaseDate: string | null;
  /** Conta corrente: pagador e recebedor são a mesma pessoa (transferência entre contas suas). */
  selfTransfer: boolean;
};

/** Uma fatura fechada como a Pluggy manda. Datas AAAA-MM-DD. */
export type PluggyBill = {
  id: string;
  dueDate: string;
  closingDate: string | null;
  totalAmount: number;
  minimumPayment: number | null;
  /** Soma dos encargos (IOF, juros) informados na fatura. */
  financeCharges: number;
};

export type PluggyAccount = { id: string; type: string; name: string; brand: string | null };

export type PluggyItem = {
  id: string;
  status: string;
  executionStatus: string | null;
  lastUpdatedAt: Date | null;
};

/** Uma transação guardada, como o fluxo de caixa a lê. `id` é o _id; `date`, o dia de São Paulo. */
export type CardTransaction = {
  id: string;
  accountId: string;
  /** CREDIT (cartão) ou BANK (conta corrente: só Pix e boletos de saída, spec §12). */
  accountType: "CREDIT" | "BANK";
  operationType: string | null;
  selfTransfer: boolean;
  billId: string | null;
  date: Date;
  amount: number;
  description: string;
  merchantKey: string;
  categoryId: string | null;
  status: CardTxStatus;
  kind: CardTxKind;
  installment: { number: number; total: number } | null;
};

/** Uma fatura guardada. `id` é o _id; `billId`, o da Pluggy (casa com as transações). */
export type CardBill = {
  id: string;
  billId: string;
  accountId: string;
  dueDate: Date;
  closingDate: Date | null;
  totalAmount: number;
  minimumPayment: number | null;
};

export type CardAccount = { accountId: string; type: string; name: string; brand: string | null };

/** O que a leitura deixa na conexão: quando começou, quando terminou e se falhou. */
export type ConnectionSync = {
  lastSyncStartedAt: Date | null;
  lastSyncAt: Date | null;
  lastSyncError: CardSyncErrorCode | null;
};

/** Uma conexão (um item do Meu Pluggy) de uma carteira. `id` é o _id. */
export type CardConnectionRecord = ConnectionSync & {
  id: string;
  label: string;
  accounts: CardAccount[];
  itemStatus: string | null;
  itemUpdatedAt: Date | null;
};

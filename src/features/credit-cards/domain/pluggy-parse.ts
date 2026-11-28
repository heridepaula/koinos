import { z } from "zod";
import type { PluggyAccount, PluggyBill, PluggyItem, PluggyTransaction } from "./types";

// As respostas da Pluggy validadas antes de qualquer escrita (spec §7.1): um registro inválido é
// descartado e contado; um envelope inválido (HTML de erro, campo trocado) derruba a leitura.

export class PluggyDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PluggyDataError";
  }
}

const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}/)
  .transform((value) => value.slice(0, 10));
const instant = z.string().refine((value) => !Number.isNaN(Date.parse(value)));
const money = z.number();
const text = z.string().nullish();

const transactionSchema = z.object({
  id: z.string().min(1),
  description: z.string(),
  amount: money,
  date: instant.transform((value) => new Date(value)),
  status: z.enum(["PENDING", "POSTED"]),
  operationType: text,
  categoryId: text,
  creditCardMetadata: z
    .object({
      billId: text,
      installmentNumber: z.number().int().positive().nullish(),
      totalInstallments: z.number().int().positive().nullish(),
      purchaseDate: isoDay.nullish(),
    })
    .nullish(),
  paymentData: z
    .object({
      payer: z.object({ documentNumber: z.object({ value: text }).nullish() }).nullish(),
      receiver: z.object({ documentNumber: z.object({ value: text }).nullish() }).nullish(),
    })
    .nullish(),
});

const digits = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "");

/** Pagador e recebedor com o mesmo documento: dinheiro entre contas do titular. */
function isSelfTransfer(data: z.infer<typeof transactionSchema>["paymentData"]): boolean {
  const payer = digits(data?.payer?.documentNumber?.value);
  return payer !== "" && payer === digits(data?.receiver?.documentNumber?.value);
}

const billSchema = z.object({
  id: z.string().min(1),
  dueDate: isoDay,
  billClosingDate: isoDay.nullish(),
  totalAmount: money,
  minimumPaymentAmount: money.nullish(),
  financeCharges: z.array(z.object({ amount: money })).nullish(),
});

const accountSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  name: z.string(),
  creditData: z.object({ brand: text }).nullish(),
});

const itemSchema = z.object({
  id: z.string().min(1),
  status: z.string(),
  executionStatus: text,
  lastUpdatedAt: instant.nullish(),
});

const listEnvelope = z.object({ results: z.array(z.unknown()) });

function list(json: unknown, what: string): unknown[] {
  const parsed = listEnvelope.safeParse(json);
  if (!parsed.success) throw new PluggyDataError(`Pluggy: resposta de ${what} sem a lista`);
  return parsed.data.results;
}

function each<S extends z.ZodType, T>(
  rows: unknown[],
  schema: S,
  map: (row: z.infer<S>) => T,
): { results: T[]; discarded: number } {
  const results: T[] = [];
  let discarded = 0;
  for (const row of rows) {
    const parsed = schema.safeParse(row);
    if (parsed.success) results.push(map(parsed.data));
    else discarded += 1;
  }
  return { results, discarded };
}

const roundCents = (value: number) => Math.round(value * 100) / 100;

export function parseTransactionsPage(json: unknown): {
  results: PluggyTransaction[];
  next: string | null;
  discarded: number;
} {
  const rows = list(json, "transações");
  const next = z
    .string()
    .min(1)
    .nullish()
    .safeParse((json as { next?: unknown }).next);
  if (!next.success) throw new PluggyDataError("Pluggy: cursor de transações inválido");
  return {
    ...each(rows, transactionSchema, (row) => ({
      id: row.id,
      description: row.description,
      amount: row.amount,
      date: row.date,
      status: row.status,
      operationType: row.operationType ?? null,
      categoryId: row.categoryId ?? null,
      billId: row.creditCardMetadata?.billId ?? null,
      installmentNumber: row.creditCardMetadata?.installmentNumber ?? null,
      totalInstallments: row.creditCardMetadata?.totalInstallments ?? null,
      purchaseDate: row.creditCardMetadata?.purchaseDate ?? null,
      selfTransfer: isSelfTransfer(row.paymentData),
    })),
    next: next.data ?? null,
  };
}

export function parseBillsPage(json: unknown): {
  results: PluggyBill[];
  page: number;
  totalPages: number;
  discarded: number;
} {
  const rows = list(json, "faturas");
  const paging = z
    .object({ page: z.number().int().positive(), totalPages: z.number().int().nonnegative() })
    .safeParse(json);
  if (!paging.success) throw new PluggyDataError("Pluggy: paginação de faturas inválida");
  return {
    ...each(rows, billSchema, (row) => ({
      id: row.id,
      dueDate: row.dueDate,
      closingDate: row.billClosingDate ?? null,
      totalAmount: row.totalAmount,
      minimumPayment: row.minimumPaymentAmount ?? null,
      financeCharges: roundCents((row.financeCharges ?? []).reduce((sum, c) => sum + c.amount, 0)),
    })),
    page: paging.data.page,
    totalPages: paging.data.totalPages,
  };
}

export function parseAccounts(json: unknown): { results: PluggyAccount[]; discarded: number } {
  return each(list(json, "contas"), accountSchema, (row) => ({
    id: row.id,
    type: row.type,
    name: row.name,
    brand: row.creditData?.brand ?? null,
  }));
}

export function parseItem(json: unknown): PluggyItem {
  const parsed = itemSchema.safeParse(json);
  if (!parsed.success) throw new PluggyDataError("Pluggy: item inválido");
  return {
    id: parsed.data.id,
    status: parsed.data.status,
    executionStatus: parsed.data.executionStatus ?? null,
    lastUpdatedAt: parsed.data.lastUpdatedAt ? new Date(parsed.data.lastUpdatedAt) : null,
  };
}

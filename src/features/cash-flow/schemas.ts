import { z } from "zod";
import { CATEGORY_GROUPS, CUSTOM_GROUPS } from "./domain/categories";
import { AMOUNT_MAX, CATEGORY_NAME_MAX, DESCRIPTION_MAX, MONTH_KEY } from "./domain/constants";
import { CATEGORY_ICON_KEYS } from "./domain/icon-keys";
import { GROUP_LABEL_MAX } from "./domain/merchant-groups";
import { fromCents, toCents } from "./domain/money";

// As entradas das actions do fluxo de caixa. O que depende do banco ou da data de hoje (categoria
// existente, data no controle) fica em `domain/validate.ts`, chamado pelas actions.

const OBJECT_ID = /^[a-f0-9]{24}$/;
const CUSTOM_KEY = /^c-[a-f0-9]{24}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const toMoney = (value: number) => fromCents(toCents(value));

/** Um valor em reais, maior que zero depois de arredondado ao centavo. */
const amountSchema = z
  .number()
  .max(AMOUNT_MAX, "Valor alto demais")
  .transform(toMoney)
  .refine((value) => value > 0, "O valor precisa ser maior que zero");

/** Um valor de configuração em reais, zero ou mais. */
const settingAmount = z
  .number()
  .min(0, "O valor não pode ser negativo")
  .max(AMOUNT_MAX, "Valor alto demais")
  .transform(toMoney);

const monthKeySchema = z.string().regex(MONTH_KEY, "Mês inválido");

/** AAAA-MM-DD de um dia que existe (30/02 não). */
const isoDateSchema = z
  .string()
  .regex(ISO_DATE, "Data inválida")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Data inválida");

const descriptionSchema = z
  .string()
  .trim()
  .max(DESCRIPTION_MAX, "Descrição longa demais")
  .nullable()
  .transform((value) => value || null);

export const entryInputSchema = z.object({
  /** Com id, edita o lançamento. */
  id: z.string().regex(OBJECT_ID).optional(),
  category: z.string().min(1).max(40),
  amount: amountSchema,
  date: isoDateSchema,
  description: descriptionSchema,
  recurring: z.boolean(),
});

export const deleteEntrySchema = z.object({ id: z.string().regex(OBJECT_ID) });

export const settingsInputSchema = z.object({
  startMonth: monthKeySchema,
  /** Zero é "sem teto". */
  monthlyBudget: settingAmount.nullable().transform((value) => value || null),
  reserveStart: settingAmount,
  autoCoverDeficit: z.boolean(),
  hiddenCategories: z.array(z.string().max(40)).max(40),
  /** Vem do card "Comece o controle": só cria, nunca sobrescreve uma configuração que já existe. */
  initial: z.boolean().optional(),
});

export const categoryInputSchema = z
  .object({
    /** Com id, edita a categoria própria. */
    id: z.string().regex(CUSTOM_KEY).optional(),
    name: z
      .string()
      .trim()
      .min(1, "Dê um nome à categoria")
      .max(CATEGORY_NAME_MAX, "Nome longo demais"),
    direction: z.enum(["IN", "OUT"]),
    group: z.enum(CATEGORY_GROUPS),
    icon: z.enum(CATEGORY_ICON_KEYS),
    fixed: z.boolean(),
    archived: z.boolean(),
  })
  .refine((category) => CUSTOM_GROUPS[category.direction].includes(category.group), {
    message: "Esse grupo não combina com o sentido",
    path: ["group"],
  })
  .refine((category) => !category.fixed || category.direction === "OUT", {
    message: "Só uma saída pode ser conta fixa",
    path: ["fixed"],
  });

export const turnoverInputSchema = z
  .object({
    month: monthKeySchema,
    choice: z.enum(["ACUMULAR", "RESERVA", "NOVO_APORTE", "ENTENDI"]),
    amount: amountSchema.optional(),
  })
  .refine(
    (input) =>
      (input.choice !== "NOVO_APORTE" && input.choice !== "RESERVA") || input.amount !== undefined,
    {
      message: "Informe o valor",
      path: ["amount"],
    },
  );

export const launchRecurringSchema = z.object({ month: monthKeySchema });

export type EntryInput = z.infer<typeof entryInputSchema>;
export type SettingsInput = z.infer<typeof settingsInputSchema>;
export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type TurnoverInput = z.infer<typeof turnoverInputSchema>;

/** A categoria de uma compra do cartão: só ela (`TX`) ou as próximas do estabelecimento. */
export const cardCategoryInputSchema = z.object({
  id: z.string().regex(OBJECT_ID),
  category: z.string().min(1).max(CATEGORY_NAME_MAX),
  scope: z.enum(["TX", "MERCHANT"]),
  /** Repasse (§13): a compra foi para outra pessoa, que devolveu, e o valor foi adiantado. */
  passThrough: z.boolean().optional(),
});

/** O nome limpo de uma loja do cartão (maiúsculo, sem acento), como `merchantBase` devolve. */
const merchantNameSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[^\p{Ll}]+$/u, "Loja inválida");

const groupLabelSchema = z
  .string()
  .trim()
  .min(1, "Dê um nome ao grupo")
  .max(GROUP_LABEL_MAX, `Até ${GROUP_LABEL_MAX} letras`);

/**
 * Uma decisão sobre o agrupamento das compras (spec cartões §14): juntar a loja a um grupo (ou
 * separá-la, com o próprio nome), recusar uma sugestão, ou renomear um grupo inteiro.
 */
export const merchantGroupInputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("JOIN"),
    name: merchantNameSchema,
    label: groupLabelSchema,
    source: z.enum(["OWNER", "SIMILAR", "GEMINI"]).default("OWNER"),
  }),
  z.object({
    kind: z.literal("DECLINE"),
    name: merchantNameSchema,
    label: groupLabelSchema,
    source: z.enum(["SIMILAR", "GEMINI"]),
  }),
  z.object({ kind: z.literal("RENAME"), from: groupLabelSchema, label: groupLabelSchema }),
]);

/** A categoria de uma entrada da conta (spec cartões §15), ou "ignorar"; só dela ou do pagador. */
export const inflowCategoryInputSchema = z.object({
  id: z.string().regex(OBJECT_ID),
  category: z.string().min(1).max(CATEGORY_NAME_MAX),
  scope: z.enum(["TX", "MERCHANT"]),
});

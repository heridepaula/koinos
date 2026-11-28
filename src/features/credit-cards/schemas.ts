import { z } from "zod";

// As entradas das actions dos cartões (spec §7.4).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** O ID do item do Meu Pluggy, como o painel da Pluggy mostra (aparado, em minúsculas). */
export const connectCardItemSchema = z.object({
  itemId: z
    .string()
    .transform((value) => value.trim().toLowerCase())
    .refine((value) => UUID.test(value), "Cole o ID do item como o painel da Pluggy mostra."),
});

/** Uma conexão da carteira, pelo _id. */
export const cardConnectionSchema = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/) });

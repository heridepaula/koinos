export type CvmCnpjUpdate = {
  ticker: string;
  cnpj: string;
  legalName: string;
  source: "CVM_FCA" | "CVM_ISIN" | "CVM_ISIN_NOME";
};

/** CNPJ de reserva (usebolsai), para uma ação que a CVM não casou. */
export type FallbackCnpjUpdate = { ticker: string; cnpj: string; legalName: string | null };

/**
 * A escrita da CVM no ativo. O filtro exclui `MANUAL`: o CNPJ que o dono digitou nunca é
 * sobrescrito pela sincronização. O operador `$ne` precisa de `mongoose.trusted` na hora de usar.
 */
export function cvmCnpjWrite(update: CvmCnpjUpdate, now: Date) {
  return {
    filter: { _id: update.ticker, cnpjSource: { $ne: "MANUAL" as const } },
    update: {
      $set: {
        cnpj: update.cnpj,
        legalName: update.legalName,
        cnpjSource: update.source,
        cnpjFetchedAt: now,
      },
    },
  };
}

/**
 * A escrita do CNPJ de reserva: só num ativo sem CNPJ ou que já tinha o da usebolsai. A CVM e o
 * dono valem mais (o filtro `$in` com null também casa o campo ausente).
 */
export function fallbackCnpjWrite(update: FallbackCnpjUpdate, now: Date) {
  return {
    filter: { _id: update.ticker, cnpjSource: { $in: [null, "BOLSAI" as const] } },
    update: {
      $set: {
        cnpj: update.cnpj,
        legalName: update.legalName,
        cnpjSource: "BOLSAI" as const,
        cnpjFetchedAt: now,
      },
    },
  };
}

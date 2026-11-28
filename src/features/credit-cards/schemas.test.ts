import { describe, expect, it } from "vitest";
import { cardConnectionSchema, connectCardItemSchema } from "./schemas";

describe("connectCardItemSchema", () => {
  it("aceita o ID do item com espaços e maiúsculas, normalizado", () => {
    expect(
      connectCardItemSchema.parse({ itemId: "  C9F37D29-0154-4CC0-98AC-F7660CC3E25E " }),
    ).toEqual({ itemId: "c9f37d29-0154-4cc0-98ac-f7660cc3e25e" });
  });

  it("recusa texto qualquer, vazio e UUID sem hífens", () => {
    for (const itemId of ["meu cartão", "", "c9f37d2901544cc098acf7660cc3e25e"]) {
      expect(connectCardItemSchema.safeParse({ itemId }).success).toBe(false);
    }
  });
});

describe("cardConnectionSchema", () => {
  it("só um id de 24 hexadecimais", () => {
    expect(cardConnectionSchema.safeParse({ id: "665f1c2b9a1e4b0012345678" }).success).toBe(true);
    expect(cardConnectionSchema.safeParse({ id: "665f1c2b" }).success).toBe(false);
  });
});

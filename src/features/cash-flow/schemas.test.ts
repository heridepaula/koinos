import { describe, expect, it } from "vitest";
import {
  cardCategoryInputSchema,
  categoryInputSchema,
  entryInputSchema,
  settingsInputSchema,
  turnoverInputSchema,
} from "./schemas";

const firstMessage = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.success ? null : (result.error?.issues[0]?.message ?? null);

const entry = (patch: Record<string, unknown>) =>
  entryInputSchema.safeParse({
    category: "mercado",
    amount: 100,
    date: "2026-11-27",
    description: null,
    recurring: false,
    ...patch,
  });

describe("entryInputSchema", () => {
  it("valor maior que zero no centavo", () => {
    for (const amount of [0, -1, 0.004]) {
      expect(firstMessage(entry({ amount }))).toBe("O valor precisa ser maior que zero");
    }
    expect(entry({ amount: 12.3456 }).data?.amount).toBe(12.35);
    expect(firstMessage(entry({ amount: 10_000_001 }))).toBe("Valor alto demais");
  });

  it("descrição de até 120 caracteres; só espaços vira nula", () => {
    expect(entry({ description: "x".repeat(121) }).success).toBe(false);
    expect(entry({ description: "   " }).data?.description).toBeNull();
    expect(entry({ description: " Feira " }).data?.description).toBe("Feira");
  });

  it("data que existe no calendário", () => {
    expect(firstMessage(entry({ date: "2026-02-30" }))).toBe("Data inválida");
    expect(firstMessage(entry({ date: "2026-13-01" }))).toBe("Data inválida");
    expect(entry({ date: "2026-11-27" }).success).toBe(true);
  });
});

describe("settingsInputSchema", () => {
  const settings = (patch: Record<string, unknown>) =>
    settingsInputSchema.safeParse({
      startMonth: "2026-11",
      monthlyBudget: 6_000,
      reserveStart: 20_000,
      autoCoverDeficit: true,
      hiddenCategories: [],
      ...patch,
    });

  it("teto zero é sem teto", () => {
    expect(settings({ monthlyBudget: 0 }).data?.monthlyBudget).toBeNull();
    expect(settings({ monthlyBudget: null }).data?.monthlyBudget).toBeNull();
  });

  it("reserva negativa e mês inválido são recusados", () => {
    expect(settings({ reserveStart: -1 }).success).toBe(false);
    expect(settings({ startMonth: "2026-13" }).success).toBe(false);
  });
});

describe("categoryInputSchema", () => {
  const category = (patch: Record<string, unknown>) =>
    categoryInputSchema.safeParse({
      name: "Barbearia",
      direction: "OUT",
      group: "estilo",
      icon: "scissors-x",
      fixed: false,
      archived: false,
      ...patch,
    });

  it("ícone só da lista curada", () => {
    expect(category({}).success).toBe(false);
    expect(category({ icon: "dumbbell" }).success).toBe(true);
  });

  it("reembolso e reserva são só das padrão", () => {
    expect(category({ icon: "dumbbell", direction: "IN", group: "reembolso" }).success).toBe(false);
    expect(category({ icon: "dumbbell", group: "reserva" }).success).toBe(false);
  });

  it("só uma saída pode ser conta fixa", () => {
    expect(
      category({ icon: "dumbbell", direction: "IN", group: "eventual", fixed: true }).success,
    ).toBe(false);
  });

  it("nome obrigatório", () => {
    expect(category({ icon: "dumbbell", name: "   " }).success).toBe(false);
  });
});

describe("turnoverInputSchema", () => {
  it("o novo aporte precisa do valor", () => {
    expect(turnoverInputSchema.safeParse({ month: "2026-10", choice: "NOVO_APORTE" }).success).toBe(
      false,
    );
    expect(turnoverInputSchema.safeParse({ month: "2026-10", choice: "ACUMULAR" }).success).toBe(
      true,
    );
  });
});

describe("cardCategoryInputSchema", () => {
  const ok = { id: "665f1c2b9a1e4b0012345678", category: "mercado", scope: "MERCHANT" };
  it("a compra, a categoria e o escopo", () => {
    expect(cardCategoryInputSchema.safeParse(ok).success).toBe(true);
    expect(cardCategoryInputSchema.safeParse({ ...ok, scope: "ALL" }).success).toBe(false);
    expect(cardCategoryInputSchema.safeParse({ ...ok, id: "t1" }).success).toBe(false);
    expect(cardCategoryInputSchema.safeParse({ ...ok, category: "" }).success).toBe(false);
  });
});

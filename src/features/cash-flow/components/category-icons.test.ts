import { describe, expect, it } from "vitest";
import { CATEGORY_GROUPS } from "../domain/categories";
import { CATEGORY_ICON_KEYS } from "../domain/icon-keys";
import { B3_TILE, CATEGORY_ICON_LABELS, CATEGORY_ICONS, GROUP_TILE } from "./category-icons";

describe("CATEGORY_ICONS", () => {
  it("toda chave da lista curada tem um componente", () => {
    for (const key of CATEGORY_ICON_KEYS) {
      expect(CATEGORY_ICONS[key], key).toBeDefined();
    }
  });
});

describe("CATEGORY_ICON_LABELS", () => {
  it("todo ícone tem um nome em português para o leitor de tela, sem repetir", () => {
    const labels = CATEGORY_ICON_KEYS.map((key) => CATEGORY_ICON_LABELS[key]);
    for (const [index, label] of labels.entries()) {
      expect(label, CATEGORY_ICON_KEYS[index]).toMatch(/^\p{Lu}[\p{L} ,-]+$/u);
    }
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe("GROUP_TILE", () => {
  it("todo grupo tem azulejo, com as cores da spec", () => {
    for (const group of CATEGORY_GROUPS) expect(GROUP_TILE[group]).toBeTruthy();
    for (const group of ["trabalho", "passiva", "reembolso", "eventual"] as const) {
      expect(GROUP_TILE[group]).toContain("--tile-green");
    }
    expect(GROUP_TILE.reserva).toContain("--tile-orange");
    expect(GROUP_TILE.essencial).toContain("--tile-blue");
    expect(GROUP_TILE.estilo).toContain("--tile-purple");
    expect(GROUP_TILE.investimento).toContain("--tile-indigo");
    expect(B3_TILE).toContain("--tile-teal");
  });
});

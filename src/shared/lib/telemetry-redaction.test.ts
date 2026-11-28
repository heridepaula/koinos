import { describe, expect, it } from "vitest";
import { maskIds, redactAttributes, stripQuery } from "./telemetry-redaction";

const ITEM = "c9f37d29-0154-4cc0-98ac-f7660cc3e25e";

describe("ids e query string fora do APM", () => {
  it("maskIds troca o UUID do caminho por :id", () => {
    expect(maskIds(`https://api.pluggy.ai/items/${ITEM}`)).toBe("https://api.pluggy.ai/items/:id");
    expect(maskIds(`GET /items/${ITEM.toUpperCase()}`)).toBe("GET /items/:id");
    expect(maskIds("https://api.pluggy.ai/accounts")).toBe("https://api.pluggy.ai/accounts");
  });

  it("stripQuery tira a query string e o fragmento", () => {
    expect(stripQuery("/a?b=1#c")).toBe("/a");
  });

  it("redactAttributes limpa a URL inteira", () => {
    const attributes: Record<string, unknown> = {
      "url.full": `https://api.pluggy.ai/items/${ITEM}?x=1`,
      "url.query": "x=1",
    };
    redactAttributes(attributes);
    expect(attributes).toEqual({ "url.full": "https://api.pluggy.ai/items/:id" });
  });
});

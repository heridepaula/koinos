import { beforeEach, describe, expect, it, vi } from "vitest";

// O adaptador fala com a Pluggy por fetch: aqui o fetch é um dublê que responde em fila, para provar
// as novas tentativas, os erros que não repetem, a paginação e a chave reusada.
vi.mock("server-only", () => ({}));
vi.mock("@/shared/env", () => ({
  env: {
    PLUGGY_CLIENT_ID: "972676fa-bd2d-4380-a0b9-2ce4e5643713",
    PLUGGY_CLIENT_SECRET: "segredo-teste",
  },
}));

type Reply = { status: number; body?: unknown; text?: string; headers?: Record<string, string> };
let replies: Reply[] = [];
const calls: { url: string; headers: Record<string, string> }[] = [];

const json = (body: unknown, status = 200): Reply => ({ status, body });
const auth = json({ apiKey: "chave-1" });

beforeEach(async () => {
  replies = [];
  calls.length = 0;
  vi.resetModules();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, headers: (init.headers ?? {}) as Record<string, string> });
      const reply = replies.shift();
      if (!reply) throw new Error(`sem resposta para ${url}`);
      const text = reply.text ?? JSON.stringify(reply.body);
      return new Response(text, { status: reply.status, headers: reply.headers });
    }),
  );
});

async function session() {
  const { createPluggySession } = await import("./pluggy-client");
  const stats = { requests: 0, retries: 0, discarded: 0 };
  const api = await createPluggySession(stats, { sleep: async () => undefined });
  return { api, stats };
}

const item = { id: "i1", status: "UPDATED", executionStatus: "SUCCESS", lastUpdatedAt: null };

describe("createPluggySession", () => {
  it("502 e depois 200: o resultado chega com uma nova tentativa", async () => {
    replies = [auth, { status: 502, text: "<html>502</html>" }, json(item)];
    const { api, stats } = await session();
    await expect(api.item("i1")).resolves.toMatchObject({ id: "i1" });
    expect(stats).toMatchObject({ retries: 1, requests: 3 });
  });

  it("404 é NOT_FOUND sem nova tentativa; 401 é UNAUTHORIZED", async () => {
    replies = [auth, json({ message: "not found" }, 404), json({}, 401)];
    const { api } = await session();
    await expect(api.item("i1")).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    await expect(api.item("i1")).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(calls).toHaveLength(3);
  });

  it("quatro 503 seguidos: UNAVAILABLE depois de 4 chamadas", async () => {
    replies = [auth, ...Array.from({ length: 4 }, () => json({}, 503))];
    const { api } = await session();
    await expect(api.item("i1")).rejects.toMatchObject({ code: "UNAVAILABLE" });
    expect(calls).toHaveLength(5);
  });

  it("HTML no lugar do JSON é INVALID_DATA", async () => {
    replies = [auth, { status: 200, text: "<html>ok</html>" }];
    const { api } = await session();
    await expect(api.item("i1")).rejects.toMatchObject({ code: "INVALID_DATA" });
  });

  it("transações seguem o next até nulo; a chave do /auth vai em todas", async () => {
    const tx = (id: string) => ({
      id,
      description: "LOJA",
      amount: 10,
      date: "2026-11-10T13:00:00.000Z",
      status: "POSTED",
    });
    replies = [
      auth,
      json({ results: [tx("a")], next: "?accountId=c1&after=XYZ" }),
      json({ results: [tx("b")], next: null }),
    ];
    const { api } = await session();
    const txs = await api.transactions("c1", "2026-09-01");
    expect(txs.map((t) => t.id)).toEqual(["a", "b"]);
    expect(calls[1]?.url).toBe(
      "https://api.pluggy.ai/v2/transactions?accountId=c1&dateFrom=2026-09-01",
    );
    expect(calls[2]?.url).toBe("https://api.pluggy.ai/v2/transactions?accountId=c1&after=XYZ");
    expect(calls[2]?.headers["X-API-KEY"]).toBe("chave-1");
  });

  it("faturas leem todas as páginas", async () => {
    const bill = (id: string) => ({ id, dueDate: "2026-12-01T00:00:00", totalAmount: 1 });
    replies = [
      auth,
      json({ page: 1, totalPages: 2, results: [bill("b1")] }),
      json({ page: 2, totalPages: 2, results: [bill("b2")] }),
    ];
    const { api } = await session();
    expect((await api.bills("c1")).map((b) => b.id)).toEqual(["b1", "b2"]);
    expect(calls[2]?.url).toBe("https://api.pluggy.ai/bills?accountId=c1&page=2");
  });

  it("a chave é pedida uma vez para duas sessões", async () => {
    replies = [auth, json(item), json(item)];
    const { createPluggySession } = await import("./pluggy-client");
    const stats = { requests: 0, retries: 0, discarded: 0 };
    await (await createPluggySession(stats)).item("i1");
    await (await createPluggySession(stats)).item("i1");
    expect(calls.filter((call) => call.url.endsWith("/auth"))).toHaveLength(1);
  });
});

// src/lib/engine/qwen/__tests__/client.test.ts
/**
 * getQwenClient names no model; the old per-call env vars are no longer read. One still set in an
 * environment would silently do nothing, so the first client build says so, once. Builds a real
 * client; the key is a placeholder that never leaves this process (the one request sent goes to a
 * stubbed `fetch`, to prove the client retries a refused call and meters it once).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CostRow } from "@/lib/billing/cost-ledger";
import { legacyModelEnvSet, roleModel } from "../roles";

/** The client is a module-level singleton: each case loads a fresh module. */
async function freshClientModule() {
  vi.resetModules();
  return import("../client");
}

function retiredWarnings(warn: { mock: { calls: unknown[][] } }): string[] {
  return warn.mock.calls.map((c) => String(c[0])).filter((line) => line.includes("retired model env vars"));
}

describe("getQwenClient", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("exports no model constant", async () => {
    const mod = await freshClientModule();
    expect(Object.keys(mod).sort()).toEqual(["DASHSCOPE_ENDPOINT", "QWEN_SEED", "getQwenClient"]);
  });

  it("warns once, naming each retired env var that is set", async () => {
    vi.stubEnv("DASHSCOPE_API_KEY", "placeholder-not-a-key");
    vi.stubEnv("QWEN_REASONING_MODEL", "qwen3.7-plus");
    vi.stubEnv("FOLD_MODEL", "anything");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getQwenClient } = await freshClientModule();

    expect(getQwenClient()).toBe(getQwenClient());

    const lines = retiredWarnings(warn);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("QWEN_REASONING_MODEL");
    expect(lines[0]).toContain("FOLD_MODEL");
    expect(lines[0]).toContain("QWEN_ROLE_<ROLE>");
  });

  it("retries a 503 once through the real client and meters the call once", async () => {
    vi.stubEnv("DASHSCOPE_API_KEY", "placeholder-not-a-key");
    const model = roleModel("chat.analyze");
    const reply = {
      id: "c1",
      object: "chat.completion",
      created: 0,
      model,
      choices: [{ index: 0, message: { role: "assistant", content: "hi" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
    };
    // The network is the only stand-in; the retry's real wait (800-1200 ms) runs.
    const wire = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":{"message":"busy"}}', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(reply), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", wire);
    const { getQwenClient } = await freshClientModule();
    // The ledger instance the fresh client writes to (each case loads fresh modules, so its writer
    // is discarded with it).
    const ledger = await import("@/lib/billing/cost-ledger");
    const rows: CostRow[] = [];
    ledger._setCostWriterForTest({ insert: async (row) => void rows.push(row), markDelivered: async () => {} });

    const out = await getQwenClient().chat.completions.create({ model, messages: [{ role: "user", content: "hello" }] });

    expect(out.choices[0]?.message.content).toBe("hi");
    expect(wire).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    expect(rows[0]).toMatchObject({ provider: "qwen", model, input_tokens: 10, output_tokens: 2, estimated: false });
  });

  it("stays quiet when no retired env var is set", async () => {
    vi.stubEnv("DASHSCOPE_API_KEY", "placeholder-not-a-key");
    for (const name of legacyModelEnvSet()) vi.stubEnv(name, ""); // clear whatever the shell carries
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getQwenClient } = await freshClientModule();

    getQwenClient();

    expect(retiredWarnings(warn)).toEqual([]);
  });
});

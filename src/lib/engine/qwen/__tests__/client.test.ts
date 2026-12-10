// src/lib/engine/qwen/__tests__/client.test.ts
/**
 * getQwenClient names no model; the old per-call env vars are no longer read. One still set in an
 * environment would silently do nothing, so the first client build says so, once. Builds a real
 * client (no request is sent); the key is a placeholder that never leaves this process.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { legacyModelEnvSet } from "../roles";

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

  it("stays quiet when no retired env var is set", async () => {
    vi.stubEnv("DASHSCOPE_API_KEY", "placeholder-not-a-key");
    for (const name of legacyModelEnvSet()) vi.stubEnv(name, ""); // clear whatever the shell carries
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getQwenClient } = await freshClientModule();

    getQwenClient();

    expect(retiredWarnings(warn)).toEqual([]);
  });
});

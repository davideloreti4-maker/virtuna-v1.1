// src/lib/tools/router/__tests__/router.test.ts
import { describe, expect, it, vi } from "vitest";
import { buildRouterUserContent, routeTurn, ROUTER_SYSTEM, type RouterComplete, type RouterContext } from "@/lib/tools/router/router";

const ctx = (over: Partial<RouterContext> = {}): RouterContext => ({
  message: "5 hooks about meal prep", armed: null, link: null, recent: [], summary: null, cards: [], ...over,
});
const ok = JSON.stringify({
  route: "hooks", topic: "meal prep", count: 5, anchor: "", rewrite: false, source: "",
  also_answer: false, missing: [], confidence: 0.95,
});

describe("routeTurn", () => {
  it("sends one strict, thinking-off flash call and parses it", async () => {
    const complete = vi.fn<RouterComplete>(async () => ok);
    const out = await routeTurn(ctx(), { complete });
    expect(out.route).toMatchObject({ route: "hooks", count: 5 });
    const params = complete.mock.calls[0]![0] as Record<string, any>;
    expect(params.model).toBe("qwen3.8-flash");
    expect(params.enable_thinking).toBe(false);
    expect(params.temperature).toBe(0);
    expect(params.response_format.type).toBe("json_schema");
    expect(params.messages[0]).toEqual({ role: "system", content: ROUTER_SYSTEM });
    expect(params.messages[1].role).toBe("user");
  });
  it("returns null with the error on a bad answer, a throw and a timeout", async () => {
    expect(await routeTurn(ctx(), { complete: async () => "nope" })).toMatchObject({ route: null, error: "unparseable route" });
    const thrown = await routeTurn(ctx(), { complete: async () => { throw new Error("503"); } });
    expect(thrown).toMatchObject({ route: null, error: expect.stringContaining("503") });
    let seen: AbortSignal | undefined;
    const slow = await routeTurn(ctx(), {
      timeoutMs: 20,
      complete: (_p, signal) => {
        seen = signal;
        return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
      },
    });
    expect(slow).toMatchObject({ route: null, error: expect.stringContaining("timeout") });
    expect(seen?.aborted).toBe(true);
  });
  it("keeps the system prompt byte-stable (cache prefix): nothing per-turn in it", async () => {
    const complete = vi.fn<RouterComplete>(async () => ok);
    await routeTurn(ctx(), { complete });
    await routeTurn(
      ctx({ message: "turn the second one into a script", armed: "script", link: { platform: "instagram" },
        recent: [{ role: "user", text: "ideas about gym" }], summary: "They film gym videos.",
        cards: [{ id: "c1", line: "Leg day myths", kind: "idea" }] }),
      { complete },
    );
    const [a, b] = complete.mock.calls.map(([p]) => (p as { messages: Array<{ role: string; content: string }> }).messages);
    expect(a![0]!.content).toBe(b![0]!.content);
    expect(a![0]).toEqual({ role: "system", content: ROUTER_SYSTEM });
    expect(a![1]!.content).not.toBe(b![1]!.content);
    expect(ROUTER_SYSTEM.length).toBeGreaterThan(1500);
  });
});

describe("buildRouterUserContent", () => {
  it("names each section and trims long turns", () => {
    const text = buildRouterUserContent(ctx({
      armed: "script",
      link: { platform: "tiktok" },
      recent: [{ role: "user", text: "x".repeat(900) }, { role: "assistant", text: "ok" }],
      summary: "They film gym videos.",
      cards: [{ id: "c1", line: "Leg day myths", kind: "idea" }],
    }));
    expect(text).toContain("ARMED SKILL: script");
    expect(text).toContain("VIDEO LINK IN MESSAGE: yes (tiktok)");
    expect(text).toContain("SUMMARY: They film gym videos.");
    expect(text).toContain('c1 (idea): "Leg day myths"');
    expect(text).toContain("MESSAGE: 5 hooks about meal prep");
    expect(text).not.toContain("x".repeat(401));
  });
  it("says none for empty sections", () => {
    const text = buildRouterUserContent(ctx());
    expect(text).toContain("ARMED SKILL: none");
    expect(text).toContain("CARDS ON SCREEN: none");
    expect(text).toContain("RECENT TURNS: none");
  });
});

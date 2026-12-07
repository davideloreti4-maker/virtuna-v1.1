/**
 * The chat route streams the loop's steps as `step` frames (spec 2026-12-07-chat-step-progress §4.1). The
 * route harness fakes the Qwen client, Supabase and the billing ledger; the route and the loop are real.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { callRound, db, post, readAll, script, textRound } from "./turn-harness";
import { RESPONSES_URL } from "@/lib/tools/web-tool";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";

describe("chat route steps", () => {
  it("a composed card's step goes out as `step` frames: active at its name, done after it", async () => {
    vi.stubEnv("COMPOSED_CARDS", "true");
    script([callRound("emit_card", { cards: [] }), textRound("Here it is in words.")]);
    const sse = await readAll(await post({ ask: "compare my two hooks", turnId: TURN }));
    expect(sse).toContain('event: step\ndata: {"id":"1:0","kind":"card","status":"active"}\n\n');
    expect(sse).toContain('event: step\ndata: {"id":"1:0","kind":"card","status":"done"}\n\n');
    expect(sse.indexOf('"status":"active"')).toBeLessThan(sse.indexOf('"status":"done"'));
  });
});

describe("chat route web sources", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it("a lookup that returned a source over 2048 characters still saves the turn's answer, with no error", async () => {
    vi.stubEnv("DASHSCOPE_API_KEY", "k");
    const long = `https://shop.example.com/p?q=${"x".repeat(2049 - "https://shop.example.com/p?q=".length)}`;
    const reply = {
      output: [
        { type: "web_search_call", action: { sources: [{ type: "url", url: long }] } },
        { type: "message", content: [{ type: "output_text", text: `It is 9 euros.\n\nSources:\n- Shop, ${long}` }] },
      ],
    };
    // The Responses endpoint is the web lookup's I/O boundary; anything else goes to the real fetch.
    global.fetch = vi.fn(async (url: unknown, init?: RequestInit) =>
      String(url) === RESPONSES_URL ? new Response(JSON.stringify(reply), { status: 200 }) : realFetch(url as RequestInfo, init),
    ) as unknown as typeof fetch;
    script([callRound("web_search", { question: "price of x" }), textRound("It is nine euros at the shop.")]);

    const sse = await readAll(await post({ ask: "how much is x", turnId: TURN }));

    expect(sse).not.toContain("event: error");
    expect(sse).not.toContain('"type":"web-sources"');
    const saved = (db().tables.messages ?? []).filter((r) => r.role === "assistant");
    const texts = saved.flatMap((r) => (r.body as { blocks: Array<{ type: string; props: { text?: string } }> }).blocks);
    expect(texts).toContainEqual({ type: "markdown", props: { text: "It is nine euros at the shop." } });
    expect(texts.some((b) => b.type === "web-sources")).toBe(false);
  });
});

/**
 * The chat route streams the loop's steps as `step` frames (spec 2026-12-07-chat-step-progress §4.1). The
 * route harness fakes the Qwen client, Supabase and the billing ledger; the route and the loop are real.
 */
import { describe, expect, it, vi } from "vitest";
import { callRound, post, readAll, script, textRound } from "./turn-harness";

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

/**
 * route-keep-alive.test.ts — the chat request is kept alive from its first line (turn durability, final
 * review). With `supportsCancellation` on, Vercel ends the function when the browser disconnects, except
 * work handed to `after()` / `waitUntil`. The route's first steps (auth, profile, thread, the user row,
 * a resume's marker) run before the stream exists, so they must already be covered, and whatever was
 * registered must settle on every way out, or the function is held open for nothing.
 * The real route, with only the I/O faked (turn-harness.ts; `keepAlive` is a collector there).
 */
import { describe, expect, it } from "vitest";
import { hold, kept, order, post, readAll, script, seedCutOffTurn, signOut, stateOf, textRound } from "./turn-harness";
import { setStopFlag } from "@/lib/threads/stop-flags";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const NEXT = "7d1f2e3a-1111-4222-8333-944455566677";
const allSettled = async () => (await Promise.all(kept.map(stateOf))).every((s) => s === "resolved");

describe("the chat request is kept alive from its first line", () => {
  it("registers with keepAlive before the auth read and before any table is touched", async () => {
    script([textRound("Lead with the answer.")]);
    await readAll(await post({ ask: "help", turnId: TURN }));
    expect(order[0]).toBe("keepAlive");
    expect(order.indexOf("keepAlive")).toBeLessThan(order.indexOf("auth"));
    expect(order.indexOf("keepAlive")).toBeLessThan(order.findIndex((o) => o.startsWith("db:")));
  });

  it("hands over to the stream's own work with no gap, and leaves nothing pending after a finished turn", async () => {
    script([textRound("Lead with the answer.")]);
    const res = await post({ ask: "help", turnId: TURN });
    // By the time the handler returned, the stream's work was registered too: the request's hold and the turn's.
    expect(kept).toHaveLength(2);
    expect(await stateOf(kept[0]!)).toBe("resolved");
    await readAll(res);
    expect(await allSettled()).toBe(true);
  });

  it.each([
    ["401 (signed out)", 401, () => signOut(), { ask: "help" }],
    ["400 (no ask)", 400, () => {}, { ask: "" }],
    ["409 (nothing to resume)", 409, () => {}, { ask: "hooks", turnId: NEXT, resumeOf: TURN }],
  ])("leaves nothing pending after an early %s", async (_name, status, arrange, body) => {
    arrange();
    const res = await post(body);
    expect(res.status).toBe(status);
    expect(kept).toHaveLength(1);
    expect(await allSettled()).toBe(true);
  });

  it("leaves nothing pending after a resume that ran", async () => {
    seedCutOffTurn(TURN, { ask: "hooks", delivered: [], prose: "Part" });
    script([textRound("rest")]);
    await readAll(await post({ ask: "hooks", turnId: NEXT, resumeOf: TURN }));
    expect(order[0]).toBe("keepAlive");
    expect(await allSettled()).toBe(true);
  });

  it("leaves nothing pending after a stopped turn", async () => {
    const release = hold(1, [{ text: "Post three times a week " }], [{ text: "and keep one day for a long one." }]);
    const stop = new AbortController();
    const res = await post({ ask: "how often should I post?", turnId: TURN }, { signal: stop.signal });
    const reading = readAll(res).catch(() => "");
    await setStopFlag("u1", TURN);
    stop.abort();
    release();
    await reading;
    expect(await allSettled()).toBe(true);
  });
});

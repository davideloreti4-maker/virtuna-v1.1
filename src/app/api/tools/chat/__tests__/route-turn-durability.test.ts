/**
 * route-turn-durability.test.ts — the chat route saves every turn as it ended: done, Stop, error, or
 * the creator leaving (turn durability spec §2, §4.2, §4.3, §4.5). The real route and loop, with only
 * the I/O faked (turn-harness.ts).
 */
import { describe, expect, it, vi } from "vitest";
import { db, failRound, failRunWrite, hold, kept, ledger, post, readAll, script, HOOK_CARD, callRound, textRound } from "./turn-harness";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { setStopFlag } from "@/lib/threads/stop-flags";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const rowsOf = () => db().tables.messages!.filter((r) => r.role === "assistant");
const blocksOf = (r: Record<string, unknown>) => ((r.body as { blocks?: unknown[] }).blocks ?? (r.body as unknown[]));

describe("chat turn durability", () => {
  it("done: the run row is written before its bill, then the prose, and the meta frame carries the turnId", async () => {
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const sse = await readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    expect(sse).toContain(`"turnId":"${TURN}"`);
    const rows = rowsOf();
    expect(rows[0]!.id).toBe(deriveRowId(TURN, "run:0"));
    expect(blocksOf(rows[0]!)).toContainEqual(HOOK_CARD);
    expect(ledger).toEqual([{ action: "hooks" }]);
    expect(rows.at(-1)!.id).toBe(deriveRowId(TURN, "text"));
    expect(rows.some((r) => blocksOf(r).some((b) => (b as { type: string }).type === "turn-status"))).toBe(false);
  });

  it("an error after a paid run keeps the run and the prose, ends cut off, and never shows the raw error", async () => {
    script([callRound("generate_hooks", { topic: "x" }), textRound("Five hooks are")]);
    failRound(2, new Error("DashScope 500: InternalError.Algo"));
    const sse = await readAll(await post({ ask: "hooks", turnId: TURN }));
    expect(sse).toContain("The answer was cut off.");
    expect(sse).not.toContain("InternalError");
    const ids = rowsOf().map((r) => r.id);
    expect(ids).toContain(deriveRowId(TURN, "run:0"));
    const status = blocksOf(rowsOf().find((r) => r.id === deriveRowId(TURN, "status"))!)[0] as { props: { status: string; deliveredSkills: string[] } };
    expect(status.props).toMatchObject({ status: "cut-off", deliveredSkills: ["hooks"] });
    expect(ledger).toEqual([{ action: "hooks" }]);
  });

  it("Stop mid-prose keeps what streamed, marked stopped", async () => {
    const release = hold(1, [{ text: "Post three times a week " }]); // streams one chunk, then waits
    const stop = new AbortController();
    const res = await post({ ask: "how often should I post?", turnId: TURN }, { signal: stop.signal });
    const reading = readAll(res).catch(() => "");
    await setStopFlag("u1", TURN);
    stop.abort();
    release();
    await reading;
    await Promise.all(kept);
    const text = blocksOf(rowsOf().find((r) => r.id === deriveRowId(TURN, "text"))!)[0] as { props: { text: string } };
    expect(text.props.text).toBe("Post three times a week");
    const status = blocksOf(rowsOf().find((r) => r.id === deriveRowId(TURN, "status"))!)[0] as { props: { status: string } };
    expect(status.props.status).toBe("stopped");
  });

  it("leaving without Stop finishes the turn in the background and saves all of it", async () => {
    const release = hold(1, [{ text: "Post three times a week " }], [{ text: "and keep one day for a long one." }]);
    const leave = new AbortController();
    const res = await post({ ask: "how often should I post?", turnId: TURN }, { signal: leave.signal });
    const reading = readAll(res).catch(() => "");
    leave.abort(); // no flag: the creator closed the tab
    release();
    await reading;
    await Promise.all(kept);
    const text = blocksOf(rowsOf().find((r) => r.id === deriveRowId(TURN, "text"))!)[0] as { props: { text: string } };
    expect(text.props.text).toBe("Post three times a week and keep one day for a long one.");
    expect(rowsOf().some((r) => r.id === deriveRowId(TURN, "status"))).toBe(false);
  });

  it("Stop while the model streams (the stream's abort) saves as stopped, with no error frame", async () => {
    const release = hold(1, [{ text: "Post three times a week " }], [{ text: "and keep one day for a long one." }]);
    const stop = new AbortController();
    const res = await post({ ask: "how often should I post?", turnId: TURN }, { signal: stop.signal });
    const reading = readAll(res).catch(() => "");
    await setStopFlag("u1", TURN);
    stop.abort();
    release(); // the next chunk meets the aborted stream: the loop throws out of the round
    const sse = await reading;
    await Promise.all(kept);
    expect(sse).not.toContain("event: error");
    expect(rowsOf().map((r) => r.id)).toEqual([deriveRowId(TURN, "text"), deriveRowId(TURN, "status")]);
    const text = blocksOf(rowsOf()[0]!)[0] as { props: { text: string } };
    expect(text.props.text).toBe("Post three times a week");
    const status = blocksOf(rowsOf()[1]!)[0] as { props: { status: string } };
    expect(status.props.status).toBe("stopped");
  });

  it("a disconnect whose Stop flag cannot be read ends cut off, keeping what streamed", async () => {
    vi.stubEnv("NODE_ENV", "production"); // production without Upstash: no flag answer can be trusted
    const release = hold(1, [{ text: "Post three times a week " }], [{ text: "and keep one day for a long one." }]);
    const leave = new AbortController();
    const res = await post({ ask: "how often should I post?", turnId: TURN }, { signal: leave.signal });
    const reading = readAll(res).catch(() => "");
    leave.abort();
    release();
    const sse = await reading;
    await Promise.all(kept);
    expect(sse).toContain("The answer was cut off.");
    const text = blocksOf(rowsOf().find((r) => r.id === deriveRowId(TURN, "text"))!)[0] as { props: { text: string } };
    expect(text.props.text).toBe("Post three times a week");
    const status = blocksOf(rowsOf().find((r) => r.id === deriveRowId(TURN, "status"))!)[0] as { props: { status: string } };
    expect(status.props.status).toBe("cut-off");
  });

  it("a run whose row cannot be written is not billed, not shown, and not listed as delivered", async () => {
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    failRunWrite();
    const sse = await readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    expect(sse).toContain("The answer was cut off.");
    expect(sse).not.toContain('"hook-card"');
    expect(ledger).toEqual([]);
    expect(rowsOf().map((r) => r.id)).toEqual([deriveRowId(TURN, "status")]);
    const status = blocksOf(rowsOf()[0]!)[0] as { props: { status: string; deliveredSkills: string[] } };
    expect(status.props).toMatchObject({ status: "cut-off", deliveredSkills: [] });
  });

  it("a request with no turnId still works (an old client), under a server-minted id", async () => {
    script([textRound("Lead with the answer.")]);
    const sse = await readAll(await post({ ask: "help" }));
    expect(sse).toMatch(/"turnId":"[0-9a-f-]{36}"/);
    expect(rowsOf()).toHaveLength(1);
  });
});

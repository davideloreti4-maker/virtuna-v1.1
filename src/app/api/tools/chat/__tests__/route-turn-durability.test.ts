/**
 * route-turn-durability.test.ts — the chat route saves every turn as it ended: done, Stop, error, or
 * the creator leaving (turn durability spec §2, §4.2, §4.3, §4.5). The real route and loop, with only
 * the I/O faked (turn-harness.ts).
 */
import { describe, expect, it, vi } from "vitest";
import {
  db,
  failRound,
  failRunWrite,
  hold,
  holdRun,
  holdRunWrite,
  kept,
  ledger,
  post,
  readAll,
  script,
  settle,
  HOOK_CARD,
  callRound,
  textRound,
} from "./turn-harness";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { setStopFlag } from "@/lib/threads/stop-flags";
import { SOFT_DEADLINE_MS, STOP_WATCH_MS } from "@/lib/tools/turn-control";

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
    // Its cut-off row is saved, so the client may offer Retry the rest (Minor 2).
    expect(sse).toContain('"resumable":true');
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

  // ── Final fix wave (C1, I1, Minor 2) ──

  const statusOf = () =>
    (blocksOf(rowsOf().find((r) => r.id === deriveRowId(TURN, "status"))!)[0] as { props: { status: string; deliveredSkills?: string[] } }).props;

  it("C1: a Stop flag with no disconnect at all: the paid run that returns afterwards is discarded and the turn ends stopped", async () => {
    // Vercel without cancellation never fires request.signal; the watch is held still here, so only
    // the loop's read after the run can see the flag.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const run = holdRun();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const reading = readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    await run.reached;
    await setStopFlag("u1", TURN);
    run.release();
    const sse = await reading;
    await Promise.all(kept);
    await settle();
    expect(sse).not.toContain('"hook-card"');
    expect(sse).not.toContain("event: error");
    expect(ledger).toEqual([]);
    expect(rowsOf().map((r) => r.id)).toEqual([deriveRowId(TURN, "status")]);
    expect(statusOf().status).toBe("stopped");
  });

  it("C1/I1: a Stop during the final round's words with no disconnect is seen by the route's watch, and saved as stopped", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const release = hold(1, [{ text: "Post three times a week " }], [{ text: "and keep one day for a long one." }]);
    const reading = readAll(await post({ ask: "how often should I post?", turnId: TURN }));
    await setStopFlag("u1", TURN);
    await vi.advanceTimersByTimeAsync(STOP_WATCH_MS);
    // The round is still held: the route ended the turn without waiting for it.
    const sse = await reading;
    expect(sse).not.toContain("event: error");
    expect(rowsOf().map((r) => r.id)).toEqual([deriveRowId(TURN, "text"), deriveRowId(TURN, "status")]);
    expect((blocksOf(rowsOf()[0]!)[0] as { props: { text: string } }).props.text).toBe("Post three times a week");
    expect(statusOf().status).toBe("stopped");
    release();
    await settle();
    expect(rowsOf()).toHaveLength(2);
  });

  it("I1: Stop during a paid run writes the stopped rows at once, before the run returns; the run then returns to nothing", async () => {
    const run = holdRun();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const stop = new AbortController();
    const reading = readAll(await post({ ask: "hooks for meal prep", turnId: TURN }, { signal: stop.signal })).catch(() => "");
    await run.reached;
    await setStopFlag("u1", TURN);
    stop.abort();
    await reading;
    await Promise.all(kept);
    // The run is still out.
    expect(rowsOf().map((r) => r.id)).toEqual([deriveRowId(TURN, "status")]);
    expect(statusOf().status).toBe("stopped");
    run.release();
    await settle();
    expect(rowsOf().map((r) => r.id)).toEqual([deriveRowId(TURN, "status")]);
    expect(ledger).toEqual([]);
  });

  it("I1: the soft deadline during a paid run writes the cut-off rows at the deadline, not when the run returns", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const run = holdRun();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const reading = readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    await run.reached;
    await vi.advanceTimersByTimeAsync(SOFT_DEADLINE_MS);
    const sse = await reading;
    expect(sse).toContain("The answer was cut off.");
    expect(sse).toContain('"resumable":true');
    expect(rowsOf().map((r) => r.id)).toEqual([deriveRowId(TURN, "status")]);
    expect(statusOf()).toMatchObject({ status: "cut-off", deliveredSkills: [] });
    run.release();
    await settle();
    expect(rowsOf().map((r) => r.id)).toEqual([deriveRowId(TURN, "status")]);
    expect(ledger).toEqual([]);
  });

  it("I1: a run whose row is being written when the turn ends early is waited for, and listed as delivered", async () => {
    vi.stubEnv("NODE_ENV", "production"); // no Upstash: the disconnect's flag read is "unknown" → cut off
    const write = holdRunWrite();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const leave = new AbortController();
    const reading = readAll(await post({ ask: "hooks for meal prep", turnId: TURN }, { signal: leave.signal })).catch(() => "");
    await write.reached;
    leave.abort();
    await settle();
    // The route waits for the write that is out before it saves the turn's end.
    expect(rowsOf().some((r) => r.id === deriveRowId(TURN, "status"))).toBe(false);
    write.release();
    const sse = await reading;
    await Promise.all(kept);
    await settle();
    // Its cards are in the thread for the next read, but no frame goes out after the turn ended.
    expect(sse).not.toContain('"hook-card"');
    expect(rowsOf().map((r) => r.id)).toEqual([deriveRowId(TURN, "run:0"), deriveRowId(TURN, "status")]);
    expect(statusOf()).toMatchObject({ status: "cut-off", deliveredSkills: ["hooks"] });
    // The row is in the thread, so the run is charged, once.
    expect(ledger).toEqual([{ action: "hooks" }]);
  });

  it("Minor 2: an error frame is resumable only when the cut-off row was saved", async () => {
    // The turn breaks before any word, and the database is down for its save.
    script([
      (): AsyncIterable<unknown> => {
        db().failOn("messages", "insert");
        throw new Error("DashScope 500");
      },
    ]);
    const sse = await readAll(await post({ ask: "how often should I post?", turnId: TURN }));
    expect(sse).toContain("The answer was cut off.");
    expect(sse).not.toContain("resumable");
    expect(rowsOf()).toEqual([]);
  });

  it("Minor 2: with dispatch off an error is never resumable (that path writes no cut-off row)", async () => {
    vi.stubEnv("CHAT_AGENT_DISPATCH", "false");
    failRound(1, new Error("DashScope 500"));
    const sse = await readAll(await post({ ask: "how often should I post?", turnId: TURN }));
    expect(sse).toContain("The answer was cut off.");
    expect(sse).not.toContain("resumable");
  });
});

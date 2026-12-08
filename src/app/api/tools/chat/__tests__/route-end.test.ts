/**
 * The chat turn's end on its question row (live sample D1, D2 of 2026-12-08). A chat turn stores several
 * answer rows over time (one per dispatched run, then its words), so the question's run ends `done` only
 * once the last of them is stored; a turn that ended early (Stop) stays `failed`. The question carries the
 * turn's `turnId` from its first write, so a reloaded tab can stop it (`/api/tools/chat/stop`). The real
 * route and loop, with only the I/O faked (turn-harness.ts); the store's assistant inserts land late
 * (end-order.ts), so a `done` written too early would land before the row it must follow.
 */
import { beforeEach, describe, expect, it, type Mock } from "vitest";
import { callRound, db, holdRun, kept, post, readAll, reportRun, script, settle, textRound } from "./turn-harness";
import { createServiceClient } from "@/lib/supabase/service";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { setStopFlag } from "@/lib/threads/stop-flags";
import { watchRunEnd } from "@/lib/run-steps/__tests__/end-order";
import type { FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const question = () => db().tables.messages!.find((r) => r.role === "user")!;
const questionRun = () => (question().body as { run: { skill: string; ended?: string; turnId?: string } }).run;
const assistantIds = () => db().tables.messages!.filter((r) => r.role === "assistant").map((r) => String(r.id));

let watch: ReturnType<typeof watchRunEnd>;
beforeEach(() => {
  // The harness's service client (the store, with its held writes), watched.
  watch = watchRunEnd((createServiceClient as Mock)() as FakeMessagesDb["client"], () => db().tables);
  (createServiceClient as Mock).mockReturnValue(watch.client);
});

describe("chat turn: the question's run ends `done` after the turn's last row", () => {
  it("a hooks turn: the run's row, then the words, then `done` — never before the words land", async () => {
    reportRun((ctx) => {
      ctx.onStage?.("Generating", "active");
      ctx.onStage?.("Generating", "done");
    });
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    await readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));

    expect(assistantIds()).toEqual([deriveRowId(TURN, "run:0"), deriveRowId(TURN, "text")]);
    expect(watch.firstDone()).toEqual({ ended: "done", answers: [deriveRowId(TURN, "run:0"), deriveRowId(TURN, "text")] });
    expect(questionRun()).toMatchObject({ skill: "hooks", ended: "done" });
  });

  it("a plain answer: `done` after its words row", async () => {
    script([textRound("Post at 7.")]);
    await readAll(await post({ ask: "when should I post?", turnId: TURN }));
    expect(watch.firstDone()).toEqual({ ended: "done", answers: [deriveRowId(TURN, "text")] });
    expect(questionRun()).toMatchObject({ skill: "chat", ended: "done" });
  });

  it("Stop mid-run: the run stays `failed`, never `done`", async () => {
    reportRun((ctx) => ctx.onStage?.("Finding proven outliers", "active"));
    const run = holdRun();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const stop = new AbortController();
    const reading = readAll(await post({ ask: "hooks for meal prep", turnId: TURN }, { signal: stop.signal })).catch(() => "");
    await run.reached;
    await setStopFlag("u1", TURN);
    stop.abort();
    await reading;
    run.release();
    await Promise.all(kept);
    await settle();
    expect(watch.firstDone()).toBeUndefined();
    expect(questionRun().ended).toBe("failed");
  });
});

describe("chat turn: the question carries its turnId (D2)", () => {
  it("from the run's first write (a reload mid-run can stop it), to its last", async () => {
    reportRun((ctx) => ctx.onStage?.("Finding proven outliers", "active"));
    const run = holdRun();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const reading = readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    await run.reached;
    // Mid-run, what a reloaded tab reads: the turn's id is already there.
    expect(questionRun()).toMatchObject({ turnId: TURN });
    run.release();
    await reading;
    await Promise.all(kept);
    expect(questionRun()).toMatchObject({ turnId: TURN, ended: "done" });
  });

  it("an old client's turn (no turnId sent): the id the server minted, the one its rows are derived from", async () => {
    script([textRound("Post at 7.")]);
    const sse = await readAll(await post({ ask: "when should I post?" }));
    const meta = JSON.parse(sse.split("\n\n").find((f) => f.startsWith("event: meta\n"))!.split("\ndata: ")[1]!) as { turnId: string };
    expect(questionRun().turnId).toBe(meta.turnId);
    expect(assistantIds()).toEqual([deriveRowId(meta.turnId, "text")]);
  });
});

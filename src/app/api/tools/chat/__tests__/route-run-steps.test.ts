/**
 * The chat route reports its turn as steps (spec 2026-12-07 §3.3): a dispatched run's boundaries become
 * `run-step` frames through the turn's own gate, the question row keeps the run, the turn's last row keeps
 * the list; after Stop no step goes out and the stopped row keeps the list with the working step
 * crossed. The real route and loop, with only the I/O faked (turn-harness.ts).
 *
 * (`route-steps.test.ts` beside it holds the chat step progress's own `step` frames, #673.)
 */
import { describe, expect, it, vi, type Mock } from "vitest";
import { callRound, db, failRound, holdRun, holdRunWrite, kept, post, readAll, reportRun, script, settle, textRound } from "./turn-harness";
import { createServiceClient } from "@/lib/supabase/service";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { setStopFlag } from "@/lib/threads/stop-flags";
import { SOFT_DEADLINE_MS } from "@/lib/tools/turn-control";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const PROOF = {
  handle: "nia.makes",
  videoUrl: "https://www.tiktok.com/@nia.makes/video/1",
  coverUrl: "https://cdn.example/c.jpg",
  hookTemplate: null,
  archetype: null,
  multiplier: 14,
  views: 2_100_000,
  baselineLabel: "vs followers",
  fitLabel: null,
  teardownId: "td-1",
  spokenHook: null,
};
const assistantRows = () => db().tables.messages!.filter((r) => r.role === "assistant");
const question = () => db().tables.messages!.find((r) => r.role === "user")!;
const stepsOf = (sse: string) =>
  sse
    .split("\n\n")
    .filter((f) => f.startsWith("event: run-step\n"))
    .map((f) => JSON.parse(f.split("\n").find((l) => l.startsWith("data: "))!.slice(6)) as { id: string; status: string; words: string });
const rowSteps = (id: string) => ((assistantRows().find((r) => r.id === id)!.body as { steps?: Array<{ id: string; status: string }> }).steps ?? []);
type Client = { from: (table: string) => unknown };
/** The harness's service client, its updates landing `ms` later (a real round trip), everything else as is. */
function slowUpdates(client: Client, ms: number): Client {
  return {
    from: (table: string) => {
      const target = client.from(table) as Record<string | symbol, unknown>;
      let updating = false;
      const proxy: Record<string | symbol, unknown> = new Proxy(target, {
        get(t, key) {
          const value = t[key];
          if (key === "then" && updating) {
            return (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
              new Promise((r) => setTimeout(r, ms)).then(() => (value as (a: unknown, b: unknown) => unknown).call(t, resolve, reject));
          }
          if (typeof value !== "function") return value;
          return (...args: unknown[]) => {
            if (key === "update") updating = true;
            const out = (value as (...a: unknown[]) => unknown).apply(t, args);
            return out === t ? proxy : out;
          };
        },
      });
      return proxy;
    },
  };
}
/** The real runner's order (measured in the hooks route's route-steps test). */
const reportAll = () =>
  reportRun((ctx) => {
    ctx.onStage?.("Finding proven outliers", "active");
    ctx.onStage?.("Finding proven outliers", "done");
    ctx.onSource?.(PROOF);
    ctx.onStage?.("Generating", "active");
    ctx.onStage?.("Generating", "done");
  });

describe("chat turn steps", () => {
  it("a hooks turn: its steps stream in order, ride the turn's text row, and the question row keeps the run", async () => {
    reportAll();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const sse = await readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    expect(stepsOf(sse).map((s) => [s.id, s.status])).toEqual([
      ["find", "active"],
      ["find", "done"],
      ["source", "done"],
      ["write", "active"],
      ["write", "done"],
    ]);
    expect(rowSteps(deriveRowId(TURN, "text")).map((s) => s.id)).toEqual(["find", "source", "write"]);
    expect(rowSteps(deriveRowId(TURN, "run:0"))).toEqual([]);
    const run = (question().body as { run: { skill: string; steps: unknown[]; ended?: string } }).run;
    expect(run.skill).toBe("hooks");
    expect(run.steps).toHaveLength(3);
    // Every row of the turn is stored: the run is over (live sample D1).
    expect(run.ended).toBe("done");
  });

  it("a hooks turn's find report: the compared covers ride the find step through the turn's gate, never an evidence frame; the views ride the chip", async () => {
    reportRun((ctx) => {
      ctx.onStage?.("Finding proven outliers", "active");
      ctx.onFind?.({ carried: false, items: [{ kind: "video", image: "https://cdn.example/a.jpg", label: "creator_a" }] });
      ctx.onStage?.("Finding proven outliers", "done");
      ctx.onSource?.(PROOF);
      ctx.onStage?.("Generating", "active");
      ctx.onStage?.("Generating", "done");
    });
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const sse = await readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    const steps = stepsOf(sse) as Array<{ id: string; status: string; words: string; evidence?: { items?: unknown[]; source?: { metric?: string } } }>;
    expect(steps.map((s) => [s.id, s.status, s.words])).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "active", "Writing hooks on its shape"],
      ["write", "done", "Wrote hooks on its shape"],
    ]);
    expect(steps[1]!.evidence).toEqual({ items: [{ kind: "video", image: "https://cdn.example/a.jpg" }] });
    expect(steps[3]!.evidence!.source!.metric).toBe("2.1M views");
    expect(sse).not.toContain("event: evidence\n");
    const keptFind = (rowSteps(deriveRowId(TURN, "text")) as Array<{ id: string; evidence?: unknown }>).find((s) => s.id === "find");
    expect(keptFind!.evidence).toEqual({ items: [{ kind: "video", image: "https://cdn.example/a.jpg" }] });
  });

  it("a find report after Stop never goes out, and the stopped row keeps the find step as it was", async () => {
    reportRun(
      (ctx) => ctx.onStage?.("Finding proven outliers", "active"),
      (ctx) => ctx.onFind?.({ carried: false, items: [{ kind: "video", image: "https://cdn.example/late.jpg" }] }),
    );
    const run = holdRun();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const stop = new AbortController();
    const reading = readAll(await post({ ask: "hooks for meal prep", turnId: TURN }, { signal: stop.signal })).catch(() => "");
    await run.reached;
    await setStopFlag("u1", TURN);
    stop.abort();
    const sse = await reading;
    await Promise.all(kept);
    run.release();
    await settle();
    expect(sse).not.toContain("late.jpg");
    expect(rowSteps(deriveRowId(TURN, "status"))).toEqual([{ id: "find", words: "Looking through proven videos", status: "failed" }]);
    expect(JSON.stringify(question().body)).not.toContain("late.jpg");
  });

  it("a turn whose last round writes nothing still keeps its steps, on exactly one of its rows (the text row if any, else its last run row)", async () => {
    reportAll();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("")]);
    await readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    const holders = assistantRows().filter((r) => ((r.body as { steps?: unknown[] }).steps ?? []).length > 0);
    expect(holders).toHaveLength(1);
    const hasText = assistantRows().some((r) => r.id === deriveRowId(TURN, "text"));
    expect(holders[0]!.id).toBe(deriveRowId(TURN, hasText ? "text" : "run:0"));
    expect(rowSteps(holders[0]!.id as string).map((s) => s.id)).toEqual(["find", "source", "write"]);
  });

  it("Stop mid-run: no step goes out after Stop; the stopped row keeps the steps reached, the working one crossed", async () => {
    reportRun(
      (ctx) => ctx.onStage?.("Finding proven outliers", "active"),
      (ctx) => {
        ctx.onStage?.("Finding proven outliers", "done");
        ctx.onSource?.(PROOF);
        ctx.onStage?.("Generating", "active");
      },
    );
    const run = holdRun();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const stop = new AbortController();
    const reading = readAll(await post({ ask: "hooks for meal prep", turnId: TURN }, { signal: stop.signal })).catch(() => "");
    await run.reached;
    await setStopFlag("u1", TURN);
    stop.abort();
    const sse = await reading;
    await Promise.all(kept);
    run.release();
    await settle();
    expect(sse).not.toContain("Picked the video to build on");
    expect(sse).not.toContain("2.1M views");
    expect(sse).not.toContain("Writing hooks");
    expect(rowSteps(deriveRowId(TURN, "status"))).toEqual([expect.objectContaining({ id: "find", status: "failed" })]);
    const stored = (question().body as { run: { steps: Array<{ id: string }>; ended?: string } }).run;
    expect(stored.ended).toBe("failed");
    expect(stored.steps.map((s) => s.id)).toEqual(["find"]);
  });

  it("the deadline mid-run: what the run reports while the turn's end is being saved never goes out, live or kept", async () => {
    // The stream is still open while the cut-off rows are written: a step reported then would reach the
    // creator if the recorder did not send through the turn's own gate.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    reportRun(
      (ctx) => ctx.onStage?.("Finding proven outliers", "active"),
      (ctx) => {
        ctx.onStage?.("Finding proven outliers", "done");
        ctx.onSource?.(PROOF);
        ctx.onStage?.("Generating", "active");
      },
    );
    const run = holdRun();
    // Armed as the run starts: the next `threads` touch is the turn's end being saved.
    const save = holdRunWrite();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const reading = readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    await run.reached;
    await vi.advanceTimersByTimeAsync(SOFT_DEADLINE_MS);
    await save.reached;
    run.release();
    await settle();
    save.release();
    const sse = await reading;
    await Promise.all(kept);
    await settle();
    expect(sse).toContain("The answer was cut off.");
    expect(stepsOf(sse).map((s) => [s.id, s.status])).toEqual([["find", "active"]]);
    expect(sse).not.toContain("Picked the video to build on");
    expect(sse).not.toContain("2.1M views");
    expect(rowSteps(deriveRowId(TURN, "status"))).toEqual([expect.objectContaining({ id: "find", status: "failed" })]);
    const stored = (question().body as { run: { steps: Array<{ id: string; status: string }>; ended?: string } }).run;
    expect(stored.ended).toBe("failed");
    expect(stored.steps.map((s) => [s.id, s.status])).toEqual([["find", "failed"]]);
  });

  it("Stop on a slow database: the stream closes only once the run's last progress write (ended, crossed) has landed", async () => {
    // Serverless may freeze the function once the response ends: a write still out then may never land.
    (createServiceClient as Mock).mockReturnValue(slowUpdates((createServiceClient as Mock)() as Client, 30));
    reportRun((ctx) => ctx.onStage?.("Finding proven outliers", "active"));
    const run = holdRun();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const stop = new AbortController();
    const reading = readAll(await post({ ask: "hooks for meal prep", turnId: TURN }, { signal: stop.signal })).catch(() => "");
    await run.reached;
    await setStopFlag("u1", TURN);
    stop.abort();
    await reading;
    const stored = (question().body as { run: { steps: Array<{ id: string; status: string }>; ended?: string } }).run;
    expect(stored.ended).toBe("failed");
    expect(stored.steps.map((s) => [s.id, s.status])).toEqual([["find", "failed"]]);
    run.release();
    await Promise.all(kept);
    await settle();
  });

  it("a dispatch-off turn that fails: its question's run is stored ended, and nothing is sent after the error", async () => {
    // The (8b) path (dispatch off, or a persona turn) writes no answer when it breaks: without the end, the
    // question would claim a run still working.
    vi.stubEnv("CHAT_AGENT_DISPATCH", "false");
    failRound(1, new Error("DashScope 500"));
    const sse = await readAll(await post({ ask: "how often should I post?", turnId: TURN }));
    expect(sse).toContain("The answer was cut off.");
    expect(stepsOf(sse)).toEqual([]);
    expect(sse.trim().split("\n\n").at(-1)).toMatch(/^event: error\n/);
    expect(assistantRows()).toEqual([]);
    expect((question().body as { run: unknown }).run).toEqual(expect.objectContaining({ skill: "chat", steps: [], ended: "failed" }));
  });

  it("a plain answer: no run-step frame; nothing but the run's name is kept", async () => {
    script([textRound("Post at 7.")]);
    const sse = await readAll(await post({ ask: "when should I post?", turnId: TURN }));
    expect(stepsOf(sse)).toEqual([]);
    expect(rowSteps(deriveRowId(TURN, "text"))).toEqual([]);
    expect((question().body as { run: { skill: string; steps: unknown[] } }).run).toMatchObject({ skill: "chat", steps: [] });
  });
});

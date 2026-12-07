/**
 * route-resume.test.ts — "Retry the rest" (turn durability spec §4.5): a POST with `resumeOf` continues
 * the thread's latest cut-off turn without a new user row, without re-running (or re-charging) a skill
 * that turn delivered, and appends a `resumed` marker whose derived id refuses a second resume (409).
 * The real route and loop, with only the I/O faked (turn-harness.ts).
 */
import { describe, expect, it, vi } from "vitest";
import { db, ledger, post, readAll, script, seedCutOffTurn, textRound, callRound, lastRequest } from "./turn-harness";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { setThreadTitleIfEmpty } from "@/lib/threads/threads";

const CUT = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const NEXT = "7d1f2e3a-1111-4222-8333-944455566677";

describe("Retry the rest", () => {
  it("continues after the cut-off turn: no user row, the delivered skill unbound, a resumed marker", async () => {
    seedCutOffTurn(CUT, { ask: "hooks for meal prep", delivered: ["hooks"], prose: "Five hooks are" });
    const usersBefore = db().userRows("thread-1").length;
    script([textRound("up. I'd open with the cafeteria one.")]);
    await readAll(await post({ ask: "hooks for meal prep", turnId: NEXT, resumeOf: CUT }));
    expect(db().userRows("thread-1")).toHaveLength(usersBefore);
    const tools = (lastRequest().tools as Array<{ function: { name: string } }>).map((t) => t.function.name);
    expect(tools).not.toContain("generate_hooks");
    expect(JSON.stringify(lastRequest().messages)).toContain("Your previous answer was cut off.");
    expect(db().tables.messages!.some((r) => r.id === deriveRowId(CUT, "resumed"))).toBe(true);
    expect(ledger).toEqual([]);
  });

  it("refuses a second resume of the same turn, an older cut-off turn, and a turn that was not cut off", async () => {
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    script([textRound("rest")]);
    await readAll(await post({ ask: "hooks", turnId: NEXT, resumeOf: CUT }));
    expect((await post({ ask: "hooks", turnId: "8e2a3b4c-2222-4333-8444-a55566677788", resumeOf: CUT })).status).toBe(409);
    expect((await post({ ask: "x", turnId: NEXT, resumeOf: "9f3b4c5d-3333-4444-8555-b66677788899" })).status).toBe(409);
  });

  it("a resume that breaks is cut off again, under its own turn, and can itself be resumed", async () => {
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    script([callRound("generate_hooks", { topic: "x" })]);
    // the harness's failRound makes round 2 throw
    const { failRound } = await import("./turn-harness");
    failRound(2, new Error("boom"));
    await readAll(await post({ ask: "hooks", turnId: NEXT, resumeOf: CUT }));
    expect(db().tables.messages!.some((r) => r.id === deriveRowId(NEXT, "status"))).toBe(true);
  });

  // ── Beyond the brief ──

  it("the resume's own cut-off is resumable, and the run it delivered stays unbound and unbilled", async () => {
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    script([callRound("generate_hooks", { topic: "x" })]);
    const { failRound } = await import("./turn-harness");
    failRound(2, new Error("boom"));
    await readAll(await post({ ask: "hooks", turnId: NEXT, resumeOf: CUT }));
    expect(ledger).toEqual([{ action: "hooks" }]);

    // The cut-off row the route itself wrote (not a seed) carries what the resume delivered.
    script([textRound("the rest")]);
    const third = "a1b2c3d4-4444-4555-8666-c77788899900";
    const res = await post({ ask: "hooks", turnId: third, resumeOf: NEXT });
    expect(res.status).toBe(200);
    await readAll(res);
    const tools = (lastRequest().tools as Array<{ function: { name: string } }>).map((t) => t.function.name);
    expect(tools).not.toContain("generate_hooks");
    expect(db().tables.messages!.some((r) => r.id === deriveRowId(NEXT, "resumed"))).toBe(true);
    expect(ledger).toEqual([{ action: "hooks" }]);
  });

  it("only the latest cut-off turn can be resumed", async () => {
    const OLDER = "b2c3d4e5-5555-4666-8777-d88899900011";
    seedCutOffTurn(OLDER, { ask: "ideas", delivered: [], prose: "Two ideas" });
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    expect((await post({ ask: "ideas", turnId: NEXT, resumeOf: OLDER })).status).toBe(409);
    expect(db().tables.messages!.some((r) => r.id === deriveRowId(OLDER, "resumed"))).toBe(false);
    script([textRound("rest")]);
    const res = await post({ ask: "hooks", turnId: NEXT, resumeOf: CUT });
    expect(res.status).toBe(200);
    await readAll(res);
  });

  it("once the later cut-off is resumed, the older one is the latest open one (the client's rule too)", async () => {
    const OLDER = "b2c3d4e5-5555-4666-8777-d88899900011";
    seedCutOffTurn(OLDER, { ask: "ideas", delivered: [], prose: "Two ideas" });
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    script([textRound("rest"), textRound("the other rest")]);
    await readAll(await post({ ask: "hooks", turnId: NEXT, resumeOf: CUT }));
    const res = await post({ ask: "ideas", turnId: "8e2a3b4c-2222-4333-8444-a55566677788", resumeOf: OLDER });
    expect(res.status).toBe(200);
    await readAll(res);
    expect(db().tables.messages!.some((r) => r.id === deriveRowId(OLDER, "resumed"))).toBe(true);
  });

  it("two resumes of one turn racing: one runs, the other is refused", async () => {
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    script([textRound("rest"), textRound("rest again")]);
    const [a, b] = await Promise.all([
      post({ ask: "hooks", turnId: NEXT, resumeOf: CUT }),
      post({ ask: "hooks", turnId: "8e2a3b4c-2222-4333-8444-a55566677788", resumeOf: CUT }),
    ]);
    await Promise.all([readAll(a), readAll(b)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(db().tables.messages!.filter((r) => r.id === deriveRowId(CUT, "resumed"))).toHaveLength(1);
  });

  it("a resume is not a new ask: no pin, no guessed-run hint, no title", async () => {
    vi.stubEnv("ENGINE_GUESS_PIN", "true"); // "hooks for meal prep" would pin round 1 to generate_hooks
    seedCutOffTurn(CUT, { ask: "hooks for meal prep", delivered: [], prose: "Five hooks are" });
    script([textRound("up.")]);
    const sse = await readAll(await post({ ask: "hooks for meal prep", turnId: NEXT, resumeOf: CUT }));
    expect(lastRequest().tool_choice).toBe("auto");
    expect(sse).not.toContain("event: predispatch");
    expect(setThreadTitleIfEmpty).not.toHaveBeenCalled();
  });
});

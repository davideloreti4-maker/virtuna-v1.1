/**
 * route-resume.test.ts — "Retry the rest" (turn durability spec §4.5): a POST with `resumeOf` continues
 * the thread's latest cut-off turn without a new user row, without re-running (or re-charging) a skill
 * that turn delivered, and appends a `resumed` marker whose derived id refuses a second resume (409).
 * The real route and loop, with only the I/O faked (turn-harness.ts).
 */
import { describe, expect, it, vi } from "vitest";
import { db, failRound, ledger, post, readAll, script, seedCutOffTurn, textRound, callRound, lastRequest, requestAt } from "./turn-harness";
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

  it("once the later cut-off is resumed, the older one still cannot be: a question came after it (owner 2026-12-07, last turn only)", async () => {
    const OLDER = "b2c3d4e5-5555-4666-8777-d88899900011";
    seedCutOffTurn(OLDER, { ask: "ideas", delivered: [], prose: "Two ideas" });
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    script([textRound("rest"), textRound("the other rest")]);
    await readAll(await post({ ask: "hooks", turnId: NEXT, resumeOf: CUT }));
    const res = await post({ ask: "ideas", turnId: "8e2a3b4c-2222-4333-8444-a55566677788", resumeOf: OLDER });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "nothing to resume" });
    expect(db().tables.messages!.some((r) => r.id === deriveRowId(OLDER, "resumed"))).toBe(false);
  });

  it("a cut-off turn with a newer question after it is not resumed: its continuation would land under that question", async () => {
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    // The creator asked something else after the cut-off (a plain chat turn that finished).
    db().tables.messages!.push(
      { id: "later-user", thread_id: "thread-1", role: "user", created_at: "2025-12-31T01:00:00.000Z", body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "markdown", props: { text: "what about captions?" } }] } },
      { id: "later-answer", thread_id: "thread-1", role: "assistant", created_at: "2025-12-31T01:00:01.000Z", body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "markdown", props: { text: "Keep them short." } }] } },
    );
    const before = db().tables.messages!.length;
    const res = await post({ ask: "hooks", turnId: NEXT, resumeOf: CUT });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "nothing to resume" });
    expect(db().tables.messages!.some((r) => r.id === deriveRowId(CUT, "resumed"))).toBe(false);
    expect(db().tables.messages!).toHaveLength(before);
    expect(lastRequest()).toBeUndefined();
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

  // ── Fix round 1 ──

  const statusOf = (turnId: string) =>
    ((db().tables.messages!.find((r) => r.id === deriveRowId(turnId, "status"))!.body as { blocks: unknown[] }).blocks[0] as {
      props: { status: string; deliveredSkills?: string[] };
    }).props;
  const boundTools = () => (lastRequest().tools as Array<{ function: { name: string } }>).map((t) => t.function.name);

  it("a resume chain never re-runs a delivered skill: the resume's cut-off inherits what its turn delivered", async () => {
    seedCutOffTurn(CUT, { ask: "hooks for meal prep", delivered: ["hooks"], prose: "Five hooks are" });
    failRound(1, new Error("boom")); // the resume breaks before any run
    await readAll(await post({ ask: "hooks for meal prep", turnId: NEXT, resumeOf: CUT }));
    expect(statusOf(NEXT)).toMatchObject({ status: "cut-off", deliveredSkills: ["hooks"] });

    script([textRound("ignored"), textRound("up.")]);
    const res = await post({ ask: "hooks for meal prep", turnId: "a1b2c3d4-4444-4555-8666-c77788899900", resumeOf: NEXT });
    expect(res.status).toBe(200);
    await readAll(res);
    expect(boundTools()).not.toContain("generate_hooks");
    // Words only once cards landed (owner 2026-12-07): no other paid skill either.
    expect(boundTools()).not.toContain("generate_ideas");
    expect(ledger).toEqual([]);
  });

  it("a resume that withholds every generator tells the model they already ran, not to buy credits", async () => {
    seedCutOffTurn(CUT, { ask: "ideas then hooks", delivered: ["ideas", "hooks"], prose: "Here are both" });
    script([textRound("The second hook is the strongest.")]);
    const sse = await readAll(await post({ ask: "ideas then hooks", turnId: NEXT, resumeOf: CUT }));
    expect(boundTools()).not.toContain("generate_hooks");
    expect(boundTools()).not.toContain("generate_ideas");
    const system = (lastRequest().messages as Array<{ content: string }>)[0]!.content;
    expect(system).toContain("already ran earlier in this answer");
    expect(system).not.toContain("needs an account with credits");
    expect(sse).toContain("The second hook is the strongest.");
  });

  it("refuses a resume under the cut-off turn's own id, before writing anything", async () => {
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    const before = db().tables.messages!.length;
    expect((await post({ ask: "hooks", turnId: CUT, resumeOf: CUT })).status).toBe(409);
    expect(db().tables.messages!).toHaveLength(before);
  });

  it("a resume after cards landed carries no chip: no pinned run, no certain predispatch", async () => {
    seedCutOffTurn(CUT, { ask: "hooks", delivered: ["hooks"], prose: "Part" });
    script([textRound("rest")]);
    // `anchor` and `cards` ride only beside a skill (2d), so dropping the skill drops them too.
    const sse = await readAll(await post({ ask: "hooks", turnId: NEXT, resumeOf: CUT, skill: "hooks" }));
    expect(lastRequest().tool_choice).toBe("auto");
    expect(sse).not.toContain("event: predispatch");
  });

  it("a chip turn cut off before any card keeps its pin on the resume: the chip's run, as the chip asked (Minor 3)", async () => {
    seedCutOffTurn(CUT, { ask: "Make these punchier", delivered: [], prose: "Let me" });
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const sse = await readAll(await post({ ask: "Make these punchier", turnId: NEXT, resumeOf: CUT, skill: "hooks", anchor: "The cafeteria locks at 2am." }));
    // Round 1 is pinned to the chip's generator, as on the original send.
    expect(requestAt(0).tool_choice).toEqual({ type: "function", function: { name: "generate_hooks" } });
    expect(sse).toContain('event: predispatch\ndata: {"skill":"hooks","certain":true}');
    expect(ledger).toEqual([{ action: "hooks" }]);
  });

  it("with dispatch off a resume is refused before the marker, the user row or a run", async () => {
    vi.stubEnv("CHAT_AGENT_DISPATCH", "false");
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    const before = db().tables.messages!.length;
    expect((await post({ ask: "hooks", turnId: NEXT, resumeOf: CUT })).status).toBe(409);
    expect(db().tables.messages!).toHaveLength(before);
    expect(lastRequest()).toBeUndefined();
  });

  // ── Owner ruling 2026-12-07: words only once cards landed ──

  const toolResults = () =>
    (lastRequest().messages as Array<{ role: string; content?: string }>).filter((m) => m.role === "tool").map((m) => m.content).join(" ");

  it("cards landed: the resume binds no paid skill, and a call to another one is told to finish in words, unbilled", async () => {
    seedCutOffTurn(CUT, { ask: "hooks for meal prep", delivered: ["hooks"], prose: "Five hooks are" });
    // The live failure: the model reached for a DIFFERENT paid skill and called its cards "fresh hooks".
    script([callRound("generate_ideas", { topic: "meal prep" }), textRound("up. I'd open with the cafeteria one.")]);
    const sse = await readAll(await post({ ask: "hooks for meal prep", turnId: NEXT, resumeOf: CUT }));
    expect(boundTools()).not.toContain("generate_hooks");
    expect(boundTools()).not.toContain("generate_ideas");
    expect(toolResults()).toContain("send a new message");
    expect(toolResults()).not.toContain("needs an account with credits");
    expect(sse).not.toContain('"idea-card"');
    expect(sse).not.toContain("event: dispatch");
    expect(ledger).toEqual([]);
  });

  it("no card landed: the resume binds skills as a normal turn, and the note still goes to the model", async () => {
    seedCutOffTurn(CUT, { ask: "hooks for meal prep", delivered: [], prose: "Let me" });
    script([textRound("make those.")]);
    await readAll(await post({ ask: "hooks for meal prep", turnId: NEXT, resumeOf: CUT }));
    expect(boundTools()).toContain("generate_hooks");
    expect(boundTools()).toContain("generate_ideas");
    expect(JSON.stringify(lastRequest().messages)).toContain("Your previous answer was cut off.");
  });
});

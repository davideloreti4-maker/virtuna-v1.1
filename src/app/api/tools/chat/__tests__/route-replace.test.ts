/**
 * route-replace.test.ts — Try again and Edit (spec 2026-12-07-chat-regenerate-edit §5.1): a POST with
 * `replaces` stores a new version of the thread's last turn and answers it without the turn it replaces;
 * a POST with `chosen` continues from the version on screen. The real route and loop, with only the I/O
 * faked (turn-harness.ts).
 */
import { describe, expect, it } from "vitest";
import { HOOK_CARD, callRound, db, hookRuns, ideaRuns, ledger, lastRequest, post, readAll, requestAt, script, seedChoice, seedTurn, textRound } from "./turn-harness";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { setThreadTitleIfEmpty } from "@/lib/threads/threads";
import { QWEN_SEED } from "@/lib/engine/qwen/client";
import { resolveVersions } from "@/lib/threads/turn-versions";
import { turnStatusBlock } from "@/lib/tools/blocks";

const Q0 = "10000000-0000-4000-8000-000000000000";
const Q1 = "20000000-0000-4000-8000-000000000000";
const Q2 = "30000000-0000-4000-8000-000000000000";
const T1 = "40000000-0000-4000-8000-000000000000";
const RESUME = "50000000-0000-4000-8000-000000000000";

const context = () => JSON.stringify(lastRequest().messages);
const rowById = (id: string) => db().tables.messages!.find((r) => r.id === id);
const blocksOf = (row: { body?: unknown } | undefined) => ((row?.body as { blocks?: Array<{ type: string; props: unknown }> } | undefined)?.blocks ?? []);
/** The stored thread as the resolver reads it, in stored order. */
const stored = () =>
  [...db().tables.messages!]
    .sort((a, b) => (String(a.created_at) < String(b.created_at) ? -1 : 1))
    .map((r) => ({ id: String(r.id), role: String(r.role), blocks: blocksOf(r) }));

describe("Try again and Edit: replace mode", () => {
  it("Try again: a new question row naming the version it replaces, answered without the old answer, on a fresh seed", async () => {
    seedTurn(Q0, { ask: "what is a hook?", answer: "The first line." });
    seedTurn(Q1, { ask: "best time to post?", answer: "OLD ANSWER evenings" });
    script([textRound("Mornings, mostly.")]);
    const res = await post({ ask: "best time to post?", turnId: T1, replaces: Q1 });
    expect(res.status).toBe(200);
    await readAll(res);

    const question = rowById(deriveRowId(T1, "user"));
    expect(question?.role).toBe("user");
    expect(blocksOf(question)[0]!.props).toEqual({ text: "best time to post?", replaces: Q1 });
    expect(context()).toContain("The first line.");
    expect(context()).not.toContain("OLD ANSWER");
    expect(lastRequest().seed).not.toBe(QWEN_SEED);
    expect(setThreadTitleIfEmpty).not.toHaveBeenCalled();
    expect(rowById(deriveRowId(T1, "text"))).toBeDefined();

    // Read back, the new version is the turn's current one.
    const { last } = resolveVersions(stored());
    expect(last?.members.map((m) => m.userRowId)).toEqual([Q1, deriveRowId(T1, "user")]);
    expect(last?.current).toBe(1);
  });

  it("a plain send still runs on the chat's fixed seed", async () => {
    script([textRound("Hi.")]);
    await readAll(await post({ ask: "hi", turnId: T1 }));
    expect(lastRequest().seed).toBe(QWEN_SEED);
  });

  it("replacing any version of the last turn leaves every version of it out of the context", async () => {
    seedTurn(Q1, { ask: "best time to post?", answer: "FIRST ANSWER" });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1, answer: "SECOND ANSWER" });
    script([textRound("Third.")]);
    await readAll(await post({ ask: "best time to post?", turnId: T1, replaces: Q1 }));
    expect(context()).not.toContain("FIRST ANSWER");
    expect(context()).not.toContain("SECOND ANSWER");
  });

  it("refuses a replace of an older turn, an unknown id, or a replace with a resume: 409, nothing written, no model call", async () => {
    seedTurn(Q0, { ask: "what is a hook?", answer: "The first line." });
    seedTurn(Q1, { ask: "best time to post?", answer: "Evenings." });
    const before = db().tables.messages!.length;
    for (const body of [
      { ask: "what is a hook?", turnId: T1, replaces: Q0 },
      { ask: "best time to post?", turnId: T1, replaces: Q2 },
      { ask: "best time to post?", turnId: T1, replaces: Q1, resumeOf: RESUME },
    ]) {
      const res = await post(body);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "nothing to replace" });
    }
    expect(db().tables.messages!).toHaveLength(before);
    expect(lastRequest()).toBeUndefined();
  });

  it("Edit: the new words, and no skill pinned", async () => {
    seedTurn(Q1, { ask: "hooks for meal prep", blocks: [{ type: "run-header", props: { skill: "hooks" } }, HOOK_CARD], answer: "Five hooks." });
    script([textRound("Here is the strongest one.")]);
    await readAll(await post({ ask: "which one is strongest?", turnId: T1, replaces: Q1 }));
    expect(blocksOf(rowById(deriveRowId(T1, "user")))[0]!.props).toEqual({ text: "which one is strongest?", replaces: Q1 });
    expect(requestAt(0).tool_choice).toBe("auto");
    expect(ledger).toEqual([]);
  });

  it("Try again on a hooks turn: the skill the client names is pinned, gated and billed", async () => {
    seedTurn(Q1, { ask: "hooks for meal prep", blocks: [{ type: "run-header", props: { skill: "hooks" } }, HOOK_CARD], answer: "Five hooks." });
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five fresh ones.")]);
    await readAll(await post({ ask: "hooks for meal prep", turnId: T1, replaces: Q1, skill: "hooks" }));
    expect(JSON.stringify(requestAt(0).tool_choice)).toContain("generate_hooks");
    expect(ledger).toEqual([{ action: "hooks" }]);
  });

  it("a version whose run failed is answered in place: no new question row", async () => {
    seedTurn(Q1, { ask: "best time to post?", answer: "Evenings." });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1 });
    script([textRound("Mornings.")]);
    await readAll(await post({ ask: "best time to post?", turnId: T1, replaces: Q2 }));
    expect(db().userRows("thread-1")).toHaveLength(2);
    expect(rowById(deriveRowId(T1, "user"))).toBeUndefined();
    expect(rowById(deriveRowId(T1, "text"))).toBeDefined();
  });

  it("a retried replacement reuses its question row", async () => {
    seedTurn(Q1, { ask: "best time to post?", answer: "Evenings." });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1 });
    script([textRound("Mornings.")]);
    await readAll(await post({ ask: "best time to post?", turnId: T1, replaces: Q1 }));
    expect(db().userRows("thread-1")).toHaveLength(2);
    expect(rowById(deriveRowId(T1, "user"))).toBeUndefined();
  });
});

describe("chosen: the version on screen when the send was made", () => {
  it("a send made on version 1 writes the choice first, and the model continues from version 1", async () => {
    seedTurn(Q1, { ask: "best time to post?", answer: "FIRST ANSWER" });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1, answer: "SECOND ANSWER" });
    script([textRound("Weekends too.")]);
    await readAll(await post({ ask: "and on weekends?", turnId: T1, chosen: Q1 }));
    expect(blocksOf(rowById(deriveRowId(T1, "choice")))).toEqual([{ type: "turn-choice", props: { chosen: Q1 } }]);
    expect(context()).toContain("FIRST ANSWER");
    expect(context()).not.toContain("SECOND ANSWER");
  });

  it("a choice already current, or a stale one, writes nothing", async () => {
    seedTurn(Q0, { ask: "what is a hook?", answer: "The first line." });
    seedTurn(Q1, { ask: "best time to post?", answer: "FIRST ANSWER" });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1, answer: "SECOND ANSWER" });
    seedChoice(Q1);
    script([textRound("a"), textRound("b")]);
    const ids = ["60000000-0000-4000-8000-000000000000", "70000000-0000-4000-8000-000000000000"];
    await readAll(await post({ ask: "x", turnId: ids[0], chosen: Q1 }));
    expect(rowById(deriveRowId(ids[0]!, "choice"))).toBeUndefined();
    await readAll(await post({ ask: "y", turnId: ids[1], chosen: Q0 }));
    expect(rowById(deriveRowId(ids[1]!, "choice"))).toBeUndefined();
  });

  it("a replacement ignores `chosen`: its own version is current", async () => {
    seedTurn(Q1, { ask: "best time to post?", answer: "FIRST ANSWER" });
    seedTurn(Q2, { ask: "best time to post?", replaces: Q1, answer: "SECOND ANSWER" });
    script([textRound("Third.")]);
    await readAll(await post({ ask: "best time to post?", turnId: T1, replaces: Q1, chosen: Q1 }));
    expect(rowById(deriveRowId(T1, "choice"))).toBeUndefined();
  });
});

describe("Retry the rest on a version that is not current (final review 2026-12-08)", () => {
  it("a resume of the cut-off version makes it current first: the continuation lands in it, and the model continues it", async () => {
    const CUT_V2 = "80000000-0000-4000-8000-000000000000";
    seedTurn(Q1, { ask: "best time to post?", answer: "FIRST ANSWER" });
    seedTurn(Q2, {
      ask: "best time to post?",
      replaces: Q1,
      blocks: [{ type: "markdown", props: { text: "SECOND PART" } }, turnStatusBlock("cut-off", CUT_V2, [])],
    });
    seedChoice(Q1);
    script([textRound("and the rest.")]);
    const res = await post({ ask: "best time to post?", turnId: T1, resumeOf: CUT_V2 });
    expect(res.status).toBe(200);
    await readAll(res);

    // A choice naming the cut-off version, stored before the resumed marker.
    const choiceId = deriveRowId(T1, "choice");
    expect(blocksOf(rowById(choiceId))).toEqual([{ type: "turn-choice", props: { chosen: Q2 } }]);
    const order = stored().map((r) => r.id);
    expect(order.indexOf(choiceId)).toBeGreaterThanOrEqual(0);
    expect(order.indexOf(choiceId)).toBeLessThan(order.indexOf(deriveRowId(CUT_V2, "resumed")));

    // The model continued version 2, not version 1.
    expect(context()).toContain("SECOND PART");
    expect(context()).not.toContain("FIRST ANSWER");

    // Read back, the cut-off version is current and holds the continuation.
    const { last, rows } = resolveVersions(stored());
    expect(last?.current).toBe(1);
    const v2 = last!.members[1]!.rows.map((r) => r.id);
    expect(v2).toContain(deriveRowId(CUT_V2, "resumed"));
    expect(v2).toContain(deriveRowId(T1, "text"));
    expect(last!.members[0]!.rows.map((r) => r.id)).toEqual([Q1, `${Q1}-a`]);
    expect(rows.map((r) => r.id)).toContain(deriveRowId(T1, "text"));
  });

  it("a resume of the version already current writes no choice", async () => {
    const CUT_V2 = "80000000-0000-4000-8000-000000000000";
    seedTurn(Q1, { ask: "best time to post?", answer: "FIRST ANSWER" });
    seedTurn(Q2, {
      ask: "best time to post?",
      replaces: Q1,
      blocks: [{ type: "markdown", props: { text: "SECOND PART" } }, turnStatusBlock("cut-off", CUT_V2, [])],
    });
    script([textRound("and the rest.")]);
    await readAll(await post({ ask: "best time to post?", turnId: T1, resumeOf: CUT_V2 }));
    expect(rowById(deriveRowId(T1, "choice"))).toBeUndefined();
    expect(rowById(deriveRowId(CUT_V2, "resumed"))).toBeDefined();
  });
});

describe("a chip's riders ride on its question row (final review 2026-12-08)", () => {
  const PUNCH = "Rewrite these hooks tighter and more specific.";
  const PACK = ["The cafeteria locks at 2am.", "My shift ends at 7."];
  const lastUserProps = () => blocksOf(db().userRows("thread-1").at(-1))[0]!.props;

  it("a chip send stores its skill and riders on its question; a typed send stores none", async () => {
    script([callRound("generate_hooks", { topic: "night shift" }), textRound("Tighter."), textRound("Hi.")]);
    await readAll(await post({ ask: PUNCH, turnId: T1, skill: "hooks", cards: PACK }));
    expect(lastUserProps()).toEqual({ text: PUNCH, chip: { skill: "hooks", cards: PACK } });

    await readAll(await post({ ask: "and on weekends?", turnId: "60000000-0000-4000-8000-000000000000" }));
    expect(lastUserProps()).toEqual({ text: "and on weekends?" });
  });

  it("a chip with an anchor stores the anchor", async () => {
    script([textRound("Here.")]);
    await readAll(await post({ ask: "Write hooks", turnId: T1, skill: "hooks", anchor: "The 2am cafeteria" }));
    expect(lastUserProps()).toEqual({ text: "Write hooks", chip: { skill: "hooks", anchor: "The 2am cafeteria" } });
  });

  it("a Try again with nothing in the body takes the chip back: the skill pinned, the pack handed to the run", async () => {
    seedTurn(Q1, { ask: PUNCH, chip: { skill: "hooks", cards: PACK }, blocks: [{ type: "run-header", props: { skill: "hooks" } }, HOOK_CARD], answer: "Tighter." });
    script([callRound("generate_hooks", { topic: "night shift", cards: ["something it half-remembered"] }), textRound("Tighter again.")]);
    await readAll(await post({ ask: PUNCH, turnId: T1, replaces: Q1 }));
    expect(JSON.stringify(requestAt(0).tool_choice)).toContain("generate_hooks");
    expect(hookRuns).toHaveLength(1);
    expect((hookRuns[0] as { cards?: string[] }).cards).toEqual(PACK);
    expect(ledger).toEqual([{ action: "hooks" }]);
    // The new version's question carries the chip too, so it can be tried again in turn.
    expect(blocksOf(rowById(deriveRowId(T1, "user")))[0]!.props).toEqual({ text: PUNCH, replaces: Q1, chip: { skill: "hooks", cards: PACK } });
  });

  it("a Try again naming the run header's skill (as the client sends it) still takes the pack back", async () => {
    seedTurn(Q1, { ask: PUNCH, chip: { skill: "hooks", cards: PACK }, blocks: [{ type: "run-header", props: { skill: "hooks" } }, HOOK_CARD], answer: "Tighter." });
    script([callRound("generate_hooks", { topic: "night shift" }), textRound("Tighter again.")]);
    await readAll(await post({ ask: PUNCH, turnId: T1, replaces: Q1, skill: "hooks" }));
    expect((hookRuns[0] as { cards?: string[] }).cards).toEqual(PACK);
  });

  it("the body's own riders win over the stored ones", async () => {
    seedTurn(Q1, { ask: PUNCH, chip: { skill: "hooks", cards: PACK }, answer: "Tighter." });
    script([callRound("generate_hooks", { topic: "night shift" }), textRound("Tighter again.")]);
    await readAll(await post({ ask: PUNCH, turnId: T1, replaces: Q1, skill: "hooks", cards: ["Only this one."] }));
    expect((hookRuns[0] as { cards?: string[] }).cards).toEqual(["Only this one."]);
  });

  // #680 follow-up: the riders are the pack and line of the chip's own skill. A Try again that pins another
  // skill (the client names the turn's last run header's) runs it without them, and its question keeps none.
  it("a Try again pinning another skill than the chip's takes none of the chip's riders back", async () => {
    seedTurn(Q1, {
      ask: PUNCH,
      chip: { skill: "hooks", anchor: "The 2am cafeteria", cards: PACK },
      blocks: [{ type: "run-header", props: { skill: "ideas" } }],
      answer: "Ideas instead.",
    });
    script([callRound("generate_ideas", { topic: "night shift" }), textRound("Fresh ideas.")]);
    await readAll(await post({ ask: PUNCH, turnId: T1, replaces: Q1, skill: "ideas" }));
    expect(JSON.stringify(requestAt(0).tool_choice)).toContain("generate_ideas");
    expect(ideaRuns).toHaveLength(1);
    expect((ideaRuns[0] as { cards?: string[] }).cards).toBeUndefined();
    expect(hookRuns).toEqual([]);
    expect(ledger).toEqual([{ action: "ideas" }]);
    expect(blocksOf(rowById(deriveRowId(T1, "user")))[0]!.props).toEqual({ text: PUNCH, replaces: Q1, chip: { skill: "ideas" } });
  });

  it("an Edit (new words) of a chip question takes nothing back: no pin, no run, no chip stored", async () => {
    seedTurn(Q1, { ask: PUNCH, chip: { skill: "hooks", cards: PACK }, blocks: [{ type: "run-header", props: { skill: "hooks" } }, HOOK_CARD], answer: "Tighter." });
    script([textRound("Here is the strongest one.")]);
    await readAll(await post({ ask: "which one is strongest?", turnId: T1, replaces: Q1 }));
    expect(requestAt(0).tool_choice).toBe("auto");
    expect(hookRuns).toEqual([]);
    expect(ledger).toEqual([]);
    expect(blocksOf(rowById(deriveRowId(T1, "user")))[0]!.props).toEqual({ text: "which one is strongest?", replaces: Q1 });
  });
});

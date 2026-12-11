/**
 * rehydrate-thread.test.ts — the pure reload helpers that decide whether a thread renders as one
 * unified chat-agent stream on reload. Locks the invariant that makes the feature regression-safe:
 * ONLY a thread stamped with the server-set origin marker is treated as chat-agent; every existing /
 * selector / flag-off thread is not.
 */

import { describe, it, expect } from "vitest";
import { blockRefId, isChatAgentThread, orderedAssistantBlocks, orderedTurns } from "../rehydrate-thread";

const md = (text: string, origin?: string) => ({ type: "markdown", props: origin ? { text, origin } : { text } });
const idea = (title: string) => ({ type: "idea-card", props: { title } });

describe("isChatAgentThread", () => {
  it("is true when an assistant markdown block carries origin='chat-agent'", () => {
    const messages = [
      { role: "user", blocks: [md("how would this land?")] },
      { role: "assistant", blocks: [idea("The 5am myth")] },
      { role: "assistant", blocks: [md("I've generated 3 ideas.", "chat-agent")] },
    ];
    expect(isChatAgentThread(messages)).toBe(true);
  });

  it("is false for a selector thread — same cards + co-pilot line, but NO marker", () => {
    const messages = [
      { role: "user", blocks: [md("ideas about morning routines")] },
      { role: "assistant", blocks: [idea("The 5am myth")] },
      { role: "assistant", blocks: [md("Here are 3 ideas — want hooks?")] }, // co-pilot line, unmarked
    ];
    expect(isChatAgentThread(messages)).toBe(false);
  });

  it("ignores a USER markdown that happens to carry the marker (only assistant blocks count)", () => {
    const messages = [{ role: "user", blocks: [md("nice", "chat-agent")] }];
    expect(isChatAgentThread(messages)).toBe(false);
  });

  it("is false for an empty thread", () => {
    expect(isChatAgentThread([])).toBe(false);
  });
});

describe("orderedAssistantBlocks", () => {
  it("flattens every non-user block in message order (cards + co-pilot interleaved)", () => {
    const messages = [
      { role: "user", blocks: [md("q")] },
      { role: "assistant", blocks: [idea("A"), idea("B")] },
      { role: "assistant", blocks: [md("closing", "chat-agent")] },
    ];
    const stream = orderedAssistantBlocks(messages);
    expect(stream.map((b) => b.type)).toEqual(["idea-card", "idea-card", "markdown"]);
  });

  it("excludes user turns", () => {
    const messages = [
      { role: "user", blocks: [md("the user ask")] },
      { role: "assistant", blocks: [idea("A")] },
    ];
    expect(orderedAssistantBlocks(messages).every((b) => b.type !== "markdown" || (b.props as { text?: string }).text !== "the user ask")).toBe(true);
    expect(orderedAssistantBlocks(messages)).toHaveLength(1);
  });
});

describe("orderedTurns", () => {
  // The multi-turn reload bug: a 2-turn chat-agent thread must rehydrate as TWO turns, each carrying
  // its own question + only the answer it produced. The old flatten (orderedAssistantBlocks) collapsed
  // this into one stream under the last question — these assertions FAIL against that behaviour.
  it("keeps each question with only the answer it produced", () => {
    const messages = [
      { role: "user", blocks: [md("what makes a good hook?")] },
      { role: "assistant", blocks: [md("A good hook is a specific prediction error.", "chat-agent")] },
      { role: "user", blocks: [md("give me 3 ideas about morning routines")] },
      { role: "assistant", blocks: [idea("The 5am myth"), idea("Coffee last")] },
      { role: "assistant", blocks: [md("Here are 3 ideas — want hooks?", "chat-agent")] },
    ];
    const turns = orderedTurns(messages);

    expect(turns).toHaveLength(2);
    // Turn 1: the hook question owns ONLY the hook explainer.
    expect(turns[0]?.userTurn).toBe("what makes a good hook?");
    expect(turns[0]?.blocks.map((b) => b.type)).toEqual(["markdown"]);
    expect((turns[0]?.blocks[0]?.props as { text?: string }).text).toBe(
      "A good hook is a specific prediction error.",
    );
    // Turn 2: the ideas question owns the cards + closing line (consecutive assistant messages merge).
    expect(turns[1]?.userTurn).toBe("give me 3 ideas about morning routines");
    expect(turns[1]?.blocks.map((b) => b.type)).toEqual(["idea-card", "idea-card", "markdown"]);
    // The hook explainer must NOT leak into the ideas turn (the misattribution the bug produced).
    expect(
      turns[1]?.blocks.some(
        (b) => (b.props as { text?: string }).text === "A good hook is a specific prediction error.",
      ),
    ).toBe(false);
  });

  it("reads the question text from the user message's first markdown block", () => {
    const turns = orderedTurns([
      { role: "user", blocks: [md("only q")] },
      { role: "assistant", blocks: [idea("A")] },
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0]?.userTurn).toBe("only q");
    expect(turns[0]?.blocks).toHaveLength(1);
  });

  it("opens an anonymous turn for a leading assistant block (no question dropped)", () => {
    const turns = orderedTurns([{ role: "assistant", blocks: [idea("greeting")] }]);
    expect(turns).toHaveLength(1);
    expect(turns[0]?.userTurn).toBeNull();
    expect(turns[0]?.blocks).toHaveLength(1);
  });

  it("is empty for an empty thread", () => {
    expect(orderedTurns([])).toEqual([]);
  });
});

describe("blockOrigins — the save-provenance seam", () => {
  it("aligns one origin per block, index-for-index with blocks", () => {
    const turns = orderedTurns([
      { role: "user", blocks: [md("ideas please")] },
      { id: "msg-1", role: "assistant", blocks: [idea("A"), idea("B"), idea("C")] },
    ]);
    expect(turns[0]?.blocks).toHaveLength(3);
    expect(turns[0]?.blockOrigins).toEqual([
      { messageId: "msg-1", index: 0 },
      { messageId: "msg-1", index: 1 },
      { messageId: "msg-1", index: 2 },
    ]);
  });

  it("restarts the index per message when a turn merges several assistant messages", () => {
    // The trap this guards: a turn merges consecutive assistant messages, so the block's position in
    // the MERGED array (0,1,2,3) diverges from its position in its own message body (0,1 then 0,1).
    // Using the merged position would point a save at a row that does not contain that block.
    const turns = orderedTurns([
      { role: "user", blocks: [md("q")] },
      { id: "msg-1", role: "assistant", blocks: [idea("A"), idea("B")] },
      { id: "msg-2", role: "assistant", blocks: [idea("C"), idea("D")] },
    ]);
    expect(turns[0]?.blocks).toHaveLength(4);
    expect(turns[0]?.blockOrigins).toEqual([
      { messageId: "msg-1", index: 0 },
      { messageId: "msg-1", index: 1 },
      { messageId: "msg-2", index: 0 },
      { messageId: "msg-2", index: 1 },
    ]);
  });

  it("records a null messageId rather than guessing when a row carries no id", () => {
    const turns = orderedTurns([
      { role: "user", blocks: [md("q")] },
      { role: "assistant", blocks: [idea("A")] },
    ]);
    expect(turns[0]?.blockOrigins).toEqual([{ messageId: null, index: 0 }]);
  });

  it("populates origins on an anonymous leading turn too", () => {
    const turns = orderedTurns([{ id: "msg-9", role: "assistant", blocks: [idea("greeting")] }]);
    expect(turns[0]?.blockOrigins).toEqual([{ messageId: "msg-9", index: 0 }]);
  });
});

describe("blockRefId", () => {
  it("builds a stable `${messageId}:${index}` ref", () => {
    expect(blockRefId({ messageId: "msg-1", index: 2 })).toBe("msg-1:2");
  });

  it("distinguishes two blocks in the SAME message — the dedup key must not collide", () => {
    expect(blockRefId({ messageId: "m", index: 0 })).not.toBe(blockRefId({ messageId: "m", index: 1 }));
  });

  it("is null for an unpersisted block, never a partial ref", () => {
    expect(blockRefId({ messageId: null, index: 0 })).toBeNull();
    expect(blockRefId(null)).toBeNull();
    expect(blockRefId(undefined)).toBeNull();
  });
});

describe("a turn's steps (spec 2026-12-07 §1.3, §0.5)", () => {
  const md = (text: string) => ({ type: "markdown", props: { text } });
  const steps = [{ id: "tool:1:0", words: "Searched the web", status: "done" }];
  const failedSteps = [
    { id: "find", words: "Looked through proven videos", status: "done" },
    { id: "write", words: "Writing hooks on its shape", status: "failed" },
  ];

  it("come from the turn's first answer that stored them; a turn without any has none", () => {
    const turns = orderedTurns([
      { id: "u1", role: "user", blocks: [md("when should I post?")] },
      { id: "a1", role: "assistant", blocks: [md("Mornings.")], steps },
      { id: "a2", role: "assistant", blocks: [md("Want a plan?")], steps: [{ id: "x", words: "Other", status: "done" }] },
      { id: "u2", role: "user", blocks: [md("thanks")] },
      { id: "a3", role: "assistant", blocks: [md("Any time.")] },
    ]);
    expect(turns[0]!.steps).toEqual(steps);
    expect(turns[1]).not.toHaveProperty("steps");
  });

  it("a run kept as failed on its question, with no answer: the steps it reached, the cross where it stopped", () => {
    const turns = orderedTurns([
      { id: "u1", role: "user", blocks: [md("3 hooks on meal prep")], run: { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: failedSteps, ended: "failed" } },
    ]);
    expect(turns[0]!.blocks).toEqual([]);
    expect(turns[0]!.steps).toEqual(failedSteps);
  });

  it("a run still going (not ended), or one whose answer came after all, never shows the question's own list", () => {
    const going = orderedTurns([{ id: "u1", role: "user", blocks: [md("q")], run: { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: failedSteps } }]);
    expect(going[0]).not.toHaveProperty("steps");
    const answered = orderedTurns([
      { id: "u1", role: "user", blocks: [md("q")], run: { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: failedSteps, ended: "failed" } },
      { id: "a1", role: "assistant", blocks: [md("Here.")], steps },
    ]);
    expect(answered[0]!.steps).toEqual(steps);
  });

  it("an answer that stored no steps still means the run was answered: no question list; a later unanswered failure keeps its own", () => {
    const failed = { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: failedSteps, ended: "failed" };
    const turns = orderedTurns([
      { id: "u1", role: "user", blocks: [md("q")], run: failed },
      { id: "a1", role: "assistant", blocks: [md("Here.")] },
      { id: "u2", role: "user", blocks: [md("again")], run: failed },
    ]);
    expect(turns[0]).not.toHaveProperty("steps");
    expect(turns[1]!.steps).toEqual(failedSteps);
  });

  // Final review (A4): a cut-off chat turn's status row stores the list closed with its cross; "Retry the
  // rest" resumes the turn and its answer stores its own list. The resumed answer's list is the turn's.
  it("a cut-off turn resumed: the resumed answer's steps replace the status row's crossed list", () => {
    const status = (s: string) => ({ type: "turn-status", props: { status: s, turnId: "6f1c1a52-6a52-4d36-9d5b-0b0f3c1c2a11" } });
    const crossed = [{ id: "tool:1:0", words: "Searching the web", status: "failed", evidence: { query: "best time to post" } }];
    const resumed = [
      { id: "tool:1:0", words: "Searched the web", status: "done", evidence: { query: "best time to post" } },
      { id: "tool:1:0:read", words: "Read these pages", status: "done", evidence: { pages: ["later.com"] } },
    ];
    const turns = orderedTurns([
      { id: "u1", role: "user", blocks: [md("when should I post?")] },
      { id: "a1", role: "assistant", blocks: [md("Let me check."), status("cut-off")], steps: crossed },
      { id: "a2", role: "assistant", blocks: [md("Mornings."), status("resumed")], steps: resumed },
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0]!.steps).toEqual(resumed);
  });

  it("a first list with no failed step still wins over a later answer's", () => {
    const later = [{ id: "x", words: "Other", status: "done" }];
    const turns = orderedTurns([
      { id: "u1", role: "user", blocks: [md("q")] },
      { id: "a1", role: "assistant", blocks: [md("a")], steps },
      { id: "a2", role: "assistant", blocks: [md("b")], steps: later },
    ]);
    expect(turns[0]!.steps).toEqual(steps);
  });

  it("a crossed list followed by an answer that stored none keeps the crossed list", () => {
    const crossed = [{ id: "tool:1:0", words: "Searching the web", status: "failed" }];
    const turns = orderedTurns([
      { id: "u1", role: "user", blocks: [md("q")] },
      { id: "a1", role: "assistant", blocks: [md("a")], steps: crossed },
      { id: "a2", role: "assistant", blocks: [md("b")] },
    ]);
    expect(turns[0]!.steps).toEqual(crossed);
  });

  it("malformed stored steps or runs are dropped, never thrown", () => {
    const turns = orderedTurns([
      { id: "u1", role: "user", blocks: [md("q")], run: "nope" },
      { id: "a1", role: "assistant", blocks: [md("a")], steps: "nope" },
    ]);
    expect(turns[0]).not.toHaveProperty("steps");
  });

  it("a question row that answers an ask-back panel keeps its answer on the turn (Part 2); others carry none", () => {
    const answer = { askId: "9f4a7d4c-ce91-4a5c-9d6e-5b6c7d8e9fa0", picks: [{ q: 0, options: [1] }] };
    const turns = orderedTurns([
      { id: "u1", role: "user", blocks: [md("q")] },
      { id: "a1", role: "assistant", blocks: [{ type: "ask-user", props: { askId: answer.askId } }] },
      { id: "u2", role: "user", blocks: [{ type: "markdown", props: { text: "Instagram", answer } }] },
      { id: "a2", role: "assistant", blocks: [md("ok")] },
    ]);
    expect(turns[0]).not.toHaveProperty("answer");
    expect(turns[1]!.answer).toEqual(answer);
    expect(turns[1]!.userTurn).toBe("Instagram");
  });
});

describe("orderedTurns with versions (chat regenerate and edit §6.1)", () => {
  const q = (id: string, text: string, replaces?: string) => ({ id, role: "user", blocks: [{ type: "markdown", props: replaces ? { text, replaces } : { text } }] });
  const a = (id: string, text: string) => ({ id, role: "assistant", blocks: [{ type: "markdown", props: { text } }] });

  it("each turn names its question's row; a turn with versions carries them all and the current index", () => {
    const v1 = [q("q1", "best time to post?"), a("a1", "Evenings.")];
    const v2 = [q("q2", "best time to post?", "q1"), a("a2", "Mornings.")];
    const turns = orderedTurns([q("q0", "x?"), a("a0", "X."), { ...v2[0]!, versions: { current: 1, members: [v1, v2] } }, v2[1]!]);
    expect(turns.map((t) => t.userMessageId)).toEqual(["q0", "q2"]);
    expect(turns[0]!.versions).toBeUndefined();
    expect(turns[1]!.versionIndex).toBe(1);
    expect(turns[1]!.versions!.map((v) => [v.userMessageId, v.userTurn, (v.blocks[0]!.props as { text: string }).text])).toEqual([
      ["q1", "best time to post?", "Evenings."],
      ["q2", "best time to post?", "Mornings."],
    ]);
    expect(turns[1]!.versions![0]!.blockOrigins).toEqual([{ messageId: "a1", index: 0 }]);
  });
});

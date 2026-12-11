import { describe, expect, it } from "vitest";

import { answerLines, answeredAsks, askRowsOf, latestOpenAskId, visibleText } from "@/lib/thread-next/ask-answers";
import type { AskUserBlock } from "@/lib/tools/blocks";

// Invented fixtures: no real creator's words.
const ASK_A = "11111111-1111-4111-8111-111111111111";
const ASK_B = "22222222-2222-4222-8222-222222222222";

const panel = (askId: string, questions: AskUserBlock["props"]["questions"] = ONE): AskUserBlock => ({
  type: "ask-user",
  props: { askId, origin: "model", questions },
});
const ONE: AskUserBlock["props"]["questions"] = [
  {
    question: "Which platform are these for?",
    header: "Platform",
    options: [
      { label: "TikTok", description: "Short and fast." },
      { label: "Instagram", description: "Reels." },
    ],
    multi: false,
  },
];
const THREE: AskUserBlock["props"]["questions"] = [
  ONE[0]!,
  {
    question: "How long should they run?",
    header: "Length",
    options: [
      { label: "Short", description: "Under 20 seconds." },
      { label: "Medium", description: "20 to 45 seconds." },
      { label: "Long", description: "Over 45 seconds." },
    ],
    multi: true,
  },
  {
    question: "What tone fits you?",
    header: "Tone",
    options: [
      { label: "Calm", description: "Slow and clear." },
      { label: "Loud", description: "Big energy." },
    ],
    multi: false,
  },
];

const user = (text: string, answer?: { askId: string; picks: { q: number; options: number[]; other?: string }[] }) => ({
  role: "user",
  blocks: [{ type: "markdown", props: answer ? { text, answer } : { text } }],
});
const assistant = (...blocks: { type: string; props: unknown }[]) => ({ role: "assistant", blocks });
const md = (text: string) => ({ type: "markdown", props: { text } });

describe("answeredAsks", () => {
  it("maps an answer row to its askId with the row's text and picks", () => {
    const rows = [
      user("Hooks for my gym videos"),
      assistant(md("Quick question first."), panel(ASK_A)),
      user("Instagram", { askId: ASK_A, picks: [{ q: 0, options: [1] }] }),
      assistant(md("Here they are.")),
    ];
    const answered = answeredAsks(rows);
    expect([...answered.keys()]).toEqual([ASK_A]);
    expect(answered.get(ASK_A)).toEqual({ text: "Instagram", picks: [{ q: 0, options: [1] }] });
  });

  it("ignores user rows without an answer and assistant rows", () => {
    expect(answeredAsks([user("hello"), assistant(panel(ASK_A)), user("something else")]).size).toBe(0);
  });
});

describe("latestOpenAskId", () => {
  it("is the newest ask with no user row after it", () => {
    const rows = [user("a"), assistant(panel(ASK_A)), user("Instagram", { askId: ASK_A, picks: [{ q: 0, options: [1] }] }), assistant(panel(ASK_B))];
    expect(latestOpenAskId(rows)).toBe(ASK_B);
  });

  it("is null once the newest ask is answered", () => {
    const rows = [user("a"), assistant(md("One question."), panel(ASK_A)), user("TikTok", { askId: ASK_A, picks: [{ q: 0, options: [0] }] })];
    expect(latestOpenAskId(rows)).toBeNull();
  });

  it("is null when a user row came after it without an answer", () => {
    const rows = [user("a"), assistant(panel(ASK_A)), user("never mind, write me a script")];
    expect(latestOpenAskId(rows)).toBeNull();
  });

  it("an assistant row after the panel with no user row leaves it open (a resumed turn joins its own turn)", () => {
    const rows = [user("a"), assistant(panel(ASK_A)), assistant(md("the rest of the answer"))];
    expect(latestOpenAskId(rows)).toBe(ASK_A);
  });

  it("an older ask under a newer one is never open", () => {
    const rows = [user("a"), assistant(panel(ASK_A)), user("b"), assistant(panel(ASK_B)), user("c")];
    expect(latestOpenAskId(rows)).toBeNull();
  });

  it("is null in a thread with no ask", () => {
    expect(latestOpenAskId([user("a"), assistant(md("b"))])).toBeNull();
  });
});

describe("askRowsOf", () => {
  it("reads turns as the rows the helpers take: the question (with its answer), then the blocks", () => {
    const rows = askRowsOf(
      [
        { userTurn: "a", blocks: [panel(ASK_A)] },
        { userTurn: "Instagram", answer: { askId: ASK_A, picks: [{ q: 0, options: [1] }] }, blocks: [md("ok")] },
      ],
      null,
    );
    expect(answeredAsks(rows).get(ASK_A)?.text).toBe("Instagram");
    expect(latestOpenAskId(rows)).toBeNull();
  });

  it("takes the live turn as the last turn: its panel is open while nothing follows it", () => {
    const rows = askRowsOf([{ userTurn: "a", blocks: [md("hi")] }], { userTurn: "hooks please", blocks: [md("One thing first."), panel(ASK_B)] });
    expect(latestOpenAskId(rows)).toBe(ASK_B);
  });

  it("a live question after a panel closes it", () => {
    const rows = askRowsOf([{ userTurn: "a", blocks: [panel(ASK_A)] }], { userTurn: "something else", blocks: [] });
    expect(latestOpenAskId(rows)).toBeNull();
  });

  it("a turn after the history (the video run) closes it too", () => {
    expect(latestOpenAskId(askRowsOf([{ userTurn: "a", blocks: [panel(ASK_A)] }], null, true))).toBeNull();
  });
});

describe("visibleText and answerLines", () => {
  it("one question: the picked label, or the typed text as typed", () => {
    expect(visibleText(panel(ASK_A), [{ q: 0, options: [1] }])).toBe("Instagram");
    expect(visibleText(panel(ASK_A), [{ q: 0, options: [], other: "YouTube" }])).toBe("YouTube");
  });

  it("several questions: one line per question, `Header: label, label`", () => {
    const block = panel(ASK_A, THREE);
    const picks = [
      { q: 0, options: [0] },
      { q: 1, options: [0, 2], other: "about a minute" },
      { q: 2, options: [1] },
    ];
    expect(visibleText(block, picks)).toBe("Platform: TikTok\nLength: Short, Long, about a minute\nTone: Loud");
  });

  it("the answered record: `<header>: <answer>` per question", () => {
    expect(answerLines(panel(ASK_A), { text: "Instagram", picks: [{ q: 0, options: [1] }] })).toEqual(["Platform: Instagram"]);
  });

  it("falls back to the row's text when a pick does not fit the panel", () => {
    expect(answerLines(panel(ASK_A), { text: "Instagram", picks: [{ q: 2, options: [3] }] })).toEqual(["Platform: Instagram"]);
  });
});

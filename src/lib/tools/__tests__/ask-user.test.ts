/**
 * ask_user (Part 2, spec §4): the model's question panel and the router's own panel, both stored as one `ask-user`
 * block; the creator's answer, parsed off the request and resolved against the STORED block. Pure code, no I/O.
 */
import { describe, expect, it } from "vitest";
import {
  askUserBlock,
  findOpenAsk,
  parseAskAnswer,
  parseAskUserArgs,
  resolveAskAnswer,
  routerPanelBlock,
  type AskQuestion,
} from "@/lib/tools/ask-user";
import { validateBlock } from "@/lib/tools/block-registry";
import { MAX_CARDS } from "@/lib/tools/blocks";
import type { RouterPanel } from "@/lib/tools/router/decide";

const ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const panel = {
  question: "Make hooks about “meal prep”, or just answer?", header: "Next step",
  options: [
    { label: "Make hooks", description: "Runs on “meal prep”.", intent: { kind: "run" as const, skill: "hooks" as const, topic: "meal prep" } },
    { label: "Just answer", description: "Answer in the chat. Nothing runs.", intent: { kind: "chat" as const, ask: "hooks about meal prep?" } },
  ],
  other: { kind: "route" as const },
};
const modelArgs = JSON.stringify({ questions: [{ question: "Which platform is this for?", header: "Platform", multi: false,
  options: [{ label: "TikTok", description: "Vertical, sound on." }, { label: "Instagram", description: "Reels." }] }] });

const q = (over: Record<string, unknown> = {}) => ({
  question: "Which platform is this for?",
  header: "Platform",
  multi: false,
  options: [{ label: "TikTok", description: "Vertical." }, { label: "Instagram", description: "Reels." }],
  ...over,
});
const args = (questions: unknown[]) => JSON.stringify({ questions });
const questionsOf = (raw: string): AskQuestion[] => {
  const r = parseAskUserArgs(raw);
  if (!r.ok) throw new Error(r.error);
  return r.questions;
};

describe("parseAskUserArgs", () => {
  it("takes one question as the model wrote it", () => {
    expect(parseAskUserArgs(modelArgs)).toEqual({
      ok: true,
      questions: [{ question: "Which platform is this for?", header: "Platform", multi: false,
        options: [{ label: "TikTok", description: "Vertical, sound on." }, { label: "Instagram", description: "Reels." }] }],
    });
  });

  it("takes three questions, keeps `multi` only when it is true", () => {
    const r = parseAskUserArgs(args([q(), q({ question: "How long should it run?", header: "Length", multi: true }), q({ question: "Who is it for?", header: "Audience", multi: "yes" })]));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.questions.map((x) => x.multi)).toEqual([false, true, false]);
  });

  it.each([
    ["no question", args([])],
    ["four questions", args([q(), q(), q(), q()])],
    ["a 13-character header", args([q({ header: "Thirteen char" })])],
    ["a question without a question mark", args([q({ question: "Pick a platform" })])],
    ["one option", args([q({ options: [{ label: "TikTok", description: "" }] })])],
    ["five options", args([q({ options: ["A", "B", "C", "D", "E"].map((label) => ({ label, description: "" })) })])],
    ["two options with the same label", args([q({ options: [{ label: "TikTok", description: "" }, { label: "tiktok", description: "" }] })])],
    ["an Other option", args([q({ options: [{ label: "TikTok", description: "" }, { label: "Other", description: "" }] })])],
    ["arguments that are not JSON", "{questions: ["],
  ])("refuses %s", (_name, raw) => {
    const r = parseAskUserArgs(raw);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
  });

  it("takes no em or en dash into the panel: question, header, labels and descriptions", () => {
    const r = parseAskUserArgs(args([q({
      question: "How many posts a week, 3–5 or more?",
      header: "Pace — week",
      options: [{ label: "Reels — short", description: "Reels — vertical" }, { label: "Lives", description: "Live – weekly" }],
    })]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [only] = r.questions;
    expect(only!.question).toBe("How many posts a week, 3 to 5 or more?");
    expect(JSON.stringify(r.questions)).not.toMatch(/[—–]/);
    expect(only!.options[0]!.description).toMatch(/^Reels\W+vertical$/i);
  });

  it("checks the limits on the guarded text, so the stored block always fits its schema", () => {
    // "3–5 a week" is 10 characters as written and 13 once the range reads "3 to 5": refused, never a block that
    // fails its own header cap.
    expect(parseAskUserArgs(args([q({ header: "3–5 a week" })]))).toEqual({ ok: false, error: "question 1: header must be 1 to 12 characters" });
  });

  it("says which question is wrong, so the model can fix exactly that", () => {
    const r = parseAskUserArgs(args([q(), q({ header: "Thirteen char" })]));
    expect(r).toEqual({ ok: false, error: "question 2: header must be 1 to 12 characters" });
  });
});

describe("askUserBlock and routerPanelBlock", () => {
  it("a model panel is a registered block with its tool call id", () => {
    const block = askUserBlock(ID, questionsOf(modelArgs), "call_7");
    expect(block).toMatchObject({ type: "ask-user", props: { askId: ID, origin: "model", toolCallId: "call_7" } });
    expect(validateBlock(block).ok).toBe(true);
  });

  it("a router panel is a registered block whose intents keep the option order", () => {
    const block = routerPanelBlock(ID, panel);
    expect(validateBlock(block).ok).toBe(true);
    expect(block.props).toMatchObject({
      askId: ID,
      origin: "router",
      questions: [{ question: panel.question, header: "Next step", multi: false,
        options: [{ label: "Make hooks", description: "Runs on “meal prep”." }, { label: "Just answer", description: "Answer in the chat. Nothing runs." }] }],
      intents: [panel.options[0]!.intent, panel.options[1]!.intent],
      other: { kind: "route" },
    });
    // The option's intent lives in `intents`, never inside the question the client draws.
    expect(JSON.stringify(block.props.questions)).not.toContain("intent");
  });

  it("a router panel carries a rewrite intent's cards, and a pick panel's topic `other`", () => {
    const rewrite: RouterPanel = {
      question: "Rewrite these 3 hooks, or just answer?", header: "Next step",
      options: [
        { label: "Rewrite them", description: "Rewrites the 3 on screen.", intent: { kind: "run", skill: "hooks", topic: "a", cards: ["a", "b", "c"] } },
        { label: "Just answer", description: "Answer in the chat. Nothing runs.", intent: { kind: "chat", ask: "rewrite these" } },
      ],
      other: { kind: "topic", skill: "hooks" },
    };
    const block = routerPanelBlock(ID, rewrite);
    expect(validateBlock(block).ok).toBe(true);
    expect(block.props.intents?.[0]).toEqual({ kind: "run", skill: "hooks", topic: "a", cards: ["a", "b", "c"] });
    expect(block.props.other).toEqual({ kind: "topic", skill: "hooks" });
  });

  it("a rewrite of more cards than a pack holds still makes a panel: its intent keeps the first MAX_CARDS", () => {
    // decide.ts reads up to 10 cards on screen; a run takes at most MAX_CARDS (the assembler's pack).
    const lines = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`);
    const block = routerPanelBlock(ID, {
      ...panel,
      options: [{ label: "Rewrite them", description: "", intent: { kind: "run", skill: "hooks", topic: "line 1", cards: lines } }, panel.options[1]!],
    });
    expect(validateBlock(block).ok).toBe(true);
    expect(block.props.intents?.[0]).toMatchObject({ cards: lines.slice(0, MAX_CARDS) });
  });
});

describe("parseAskAnswer", () => {
  it("accepts one pick", () => {
    expect(parseAskAnswer({ askId: ID, picks: [{ q: 0, options: [1] }] })).toEqual({ askId: ID, picks: [{ q: 0, options: [1] }] });
  });

  it("keeps typed text under Other, trimmed and cut to 500", () => {
    const a = parseAskAnswer({ askId: ID, picks: [{ q: 0, options: [], other: `  ${"x".repeat(600)}  ` }] });
    expect(a?.picks[0]).toEqual({ q: 0, options: [], other: "x".repeat(500) });
  });

  it.each([
    ["a non-uuid id", { askId: "not-a-uuid", picks: [{ q: 0, options: [0] }] }],
    ["question 3", { askId: ID, picks: [{ q: 3, options: [0] }] }],
    ["option 4", { askId: ID, picks: [{ q: 0, options: [4] }] }],
    ["no picks", { askId: ID, picks: [] }],
    ["a pick with no option and no text", { askId: ID, picks: [{ q: 0, options: [], other: "   " }] }],
    ["two picks for one question", { askId: ID, picks: [{ q: 0, options: [0] }, { q: 0, options: [1] }] }],
    ["nothing", null],
  ])("refuses %s", (_name, raw) => {
    expect(parseAskAnswer(raw)).toBeNull();
  });
});

describe("findOpenAsk", () => {
  const modelBlock = askUserBlock(ID, questionsOf(modelArgs), "c1");
  const answerRow = (askId: string) => ({ role: "user", blocks: [{ type: "markdown", props: { text: "TikTok", answer: { askId, picks: [{ q: 0, options: [0] }] } } }] });

  it("finds the newest panel by its id", () => {
    const msgs = [{ role: "user", blocks: [{ type: "markdown", props: { text: "plan my week" } }] }, { role: "assistant", blocks: [modelBlock] }];
    expect(findOpenAsk(msgs, ID)).toEqual(modelBlock);
  });

  it("is null for another id", () => {
    expect(findOpenAsk([{ role: "assistant", blocks: [modelBlock] }], OTHER_ID)).toBeNull();
  });

  it("is null once a later user row answers it", () => {
    expect(findOpenAsk([{ role: "assistant", blocks: [modelBlock] }, answerRow(ID)], ID)).toBeNull();
  });

  it("is null when a newer panel exists", () => {
    const newer = routerPanelBlock(OTHER_ID, panel);
    const typed = { role: "user", blocks: [{ type: "markdown", props: { text: "actually, hooks about gyms" } }] };
    expect(findOpenAsk([{ role: "assistant", blocks: [modelBlock] }, typed, { role: "assistant", blocks: [newer] }], ID)).toBeNull();
  });
});

describe("resolveAskAnswer", () => {
  const modelBlock = askUserBlock(ID, questionsOf(args([q(), q({ question: "Which formats fit?", header: "Formats", multi: true,
    options: [{ label: "Talking head", description: "" }, { label: "Voiceover", description: "" }, { label: "Skit", description: "" }] })])), "c1");
  const routerBlock = routerPanelBlock(ID, panel);

  it("a model panel's answer maps to the option labels, per question", () => {
    expect(resolveAskAnswer(modelBlock, { askId: ID, picks: [{ q: 0, options: [0] }, { q: 1, options: [0, 2], other: "duets" }] })).toEqual({
      kind: "model",
      summary: [
        { question: "Which platform is this for?", picked: ["TikTok"] },
        { question: "Which formats fit?", picked: ["Talking head", "Skit"], other: "duets" },
      ],
    });
  });

  it("a router panel's option returns the STORED intent, for option 0 and option 1", () => {
    expect(resolveAskAnswer(routerBlock, { askId: ID, picks: [{ q: 0, options: [0] }] })).toEqual({ kind: "intent", intent: panel.options[0]!.intent });
    expect(resolveAskAnswer(routerBlock, { askId: ID, picks: [{ q: 0, options: [1] }] })).toEqual({ kind: "intent", intent: panel.options[1]!.intent });
  });

  it("text under Other is a topic for a pick panel's skill", () => {
    const pick = routerPanelBlock(ID, { ...panel, other: { kind: "topic", skill: "hooks" } });
    expect(resolveAskAnswer(pick, { askId: ID, picks: [{ q: 0, options: [], other: "gym mistakes" }] })).toEqual({ kind: "topic", skill: "hooks", topic: "gym mistakes" });
  });

  it("text under Other goes back through the router for a confirm panel", () => {
    expect(resolveAskAnswer(routerBlock, { askId: ID, picks: [{ q: 0, options: [], other: "something else" }] })).toEqual({ kind: "route" });
  });

  it("two options on a single-choice question resolve to nothing", () => {
    expect(resolveAskAnswer(routerBlock, { askId: ID, picks: [{ q: 0, options: [0, 1] }] })).toBeNull();
    expect(resolveAskAnswer(modelBlock, { askId: ID, picks: [{ q: 0, options: [0, 1] }] })).toBeNull();
  });

  it("two picks for the same question resolve to nothing", () => {
    expect(resolveAskAnswer(routerBlock, { askId: ID, picks: [{ q: 0, options: [0] }, { q: 0, options: [1] }] })).toBeNull();
    expect(resolveAskAnswer(modelBlock, { askId: ID, picks: [{ q: 1, options: [0] }, { q: 1, options: [2] }] })).toBeNull();
  });

  it("an option the panel does not have resolves to nothing", () => {
    expect(resolveAskAnswer(routerBlock, { askId: ID, picks: [{ q: 0, options: [2] }] })).toBeNull();
    expect(resolveAskAnswer(modelBlock, { askId: ID, picks: [{ q: 2, options: [0] }] })).toBeNull();
  });
});

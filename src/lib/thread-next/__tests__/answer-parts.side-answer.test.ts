import { describe, expect, it } from "vitest";
import { partsOf } from "@/lib/thread-next/answer-parts";
import { MarkdownBlockSchema } from "@/lib/tools/blocks";
import { composed, hook, idea, md, runHeader, script } from "@/components/thread-next/__tests__/fixtures/answers";

/**
 * The side question's answer (Part 2 follow-up, Task 13): a routed run whose message also asked a question
 * ("ideas for my bakery, and how often should I post?") answers it in its closing round, and that text is marked
 * `sideAnswer`. It is drawn under the cards as a closing text part; the rest of a run turn's prose stays hidden.
 */
const answer = (text: string, origin?: string) => ({
  type: "markdown",
  props: { text, ...(origin ? { origin } : {}), sideAnswer: true },
});
const ANSWER = "Post four or five times a week. Keep the days steady so your audience knows when to look.";

describe("partsOf, the side question's answer", () => {
  it("live order (cards, then the streamed answer): the answer is a closing text part after the hooks", () => {
    const parts = partsOf([hook("A"), hook("B"), answer(ANSWER)]);
    expect(parts.map((p) => p.kind)).toEqual(["hooks", "text"]);
    expect(parts[1]).toEqual({ kind: "text", index: 2, text: ANSWER, closing: true });
  });

  it("stored order (run header, cards, the text row): the answer follows the ideas", () => {
    const parts = partsOf([runHeader("ideas"), idea("T1"), idea("T2"), answer(ANSWER, "chat-agent")]);
    expect(parts.map((p) => p.kind)).toEqual(["ideas", "text"]);
    expect(parts[1]).toEqual({ kind: "text", index: 3, text: ANSWER, closing: true });
  });

  it("a script turn draws it under the script", () => {
    expect(partsOf([runHeader("script"), script(), answer(ANSWER, "chat-agent")])).toEqual([
      expect.objectContaining({ kind: "script" }),
      { kind: "text", index: 2, text: ANSWER, closing: true },
    ]);
  });

  it("unmarked narration in the same turn stays hidden", () => {
    const parts = partsOf([md("On it, pulling a few angles."), hook("A"), md("The first one lands best."), answer(ANSWER)]);
    expect(parts).toEqual([expect.objectContaining({ kind: "hooks" }), { kind: "text", index: 3, text: ANSWER, closing: true }]);
  });

  it("with no card in the turn (the run made none) it is a plain answer, as any unmarked text is", () => {
    expect(partsOf([answer(ANSWER, "chat-agent")])).toEqual([{ kind: "text", index: 0, text: ANSWER }]);
  });
});

describe("partsOf without the marker (every existing block)", () => {
  it("a run turn's closing line stays hidden", () => {
    expect(partsOf([runHeader("hooks"), hook("A"), md("Hook A wins.", "chat-agent")]).map((p) => p.kind)).toEqual(["hooks"]);
  });

  it("a composed-card-only turn keeps today's closing line", () => {
    expect(partsOf([composed(), md("The side-by-side is up.", "chat-agent")])).toEqual([
      expect.objectContaining({ kind: "composed" }),
      { kind: "text", index: 1, text: "The side-by-side is up.", closing: true },
    ]);
  });

  it("a plain chat answer is a plain text part", () => {
    expect(partsOf([md("Post three times a week.")])).toEqual([{ kind: "text", index: 0, text: "Post three times a week." }]);
  });
});

describe("MarkdownBlockSchema, the sideAnswer marker", () => {
  it("an old block re-parses byte-identical: no marker key appears", () => {
    const old = { type: "markdown", props: { text: "Hook A wins.", origin: "chat-agent" } };
    expect(JSON.stringify(MarkdownBlockSchema.parse(old))).toBe(JSON.stringify(old));
  });

  it("a marked block keeps its marker through a re-parse", () => {
    expect(MarkdownBlockSchema.parse(answer(ANSWER, "chat-agent")).props).toEqual({ text: ANSWER, origin: "chat-agent", sideAnswer: true });
  });
});

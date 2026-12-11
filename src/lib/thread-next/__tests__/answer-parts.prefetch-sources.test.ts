/**
 * answer-parts.prefetch-sources.test.ts — the Sources of a library-prefetched answer (CHAT_LIBRARY_PREFETCH, Task 15,
 * amendment A): marked `under`, they are drawn under the answer's words, whatever order the blocks come in (live the
 * turn's blocks come before its text; stored, the Sources row is written after it), so the words a creator is reading
 * never move. An unmarked Sources block keeps its place, as before.
 */
import { describe, expect, it } from "vitest";
import { partsOf } from "@/lib/thread-next/answer-parts";
import { corpus, md } from "@/components/thread-next/__tests__/fixtures/answers";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const under = () => {
  const c = corpus();
  return { ...c, props: { ...c.props, under: true as const } };
};
const web = (url: string) => ({ type: "web-sources", props: { sources: [{ url }] } });
const status = { type: "turn-status", props: { status: "stopped", turnId: TURN } };
const kinds = (blocks: unknown[]) => partsOf(blocks).map((p) => p.kind);

describe("partsOf — Sources drawn under the answer (`under`)", () => {
  it("under the words, live (blocks first) and stored (after the text)", () => {
    expect(kinds([under(), md("Two proven examples back this up.")])).toEqual(["text", "fallback"]);
    expect(kinds([md("Two proven examples back this up."), under()])).toEqual(["text", "fallback"]);
  });

  it("keeps its own index and block", () => {
    const s = under();
    const parts = partsOf([s, md("Words.")]);
    expect(parts[1]).toEqual({ kind: "fallback", index: 0, block: s });
  });

  it("before the web's pages and above how the turn ended", () => {
    expect(kinds([under(), web("https://a.test"), md("Words."), status])).toEqual(["text", "fallback", "web-sources", "status"]);
  });

  it("an unmarked Sources block keeps its place", () => {
    expect(kinds([corpus(), md("Words.")])).toEqual(["fallback", "text"]);
  });
});

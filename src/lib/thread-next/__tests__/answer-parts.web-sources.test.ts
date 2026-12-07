import { describe, expect, it } from "vitest";
import { isComposedOnly, partsOf } from "@/lib/thread-next/answer-parts";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const md = (text: string) => ({ type: "markdown", props: { text } });
const web = (...urls: string[]) => ({ type: "web-sources", props: { sources: urls.map((url) => ({ url })) } });
const status = { type: "turn-status", props: { status: "stopped", turnId: TURN } };
const kinds = (blocks: unknown[]) => partsOf(blocks).map((p) => p.kind);

describe("partsOf — web sources", () => {
  it("sits under the answer's words, whatever order the rows were saved in", () => {
    expect(kinds([web("https://a.com"), md("Sixty minutes.")])).toEqual(["text", "web-sources"]);
    expect(kinds([md("Sixty minutes."), web("https://a.com")])).toEqual(["text", "web-sources"]);
  });
  it("goes above how the turn ended", () => {
    expect(kinds([web("https://a.com"), md("Sixty"), status])).toEqual(["text", "web-sources", "status"]);
    expect(kinds([web("https://a.com"), status])).toEqual(["web-sources", "status"]);
  });
  it("two lookups make one row: in order, each page once, at most five", () => {
    const parts = partsOf([web("https://a.com/1", "https://b.com/1"), web("https://www.a.com/1/", "https://c.com", "https://d.com", "https://e.com", "https://f.com"), md("x")]);
    const row = parts.find((p) => p.kind === "web-sources");
    expect(row && row.kind === "web-sources" ? row.sources.map((s) => s.url) : []).toEqual([
      "https://a.com/1",
      "https://b.com/1",
      "https://c.com",
      "https://d.com",
      "https://e.com",
    ]);
  });
  it("a sources row is not a result card: the words beside it stay", () => {
    expect(isComposedOnly([web("https://a.com"), md("x")])).toBe(false);
    expect(kinds([web("https://a.com"), md("x")])).toContain("text");
  });
});

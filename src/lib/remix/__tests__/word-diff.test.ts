import { describe, expect, it } from "vitest";
import { changedWords } from "../word-diff";

const marked = (t: string, y: string) => changedWords(t, y).tokens.filter((x) => x.changed).map((x) => x.text);

describe("changedWords", () => {
  it("marks only the words that differ, in order (longest common subsequence)", () => {
    expect(marked("Brand new AirPods! Let's go!", "Brand new gold whisk! Let's go!")).toEqual(["gold", "whisk!"]);
    // theirs: damn you needed those respect bro / yours: damn you needed that respect → only "that?" differs
    expect(marked("Damn. You needed those? Respect bro.", "Damn. You needed that? Respect.")).toEqual(["that?"]);
  });
  it("reports identical lines as the same words", () => {
    expect(changedWords("If you catch it, you keep it.", "If you catch it, you keep it.").same).toBe(true);
  });
  it("marks a changed vowel sign (Gurmukhi ਕਰਦਾ → ਕਰਦੀ)", () => {
    expect(marked("ਉਹ ਕੰਮ ਕਰਦਾ ਹੈ", "ਉਹ ਕੰਮ ਕਰਦੀ ਹੈ")).toEqual(["ਕਰਦੀ"]);
    expect(changedWords("ਉਹ ਕੰਮ ਕਰਦਾ ਹੈ", "ਉਹ ਕੰਮ ਕਰਦੀ ਹੈ").same).toBe(false);
  });
  it("reads a straight and a curly apostrophe as the same word", () => {
    expect(marked("Let's go!", "Let’s go!")).toEqual([]);
    expect(changedWords("Let's go!", "Let’s go!").same).toBe(true);
  });
  it("keeps contractions apart from the words they look like", () => {
    expect(marked("well done", "we'll done")).toEqual(["we'll"]);
    expect(marked("its fine", "it's fine")).toEqual(["it's"]);
    expect(changedWords("its fine", "it’s fine").same).toBe(false);
  });
  it("treats a missing side as all changed, never as the same", () => {
    expect(changedWords(null, "On screen only").same).toBe(false);
    expect(changedWords("Their line", null).tokens).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { cleanSpeech, dedupeBeatSpeech, stripBoundaryOverlap } from "../beat-text";

const TOM = [
  "If you catch it, you keep it.",
  "If you catch it, you keep it. [inaudible]",
  null,
  "[inaudible] Let's see what he got. Damn. You needed those? Respect bro.",
  "You needed those? Respect bro. Catch it, you keep it. Oh! Open it up, open it up.",
  "Oh! Open it up, open it up. Brand new AirPods! Let's go!",
];

describe("beat speech cleanup", () => {
  it("drops bracketed noise and empty results", () => {
    expect(cleanSpeech("[inaudible] Let's see")).toBe("Let's see");
    expect(cleanSpeech("[inaudible]")).toBeNull();
    expect(cleanSpeech(null)).toBeNull();
  });
  it("strips the previous beat's tail from the start of the next beat", () => {
    expect(stripBoundaryOverlap(TOM[3] ?? null, TOM[4] ?? null)).toBe("Catch it, you keep it. Oh! Open it up, open it up.");
    expect(stripBoundaryOverlap(TOM[4] ?? null, TOM[5] ?? null)).toBe("Brand new AirPods! Let's go!");
  });
  it("keeps repeats that are not a boundary overlap", () => {
    // beat 4 repeats the hook's rule, but beat 3 does not end with it: the format's own repeat stays
    expect(stripBoundaryOverlap("Respect bro.", "Catch it, you keep it.")).toBe("Catch it, you keep it.");
  });
  it("ignores overlaps shorter than three words", () => {
    expect(stripBoundaryOverlap("Open it up.", "It up again now.")).toBe("It up again now.");
  });
  it("keeps vowel signs when comparing words (Gurmukhi ਕਰਦਾ is not ਕਰਦੀ)", () => {
    expect(stripBoundaryOverlap("ਮੈਂ ਕਿਹਾ ਉਹ ਕਰਦਾ ਹੈ", "ਉਹ ਕਰਦੀ ਹੈ ਅਤੇ ਜਾਂਦੀ ਹੈ")).toBe("ਉਹ ਕਰਦੀ ਹੈ ਅਤੇ ਜਾਂਦੀ ਹੈ");
  });
  it("cleans a whole beat list against each previous ORIGINAL line", () => {
    expect(dedupeBeatSpeech(TOM)).toEqual([
      "If you catch it, you keep it.",
      null,
      null,
      "Let's see what he got. Damn. You needed those? Respect bro.",
      "Catch it, you keep it. Oh! Open it up, open it up.",
      "Brand new AirPods! Let's go!",
    ]);
  });
});

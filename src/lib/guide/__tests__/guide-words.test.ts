import { describe, expect, it } from "vitest";

import { coachBody, elapsedWords, stepLabel } from "../guide-words";

const base = { handle: "nia", source: "account" as const, notice: null, query: "" };

describe("guide words", () => {
  it("the card's label", () => {
    expect(stepLabel("Getting started", 2, 4)).toBe("Getting started · 2 of 4");
  });

  it("screen 1 says what is read: the account or the words", () => {
    expect(coachBody(1, base)).toBe("Attila is watching your videos to build 1,000 viewers who act like yours. About 2 minutes.");
    expect(coachBody(1, { ...base, source: "words" })).toBe("Attila is building 1,000 viewers from your words. About 2 minutes.");
  });

  it("screen 2 names the account, or the words, or says it is general; a fallback's notice replaces the lead", () => {
    expect(coachBody(2, base)).toBe("These are your 1,000 viewers, in 10 groups, built from @nia. Every video you test, they watch first.");
    expect(coachBody(2, { ...base, source: "words", handle: null })).toBe("These are your 1,000 viewers, in 10 groups, built from your words. Every video you test, they watch first.");
    expect(coachBody(2, { ...base, source: "general", handle: null })).toBe("Your viewers start as a general audience for now. Every video you test, they watch first.");
    expect(coachBody(2, { ...base, source: "words", notice: "We couldn't read @nia, so your viewers are built from your words." })).toBe(
      "We couldn't read @nia, so your viewers are built from your words. Every video you test, they watch first.",
    );
  });

  it("screen 3 quotes the search when there is one", () => {
    expect(coachBody(3, { ...base, query: "meal" })).toBe("Videos that beat their creator's average, for “meal”. Open the first one.");
    expect(coachBody(3, base)).toBe("Videos that beat their creator's average. Open the first one.");
  });

  it("while the build runs, screens 2 and 4 say the 1,000 are still being built (no time left claimed)", () => {
    expect(coachBody(2, { ...base, building: true })).toBe("Your 1,000 viewers are still being built. They show here once they're ready.");
    expect(coachBody(4, { ...base, building: true })).toBe(
      "Your 1,000 viewers are still being built. Once they're ready, test it on them. Or remix it into your own script now.",
    );
    // Screen 1 is the building screen itself, and screen 3 names no audience: unchanged.
    expect(coachBody(1, { ...base, building: true })).toBe(coachBody(1, base));
    expect(coachBody(3, { ...base, building: true })).toBe(coachBody(3, base));
  });

  it("screen 4", () => {
    expect(coachBody(4, base)).toBe("Would your 1,000 watch it to the end? Test it on them, or remix it into your own script. No filming needed.");
  });

  it("elapsed time as m:ss", () => {
    expect(elapsedWords(0)).toBe("0:00");
    expect(elapsedWords(72_400)).toBe("1:12");
    expect(elapsedWords(-5)).toBe("0:00");
  });
});

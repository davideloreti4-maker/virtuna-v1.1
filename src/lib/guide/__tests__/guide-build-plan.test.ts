import { describe, expect, it } from "vitest";

import { buildRequestOf } from "@/lib/audience-next/build-request";
import { startBuild } from "@/lib/audience-next/build-state";

import { nextMoveAfter, requestKey, shownState, sourceOf, wordsRequestOf } from "../guide-build-plan";

const own = buildRequestOf("own", "nia.cooks")!;
const words = buildRequestOf("describe", "budget meals for students")!;

describe("the fallback build from their words", () => {
  it("their niche words: the described audience", () => {
    expect(wordsRequestOf("budget meals for students")).toEqual(words);
  });
  it("no words, or too short: none", () => {
    expect(wordsRequestOf(null)).toBeNull();
    expect(wordsRequestOf(" ")).toBeNull();
    expect(wordsRequestOf("a")).toBeNull();
  });
});

describe("after a read that did not make an audience", () => {
  it("failed once: one retry of the same read, said nothing", () => {
    expect(nextMoveAfter("failed", own, 1, { niche: "budget meals for students" })).toEqual({ kind: "retry", request: own, line: null });
  });
  it("the account failed twice: their words, said in one line", () => {
    expect(nextMoveAfter("failed", own, 2, { niche: "budget meals for students" })).toEqual({
      kind: "describe",
      request: words,
      line: "We couldn't read @nia.cooks, so your viewers are built from your words.",
    });
  });
  it("the account was too thin: their words at once (thin does not change on a retry)", () => {
    expect(nextMoveAfter("thin", own, 1, { niche: "budget meals for students" }).kind).toBe("describe");
  });
  it("the account failed and there are no words: general, said in one line", () => {
    expect(nextMoveAfter("thin", own, 1, { niche: null })).toEqual({
      kind: "general",
      line: "We couldn't read @nia.cooks. Your viewers start as a general audience for now.",
    });
  });
  it("the words failed twice, or were thin: general", () => {
    expect(nextMoveAfter("failed", words, 1, { niche: "x" }).kind).toBe("retry");
    expect(nextMoveAfter("failed", words, 2, { niche: "x" })).toEqual({
      kind: "general",
      line: "We couldn't build from your words. Your viewers start as a general audience for now.",
    });
    expect(nextMoveAfter("thin", words, 1, { niche: "x" }).kind).toBe("general");
  });
});

describe("helpers", () => {
  it("one key per read", () => {
    expect(requestKey(own)).not.toBe(requestKey(words));
    expect(requestKey(own)).toBe(requestKey(buildRequestOf("own", "@Nia.Cooks")!));
  });
  it("the same @name on TikTok and on Instagram are two reads; the TikTok key is as before", () => {
    const instagram = buildRequestOf("own", "nia.cooks", "instagram")!;
    expect(requestKey(own)).toBe("handle:nia.cooks");
    expect(requestKey(instagram)).toBe("handle:instagram:nia.cooks");
    expect(requestKey(instagram)).not.toBe(requestKey(own));
  });
  it("a failed state is shown as running while the plan moves on", () => {
    const failed = { ...startBuild(own), phase: "failed" as const, sentence: "x" };
    expect(shownState(failed).phase).toBe("running");
    const done = { ...startBuild(own), phase: "done" as const };
    expect(shownState(done)).toBe(done);
  });
  it("whose viewers: the account, the words, or general", () => {
    expect(sourceOf({ outcome: "running", request: own, tiktokHandle: "nia.cooks" })).toBe("account");
    expect(sourceOf({ outcome: "ready", request: words, tiktokHandle: "nia.cooks" })).toBe("words");
    expect(sourceOf({ outcome: "general", request: own, tiktokHandle: "nia.cooks" })).toBe("general");
    expect(sourceOf({ outcome: "idle", request: null, tiktokHandle: "nia.cooks" })).toBe("account");
    expect(sourceOf({ outcome: "idle", request: null, tiktokHandle: null })).toBe("words");
  });
});

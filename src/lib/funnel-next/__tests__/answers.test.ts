import { afterEach, describe, expect, it, vi } from "vitest";
import { FUNNEL_ANSWERS_KEY, answersFor, clearAnswers, forNewHandle, readAnswers, writeAnswers } from "../answers";

function memory(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}
const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const OTHER = "a3e5c7d9-2b4f-4c6e-8a0b-1c3d5e7f9a2b";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";

afterEach(() => vi.restoreAllMocks());

describe("answers", () => {
  it("reads nothing as empty answers", () => {
    expect(readAnswers(memory())).toEqual({});
  });
  it("merges a patch and keeps every answer of the handle-first funnel", () => {
    const s = memory();
    writeAnswers(s, { userId: USER, handle: "nia.tests", platform: "tiktok" });
    writeAnswers(s, { isOwn: false, lens: "sell", unreadable: true, buildStartedAt: 1, audienceId: AUD, paidAt: 2, testStartedAt: 3 });
    writeAnswers(s, { testThreadId: AUD, testFailed: true, latestUntestable: true });
    expect(readAnswers(s)).toEqual({
      userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: false, lens: "sell",
      unreadable: true, buildStartedAt: 1, audienceId: AUD, paidAt: 2, testStartedAt: 3,
      testThreadId: AUD, testFailed: true, latestUntestable: true,
    });
  });
  it("drops what is not an answer, and says so in the log", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = memory({ [FUNNEL_ANSWERS_KEY]: JSON.stringify({ platform: "youtube", handle: "Not A Handle", lens: "authority", isOwn: "yes", paidAt: "soon", niche: "comedy" }) });
    expect(readAnswers(s)).toEqual({});
    expect(warn).toHaveBeenCalledWith("[funnel] kept answers dropped", ["platform", "handle", "lens", "isOwn", "paidAt", "niche"]);
  });
  it("survives broken JSON", () => {
    expect(readAnswers(memory({ [FUNNEL_ANSWERS_KEY]: "{" }))).toEqual({});
  });
  it("a store that refuses to write (Safari private mode) keeps the answers for this page and logs it", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const full = { getItem: () => null, setItem: () => { throw new DOMException("quota", "QuotaExceededError"); } };
    expect(writeAnswers(full, { handle: "nia.tests" })).toEqual({ handle: "nia.tests" });
    expect(warn).toHaveBeenCalledWith("[funnel] answers not kept", expect.any(DOMException));
  });
  it("clears", () => {
    const s = memory();
    writeAnswers(s, { handle: "nia.tests" });
    clearAnswers(s);
    expect(readAnswers(s)).toEqual({});
  });
  it("a patch value that is not an answer is dropped, and says so in the log", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(writeAnswers(memory(), { handle: "@Nia.Tests", platform: "tiktok" })).toEqual({ platform: "tiktok" });
    expect(warn).toHaveBeenCalledWith("[funnel] answers dropped", ["handle"]);
  });
  it("a bad kept value is logged once, not on every read and write", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = memory({ [FUNNEL_ANSWERS_KEY]: JSON.stringify({ handle: "nia.tests", feedSeen: true }) });
    readAnswers(s);
    readAnswers(s);
    expect(writeAnswers(s, { isOwn: true })).toEqual({ handle: "nia.tests", isOwn: true });
    readAnswers(s);
    expect(warn.mock.calls.filter(([m]) => m === "[funnel] kept answers dropped")).toEqual([["[funnel] kept answers dropped", ["feedSeen"]]]);
  });
});

describe("writeAnswers across users", () => {
  it("another user's first write starts clean: B does not inherit A's paidAt", () => {
    const s = memory();
    writeAnswers(s, { userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow", paidAt: 1 });
    expect(writeAnswers(s, { userId: OTHER, handle: "bob" })).toEqual({ userId: OTHER, handle: "bob" });
    expect(readAnswers(s)).toEqual({ userId: OTHER, handle: "bob" });
  });
  it("answers kept before the session existed are this browser's own: the first userId adopts them", () => {
    const s = memory();
    writeAnswers(s, { handle: "nia.tests", platform: "tiktok" });
    expect(writeAnswers(s, { userId: USER })).toEqual({ userId: USER, handle: "nia.tests", platform: "tiktok" });
  });
  it("the same user's writes, with or without the userId, merge", () => {
    const s = memory();
    writeAnswers(s, { userId: USER, handle: "nia.tests" });
    writeAnswers(s, { isOwn: true });
    expect(writeAnswers(s, { userId: USER, lens: "grow" })).toEqual({ userId: USER, handle: "nia.tests", isOwn: true, lens: "grow" });
  });
  it("a patch whose userId is undefined or not an id keeps the owner tag (only a different valid id starts clean)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = memory();
    writeAnswers(s, { userId: USER, handle: "nia.tests" });
    expect(writeAnswers(s, { userId: undefined, isOwn: true })).toEqual({ userId: USER, handle: "nia.tests", isOwn: true });
    expect(writeAnswers(s, { userId: "not-an-id", lens: "grow" })).toEqual({ userId: USER, handle: "nia.tests", isOwn: true, lens: "grow" });
    expect(readAnswers(s).userId).toBe(USER);
    expect(warn).toHaveBeenCalledWith("[funnel] answers dropped", ["userId"]);
  });
});

describe("answersFor", () => {
  it("a different handle starts from the user and the payment only", () => {
    const all = { userId: USER, handle: "nia.tests", platform: "tiktok" as const, isOwn: true, lens: "grow" as const, unreadable: true as const,
      buildStartedAt: 1, audienceId: AUD, paidAt: 2, testStartedAt: 3, testThreadId: AUD, testFailed: true as const, latestUntestable: true as const };
    expect(forNewHandle(all)).toEqual({ userId: USER, paidAt: 2 });
    expect(forNewHandle({ userId: USER, handle: "nia.tests" })).toEqual({ userId: USER });
  });
  it("another user's answers are not this user's", () => {
    expect(answersFor({ userId: USER, handle: "a" }, "someone-else")).toEqual({});
    expect(answersFor({ userId: USER, handle: "a" }, USER)).toEqual({ userId: USER, handle: "a" });
    expect(answersFor({ handle: "a" }, USER)).toEqual({ handle: "a" });
  });
});

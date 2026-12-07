import { afterEach, describe, expect, it, vi } from "vitest";
import { FUNNEL_ANSWERS_KEY, answersFor, clearAnswers, readAnswers, writeAnswers } from "../answers";

function memory(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}
const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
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
    expect(readAnswers(s)).toEqual({
      userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: false, lens: "sell",
      unreadable: true, buildStartedAt: 1, audienceId: AUD, paidAt: 2, testStartedAt: 3,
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
});

describe("answersFor", () => {
  it("another user's answers are not this user's", () => {
    expect(answersFor({ userId: USER, handle: "a" }, "someone-else")).toEqual({});
    expect(answersFor({ userId: USER, handle: "a" }, USER)).toEqual({ userId: USER, handle: "a" });
    expect(answersFor({ handle: "a" }, USER)).toEqual({ handle: "a" });
  });
});

import { describe, expect, it } from "vitest";
import { FUNNEL_ANSWERS_KEY, clearAnswers, readAnswers, writeAnswers } from "../answers";

function memory(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("answers", () => {
  it("reads nothing as empty answers", () => {
    expect(readAnswers(memory())).toEqual({});
  });
  it("merges a patch and keeps it", () => {
    const s = memory();
    writeAnswers(s, { platform: "tiktok" });
    expect(writeAnswers(s, { niche: "comedy" })).toEqual({ platform: "tiktok", niche: "comedy" });
    expect(readAnswers(s)).toEqual({ platform: "tiktok", niche: "comedy" });
  });
  it("drops what is not an answer", () => {
    const s = memory({ [FUNNEL_ANSWERS_KEY]: JSON.stringify({ platform: "youtube", niche: 4, feedSeen: "yes", extra: 1 }) });
    expect(readAnswers(s)).toEqual({});
  });
  it("survives broken JSON", () => {
    expect(readAnswers(memory({ [FUNNEL_ANSWERS_KEY]: "{" }))).toEqual({});
  });
  it("keeps when the build started (card 8 resumes a running build)", () => {
    const s = memory();
    expect(writeAnswers(s, { buildStartedAt: 1765100000000 })).toEqual({ buildStartedAt: 1765100000000 });
    expect(readAnswers(memory({ [FUNNEL_ANSWERS_KEY]: JSON.stringify({ buildStartedAt: "soon" }) }))).toEqual({});
  });
  it("keeps when Whop returned a success, and drops a paidAt that is not a number", () => {
    const s = memory();
    expect(writeAnswers(s, { paidAt: 1765100000000 })).toEqual({ paidAt: 1765100000000 });
    expect(readAnswers(s)).toEqual({ paidAt: 1765100000000 });
    expect(readAnswers(memory({ [FUNNEL_ANSWERS_KEY]: JSON.stringify({ paidAt: "yes" }) }))).toEqual({});
  });
  it("clears", () => {
    const s = memory();
    writeAnswers(s, { platform: "instagram" });
    clearAnswers(s);
    expect(readAnswers(s)).toEqual({});
  });
});

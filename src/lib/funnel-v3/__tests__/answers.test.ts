import { afterEach, describe, expect, it, vi } from "vitest";
import { FUNNEL_V3_ANSWERS_KEY, clearV3Answers, readV3Answers, writeV3Answers } from "../answers";

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}
const U1 = "00000000-0000-4000-8000-000000000001";
const U2 = "00000000-0000-4000-8000-000000000002";

describe("v3 answers", () => {
  it("keeps only valid answers", () => {
    const s = memory();
    s.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow", platform: "x", handle: "Bad Handle", email: "no", userId: "nope" }));
    expect(readV3Answers(s)).toEqual({ goal: "grow" });
  });
  it("merges a patch; undefined removes", () => {
    const s = memory();
    writeV3Answers(s, { goal: "sell", handle: "sierra", platform: "tiktok" });
    expect(writeV3Answers(s, { handle: undefined, noAccount: true })).toEqual({ goal: "sell", platform: "tiktok", noAccount: true });
  });
  it("another user's answers start clean; the first id adopts anonymous ones", () => {
    const s = memory();
    writeV3Answers(s, { goal: "grow" });
    expect(writeV3Answers(s, { userId: U1 })).toEqual({ goal: "grow", userId: U1 });
    expect(writeV3Answers(s, { userId: U2, goal: "sell" })).toEqual({ goal: "sell", userId: U2 });
  });
  it("an undefined or invalid id neither starts clean nor strips the owner", () => {
    const s = memory();
    writeV3Answers(s, { userId: U1, goal: "grow" });
    expect(writeV3Answers(s, { userId: undefined, platform: "tiktok" })).toEqual({ userId: U1, goal: "grow", platform: "tiktok" });
    expect(writeV3Answers(s, { userId: "nope", handle: "sierra" })).toEqual({ userId: U1, goal: "grow", platform: "tiktok", handle: "sierra" });
  });
  it("lower-cases and trims the email", () => {
    const s = memory();
    expect(writeV3Answers(s, { email: "  Ana@Example.COM " }).email).toBe("ana@example.com");
  });
  it("clears", () => {
    const s = memory();
    writeV3Answers(s, { goal: "grow" });
    clearV3Answers(s);
    expect(readV3Answers(s)).toEqual({});
  });
});

// Final review: with no local storage (blocked, a private window) or one that throws, each write kept only its own
// patch, so the goal and the handle vanished on later screens. The caller's in-memory answers are the base then.
describe("a store that cannot give the answers back: the fallback is the base", () => {
  afterEach(() => vi.restoreAllMocks());
  const throwing = () => ({
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => {
      throw new Error("SecurityError");
    },
    removeItem: () => {},
  });
  /** Reads (nothing), refuses every write: a full store, or an old private window. */
  const refusing = () => ({
    ...memory(),
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  });

  for (const [name, make] of [
    ["no store", () => null],
    ["a store that throws", throwing],
    ["a store that refuses writes", refusing],
  ] as const) {
    it(`${name}: the answers carry across the steps and the session's tag`, () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const s = make();
      const a = writeV3Answers(s, { goal: "grow" }, {});
      const b = writeV3Answers(s, { handle: "sierra", platform: "tiktok" }, a);
      const c = writeV3Answers(s, { userId: U1 }, b);
      expect(writeV3Answers(s, { email: "Ana@Example.com" }, c)).toEqual({ goal: "grow", handle: "sierra", platform: "tiktok", userId: U1, email: "ana@example.com" });
      expect(writeV3Answers(s, { handle: undefined, noAccount: true }, c)).toEqual({ goal: "grow", platform: "tiktok", userId: U1, noAccount: true });
    });
  }

  it("the fallback follows the same rules: another user's id starts clean, a junk answer is dropped", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(writeV3Answers(null, { userId: U2 }, { userId: U1, goal: "grow" })).toEqual({ userId: U2 });
    expect(writeV3Answers(null, { platform: "x" }, { goal: "sell", platform: "tiktok" })).toEqual({ goal: "sell" });
  });

  it("a store that gives answers back wins over the fallback", () => {
    const s = memory();
    writeV3Answers(s, { goal: "sell" });
    expect(writeV3Answers(s, { handle: "bo" }, { goal: "grow", platform: "tiktok" })).toEqual({ goal: "sell", handle: "bo" });
  });

  it("without a fallback, as before: the patch alone", () => {
    expect(writeV3Answers(null, { goal: "grow" })).toEqual({ goal: "grow" });
  });
});

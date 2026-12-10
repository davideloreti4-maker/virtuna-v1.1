import { describe, expect, it } from "vitest";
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

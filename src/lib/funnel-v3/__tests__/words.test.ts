import { describe, expect, it } from "vitest";
import { getPlan } from "@/lib/pricing";
import { V3_WORDS, lockedPrice } from "../words";

const all = (o: unknown): string[] =>
  typeof o === "string" ? [o] : typeof o === "function" ? [] : o && typeof o === "object" ? Object.values(o).flatMap(all) : [];

describe("V3_WORDS", () => {
  it("never says Simulate as a verb or a name", () => {
    for (const s of all(V3_WORDS)) expect(s).not.toMatch(/\bsimulat(e|es|ing|ion)\b/i);
  });
  it("the buttons the owner approved", () => {
    expect(V3_WORDS.locked.button).toBe("Build my audience for $1");
    expect(V3_WORDS.checkout.continue).toBe("Continue");
    expect(V3_WORDS.locked.firstLine(true)).toBe("First Test: see your result");
  });
  it("price words: the trial, and a refused trial at the plan's price", () => {
    const creator = getPlan("starter");
    expect(lockedPrice(creator, true)).toEqual({ button: "Build my audience for $1", line: "3-day trial, then $49/mo. Cancel anytime." });
    expect(lockedPrice(creator, false)).toEqual({ button: "Get Creator for $49/mo", line: "Your account has used its $1 trial. Cancel anytime." });
  });
});

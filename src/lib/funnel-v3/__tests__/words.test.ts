import { describe, expect, it } from "vitest";
import { getPlan } from "@/lib/pricing";
import { V3_WORDS, lockedPrice } from "../words";

const all = (o: unknown): string[] =>
  typeof o === "string" ? [o] : typeof o === "function" ? [] : o && typeof o === "object" ? Object.values(o).flatMap(all) : [];

/** The words the functions build, called with sample arguments, so the guard reads them too. */
const built = (): string[] => {
  const { account, locked, checkout } = V3_WORDS;
  return [
    locked.readyLine(true),
    locked.readyLine(false),
    checkout.todayLine(true),
    checkout.todayLine(false),
    account.echo("TikTok"),
    locked.accountLine("TikTok"),
    locked.accountLine(null),
    locked.accountTitle("x"),
    locked.accountTitle(null),
    locked.firstTitle(true),
    locked.firstTitle(false),
    locked.firstLine(true),
    locked.firstLine(false),
    checkout.chargeTitle(getPlan("starter")),
    locked.pair.views("2M"),
  ];
};

describe("V3_WORDS", () => {
  it("never says Simulate as a verb or a name", () => {
    for (const s of [...all(V3_WORDS), ...built()]) expect(s).not.toMatch(/simulat(e|es|ing|ion|ions|or)\b/i);
  });
  it("the buttons the owner approved", () => {
    expect(V3_WORDS.locked.button).toBe("Build my audience for $1");
    expect(V3_WORDS.checkout.continue).toBe("Continue");
    expect(V3_WORDS.locked.firstLine(true)).toBe("First Test: see your result");
  });
  it("the proof line states the dataset's counted size", () => {
    expect(V3_WORDS.locked.builtOn).toBe("Built on 10,283,914 analyzed videos");
  });
  it("price words: the trial, and a refused trial at the plan's price in the modal's own words", () => {
    const creator = getPlan("starter");
    expect(lockedPrice(creator, true)).toEqual({ button: "Build my audience for $1", line: "3-day trial, then $49/mo. Cancel anytime." });
    expect(lockedPrice(creator, false)).toEqual({ button: "Get Creator for $49/mo", line: "Your account has already used its $1 trial — Creator is $49/mo." });
  });
});

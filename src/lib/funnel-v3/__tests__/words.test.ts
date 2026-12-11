import { describe, expect, it } from "vitest";
import { getPlan, PLANS } from "@/lib/pricing";
import { V3_WORDS, lockedPrice } from "../words";

const all = (o: unknown): string[] =>
  typeof o === "string" ? [o] : typeof o === "function" ? [] : o && typeof o === "object" ? Object.values(o).flatMap(all) : [];

/** The words the functions build, called with sample arguments, so the guard reads them too. */
const built = (): string[] => {
  const { locked, checkout } = V3_WORDS;
  return [
    locked.readyLine(true),
    locked.readyLine(false),
    locked.accountLine("TikTok"),
    locked.accountLine(null),
    locked.accountTitle("x"),
    locked.accountTitle(null),
    locked.firstTitle(true),
    locked.firstTitle(false),
    locked.firstLine(true),
    locked.firstLine(false),
    checkout.chargeTitle(getPlan("starter")),
    checkout.proof.views("2M", "604"),
    checkout.proof.by("@x"),
    checkout.deniedTitle(getPlan("starter")),
    locked.pair.views("2M"),
    ...PLANS.flatMap((p) => Object.values(lockedPrice(p, true)).concat(Object.values(lockedPrice(p, false)))),
  ];
};

describe("V3_WORDS", () => {
  it("never says Simulate as a verb or a name", () => {
    for (const s of [...all(V3_WORDS), ...built()]) expect(s).not.toMatch(/simulat(e|es|ing|ion|ions|or)\b/i);
  });
  it("no em dash, no arrow; the read-only line is gone (spec 2026-12-11, F2)", () => {
    for (const s of [...all(V3_WORDS), ...built()]) expect(s).not.toMatch(/[—→]|read only/i);
    expect("readOnly" in V3_WORDS.account).toBe(false);
    expect("echo" in V3_WORDS.account).toBe(false);
  });
  it("the buttons the owner approved (spec 2026-12-11, F3: no price in the locked screen's button)", () => {
    expect(V3_WORDS.locked.button).toBe("Build my audience");
    expect(V3_WORDS.checkout.continue).toBe("Continue");
    expect(V3_WORDS.locked.firstLine(true)).toBe("First Test: see your result");
  });
  it("the proof line states the dataset's counted size", () => {
    expect(V3_WORDS.locked.builtOn).toBe("Built on 10,283,914 analyzed videos");
  });
  it("price words: the price once, in the line ($1 first); a refused trial at the plan's price", () => {
    const creator = getPlan("starter");
    expect(lockedPrice(creator, true)).toEqual({ button: "Build my audience", line: "$1 for 3 days, then $49/mo. Cancel anytime." });
    expect(lockedPrice(getPlan("studio"), true).line).toBe("$1 for 3 days, then $499/mo. Cancel anytime.");
    expect(lockedPrice(creator, false)).toEqual({ button: "Get Creator for $49/mo", line: "Your account has already used its $1 trial. Creator is $49/mo." });
  });
  it("the goal cards' lines: one line each beside the tile on a 390 px phone (Inter 15 px: 250 and 175 of 260 px)", () => {
    expect(V3_WORDS.goal.grow.line).toBe("Reach more people with every post.");
    expect(V3_WORDS.goal.sell.line).toBe("Turn viewers into buyers.");
  });
  it("the case card's line is built from the pair's data", () => {
    expect(V3_WORDS.checkout.proof.views("2M", "604")).toBe("2M views, then 604.");
    expect(V3_WORDS.checkout.proof.by("@meals.with.sierra")).toBe("@meals.with.sierra on TikTok");
  });
});

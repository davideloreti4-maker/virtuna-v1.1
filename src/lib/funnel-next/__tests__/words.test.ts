import { describe, expect, it } from "vitest";
import { TRIAL } from "@/lib/pricing";
import { lockedAction, payFirstAction } from "../actions";
import { FUNNEL_WORDS } from "../words";

const SAMPLE = "nia.tests";
const ARGS = [SAMPLE, true, false] as const;

/** Every argument list a word function of `arity` parameters can take from ARGS, so each branch is read. */
function calls(arity: number): unknown[][] {
  if (arity === 0) return [[]];
  return calls(arity - 1).flatMap((rest) => ARGS.map((a) => [a, ...rest]));
}

function leaves(v: unknown, path = "FUNNEL_WORDS"): [string, string][] {
  if (typeof v === "string") return [[path, v]];
  if (typeof v === "function") return calls(v.length).map((args) => [`${path}(${args.join(", ")})`, String(v(...args))]);
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => leaves(x, `${path}.${k}`));
  return [];
}

const SPELLED =
  /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|(?:hundred|thousand|million|billion|dozen)s?|half|couple|few|once|twice)\b/i;
const typed = (s: string) => /\d/.test(s) || SPELLED.test(s);
/** "one" as a pronoun, not a count: the upload card's "Choose a smaller one" (owner's words, 2026-12-08). Only this
 *  phrase is excepted; any other "one" is still a spelled number. */
const PRONOUN_ONE = /\ba smaller one\b/gi;

describe("FUNNEL_WORDS", () => {
  it("the guard reaches every branch of a word function and every spelled form", () => {
    const fixture = {
      a: "a dozen viewers",
      b: (isOwn: boolean) => (isOwn ? "fine" : "eleven people"),
      c: (handle: string, isOwn: boolean) => (isOwn ? "fine" : `@${handle}, seen twice`),
      d: "hundreds of them",
    };
    const hit = new Set(leaves(fixture, "f").filter(([, s]) => SPELLED.test(s)).map(([p]) => p.split("(")[0]));
    expect([...hit].sort()).toEqual(["f.a", "f.b", "f.c", "f.d"]);
  });
  it("holds no typed number: every number on a card comes from data", () => {
    expect(leaves(FUNNEL_WORDS).filter(([, s]) => /\d/.test(s))).toEqual([]);
  });
  it("holds no spelled-out number either (a guess like 'about two minutes' is a typed number)", () => {
    expect(leaves(FUNNEL_WORDS).filter(([, s]) => SPELLED.test(s.replace(PRONOUN_ONE, "")))).toEqual([]);
  });
  it("the pronoun exception is that phrase only", () => {
    expect(SPELLED.test("Choose a smaller one.".replace(PRONOUN_ONE, ""))).toBe(false);
    expect(SPELLED.test("Choose one smaller video.".replace(PRONOUN_ONE, ""))).toBe(true);
    expect(SPELLED.test("a smaller one, then one more".replace(PRONOUN_ONE, ""))).toBe(true);
  });
  it("the price words hold no number but TRIAL.price", () => {
    const said = [lockedAction(true), lockedAction(false), payFirstAction(true, SAMPLE), payFirstAction(false, SAMPLE)];
    expect(said.map((s) => s.split(TRIAL.price).join("")).filter(typed)).toEqual([]);
  });
  it("the creator path never says 'your audience'", () => {
    expect(FUNNEL_WORDS.audienceOf("nia.tests", false)).toBe("@nia.tests's audience");
    expect(FUNNEL_WORDS.audienceOf("nia.tests", true)).toBe("your audience");
  });
  it("a failed build promises nothing about money (a pay-first buyer has already paid)", () => {
    expect(FUNNEL_WORDS.buildFailed.lead).not.toMatch(/charg/i);
  });
  it("the unreadable card's creator field asks for someone else's handle", () => {
    const { label, placeholder, invalid } = FUNNEL_WORDS.unreadable.field;
    expect(label).toBe("A creator's handle");
    expect(placeholder).not.toBe(FUNNEL_WORDS.field.placeholder);
    expect(placeholder).not.toMatch(/your/i);
    // The own field's line says "your profile": the creator's handle is on theirs.
    expect(invalid).not.toBe(FUNNEL_WORDS.field.invalid);
    expect(invalid).not.toMatch(/your/i);
  });
});

import { describe, expect, it } from "vitest";
import { FUNNEL_WORDS } from "../words";

function leaves(v: unknown, path = "FUNNEL_WORDS"): [string, string][] {
  if (typeof v === "string") return [[path, v]];
  if (typeof v === "function") return [[path, String(v("x"))]];
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => leaves(x, `${path}.${k}`));
  return [];
}

describe("FUNNEL_WORDS", () => {
  it("holds no typed number: every number on a card comes from data", () => {
    expect(leaves(FUNNEL_WORDS).filter(([, s]) => /\d/.test(s))).toEqual([]);
  });
  it("holds no spelled-out number either (a guess like 'about two minutes' is a typed number)", () => {
    const spelled = /\b(one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|hundred|thousand)\b/i;
    expect(leaves(FUNNEL_WORDS).filter(([, s]) => spelled.test(s))).toEqual([]);
  });
  it("the creator path never says 'your audience'", () => {
    expect(FUNNEL_WORDS.audienceOf("nia.tests", false)).toBe("@nia.tests's audience");
    expect(FUNNEL_WORDS.audienceOf("nia.tests", true)).toBe("your audience");
  });
});

import { describe, expect, it } from "vitest";
import { FUNNEL_WORDS } from "../words";

function leaves(v: unknown, path = "FUNNEL_WORDS"): [string, string][] {
  if (typeof v === "string") return [[path, v]];
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => leaves(x, `${path}.${k}`));
  return [];
}

describe("FUNNEL_WORDS", () => {
  it("holds no typed number: every number on a card comes from data", () => {
    const typed = leaves(FUNNEL_WORDS).filter(([, s]) => /\d/.test(s));
    expect(typed).toEqual([]);
  });
});

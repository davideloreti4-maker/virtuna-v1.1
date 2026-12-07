import { describe, expect, it } from "vitest";
import { TRIAL } from "@/lib/pricing";
import { lockedAction, payFirstAction } from "../actions";

describe("the words that carry the price", () => {
  it("come from TRIAL, never typed", () => {
    expect(lockedAction(true)).toBe(`Your latest post, played to them — ${TRIAL.price}`);
    expect(lockedAction(false)).toBe(`Test your first video on them — ${TRIAL.price}`);
    expect(payFirstAction()).toBe(`Your audience builds the moment you start — ${TRIAL.price}`);
  });
});

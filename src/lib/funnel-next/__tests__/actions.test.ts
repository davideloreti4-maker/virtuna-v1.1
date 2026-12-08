import { describe, expect, it } from "vitest";
import { TRIAL } from "@/lib/pricing";
import { lockedAction, payFirstAction } from "../actions";

describe("the words that carry the price", () => {
  it("come from TRIAL, never typed", () => {
    expect(lockedAction(true)).toBe(`Your latest post, played to them — ${TRIAL.price}`);
    expect(lockedAction(false)).toBe(`Test your first video on them — ${TRIAL.price}`);
    expect(payFirstAction(true, "nia.tests")).toBe(`Your audience builds the moment you start — ${TRIAL.price}`);
  });
  it("the creator path's pay-first card names the creator's audience, never 'your audience'", () => {
    expect(payFirstAction(false, "nia.tests")).toBe(`@nia.tests's audience builds the moment you start — ${TRIAL.price}`);
  });
});

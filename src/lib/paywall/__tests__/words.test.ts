import { describe, expect, it } from "vitest";

import { TRIAL } from "@/lib/pricing";

import { trialRequiredMessage } from "../words";

/**
 * What the dollar buys. The price and days come from pricing, on purpose: a number typed into the sentence
 * (or into this test) goes stale the day the trial's terms change, and it has before. No count of anything:
 * the allowance behind the trial is never a number the creator sees.
 */
describe("the trial's offer", () => {
  it("the server's sentence for the same wall names the platform, not credits", () => {
    expect(trialRequiredMessage()).toBe(
      `${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — every skill.`
    );
    expect(trialRequiredMessage()).not.toMatch(/credit/i);
  });
});

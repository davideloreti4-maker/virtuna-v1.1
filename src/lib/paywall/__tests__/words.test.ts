import { describe, expect, it } from "vitest";

import { TRIAL, getPlan } from "@/lib/pricing";

import { trialOfferMessage, trialRequiredMessage } from "../words";

/**
 * What the dollar buys. The price and days come from pricing, on purpose: a number typed into the sentence
 * (or into this test) goes stale the day the trial's terms change, and it has before. No count of anything:
 * the allowance behind the trial is never a number the creator sees.
 */
describe("the trial's offer", () => {
  it("says the trial's price and length, and the picked plan's price after it", () => {
    expect(trialOfferMessage(getPlan("pro"))).toBe(
      `Test your videos on your audience for ${TRIAL.price}. ${TRIAL.days} days, then $99 a month. Cancel anytime.`
    );
    expect(trialOfferMessage(getPlan("starter"))).toContain("then $49 a month.");
  });

  it("has no em dash, no credits, and no plan's price but the one it was given", () => {
    const pro = trialOfferMessage(getPlan("pro"));
    expect(pro).not.toContain("—");
    expect(pro).not.toMatch(/credit/i);
    expect(pro).not.toContain(getPlan("starter").price);
  });

  it("the server's sentence for the same wall names the platform, not credits", () => {
    expect(trialRequiredMessage()).toBe(
      `${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — every skill.`
    );
    expect(trialRequiredMessage()).not.toMatch(/credit/i);
  });
});

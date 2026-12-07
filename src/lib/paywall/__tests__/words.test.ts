import { describe, expect, it } from "vitest";

import { CREDIT_COSTS, TRIAL, getPlan } from "@/lib/pricing";

import { trialOfferMessage, trialRequiredMessage, trialSimulations } from "../words";

/**
 * What the dollar buys. The counts are worked out here from pricing a second time, on purpose: a number typed
 * into the sentence (or into this test) goes stale the day the trial's terms change, and it has before.
 */
describe("the trial's offer", () => {
  const tests = Math.floor(TRIAL.credits / CREDIT_COSTS.score);

  it("counts the full simulations the trial's credits pay for", () => {
    expect(trialSimulations()).toBe(tests);
    // A trial that cannot pay for one Test would make the sentence a lie.
    expect(tests).toBeGreaterThanOrEqual(1);
    expect(tests * CREDIT_COSTS.score).toBeLessThanOrEqual(TRIAL.credits);
  });

  it("says what the credits test, the trial's price and length, and the picked plan's price after it", () => {
    expect(trialOfferMessage(getPlan("pro"))).toBe(
      `Test ${tests} videos on your audience for ${TRIAL.price}. ${TRIAL.days} days, then $99 a month. Cancel anytime.`
    );
    expect(trialOfferMessage(getPlan("starter"))).toContain("then $49 a month.");
  });

  it("has no em dash, and no plan's price but the one it was given", () => {
    const pro = trialOfferMessage(getPlan("pro"));
    expect(pro).not.toContain("—");
    expect(pro).not.toContain(getPlan("starter").price);
  });

  it("leaves the server's sentence for the same wall as it was", () => {
    expect(trialRequiredMessage()).toBe(
      `${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — every skill, ${TRIAL.credits} credits.`
    );
  });
});

/**
 * The paywall's words that more than one place says. Client-safe. Prices, days and credits from pricing only.
 */
import { CREDIT_COSTS, TRIAL, type Plan } from "@/lib/pricing";

/**
 * The server's sentence for `trial_required`: the one-free-build refusal sends it (`free-build.ts`), the credit
 * gate says the same (`credit-gate.ts`), and `openPaywall`'s wall carries it. Where the trial is on offer the
 * wall dialog says `trialOfferMessage` in its place, which needs the plan (the server does not know the pick).
 */
export function trialRequiredMessage(): string {
  return `${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — every skill, ${TRIAL.credits} credits.`;
}

/** Full simulations the trial's credits pay for: a Test on your viewers costs `CREDIT_COSTS.score`. */
export function trialSimulations(): number {
  return Math.floor(TRIAL.credits / CREDIT_COSTS.score);
}

/**
 * What the dollar buys, for the plan the trial turns into: the trial wall's body, and the line under its
 * checkout's title. The plan is the one picked on the landing, or the default.
 */
export function trialOfferMessage(plan: Pick<Plan, "price">): string {
  const tests = trialSimulations();
  return `Test ${tests} ${tests === 1 ? "video" : "videos"} on your audience for ${TRIAL.price}. ${TRIAL.days} days, then ${plan.price} a month. Cancel anytime.`;
}

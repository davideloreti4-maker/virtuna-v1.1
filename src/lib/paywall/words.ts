/**
 * The paywall's words that more than one place says. Client-safe. Prices and days from `TRIAL` only.
 * The same sentence the credit gate sends for `trial_required` (`credit-gate.ts`), so the two walls agree.
 */
import { TRIAL } from "@/lib/pricing";

export function trialRequiredMessage(): string {
  return `${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — every skill, ${TRIAL.credits} credits.`;
}

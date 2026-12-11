/**
 * The paywall's words that more than one place says. Client-safe. Price and days from pricing only; no credits.
 */
import { TRIAL } from "@/lib/pricing";

/**
 * The server's sentence for `trial_required`: the one-free-build refusal sends it (`free-build.ts`), the credit
 * gate says the same (`credit-gate.ts`), and `openPaywall`'s wall carries it. The wall dialog does not show it: it
 * writes its own words from the refusal's facts (`wall-words.ts`).
 */
export function trialRequiredMessage(): string {
  return `${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — every skill.`;
}

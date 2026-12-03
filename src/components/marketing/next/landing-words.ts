/**
 * The new-look landing's own words. The rest is read from where the legacy landing keeps it, so the
 * two looks say the same thing and an edit to one reaches both: the steps (`STEPS`), the outputs
 * (`NAMED_OUTPUTS`), the features (`FEATURES`), the questions (`FAQ_ITEMS`), and every price and
 * trial term from `TRIAL` in `@/lib/pricing` (nothing about the trial is written here by hand).
 *
 * One deliberate difference: there is no free tier, so the calls to action say what the checkout
 * charges ("Start for $1"), never the legacy hero's "Try it free".
 */
import { TRIAL } from "@/lib/pricing";

export const START = `Start for ${TRIAL.price}`;
export const SIGN_IN = "Sign in";
export const HOME_LABEL = "Attila home";
export const NAV_LABEL = "Primary";

export const HERO_TITLE = "Know if it'll pop before you post";
export const HERO_LINE =
  "Paste any TikTok and a synthetic audience simulates the reaction: your virality score, watch-through, and the exact moment viewers drop, before you post.";
export const SEE_HOW = "See how it works";

export const STEPS_EYEBROW = "Three steps";
export const STEPS_TITLE = "How it works";

export const OUTPUT_EYEBROW = "The output";
export const OUTPUT_TITLE = "The Simulation";
export const OUTPUT_LINE = "Paste a TikTok and Attila returns the full picture: the shape of your prediction, before you post.";

export const FEATURES_EYEBROW = "Features";
export const FEATURES_TITLE = "Everything you need to know before you post";

export const PRICING_EYEBROW = "Pricing";
export const PRICING_TITLE = "Simple pricing";
export const PRICING_LINE =
  `Every plan starts at ${TRIAL.price} for ${TRIAL.days} days, with ${TRIAL.credits} credits to judge it on your own videos. Cancel before it renews and you've spent a dollar.`;
export const SEE_PLANS = "See the plans";

export const FAQ_EYEBROW = "Questions";
export const FAQ_TITLE = "Asked before you start";

export const CLOSE_TITLE = "Your audience already knows. Find out before you post.";

export const COMPANY = "Numen Machines";

export const COMING_SOON_TITLE = "Coming soon";
export const COMING_SOON_LINE = "This page isn't ready yet. Check back soon.";
export const BACK_HOME = "Back to home";

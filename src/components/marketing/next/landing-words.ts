/**
 * The words of the new-look marketing chrome (`marketing-chrome.tsx`) and /coming-soon
 * (`coming-soon-next.tsx`). The trial's price comes from `TRIAL` in `@/lib/pricing`, never by hand.
 *
 * There is no free tier, so the call to action says what the checkout charges ("Start for $1").
 */
import { TRIAL } from "@/lib/pricing";

export const START = `Start for ${TRIAL.price}`;
export const SIGN_IN = "Sign in";
export const HOME_LABEL = "Attila home";
export const NAV_LABEL = "Primary";

export const COMPANY = "Numen Machines";

export const COMING_SOON_TITLE = "Coming soon";
export const COMING_SOON_LINE = "This page isn't ready yet. Check back soon.";
export const BACK_HOME = "Back to home";

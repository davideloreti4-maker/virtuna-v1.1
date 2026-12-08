import { TRIAL } from "@/lib/pricing";

import { FUNNEL_WORDS } from "./words";

/** The reveal's locked card (spec §1, screen 5): the own path tests their latest post, the creator path a video they upload. */
export function lockedAction(isOwn: boolean): string {
  return `${isOwn ? "Your latest post, played to them" : "Test your first video on them"} — ${TRIAL.price}`;
}

/** The pay-first card (spec §1 "Pay-first"). The creator path names the creator's audience, never "your audience". */
export function payFirstAction(isOwn: boolean, handle: string): string {
  const whose = FUNNEL_WORDS.audienceOf(handle, isOwn);
  return `${whose.charAt(0).toUpperCase()}${whose.slice(1)} builds the moment you start — ${TRIAL.price}`;
}

import { TRIAL } from "@/lib/pricing";

/** The reveal's locked card (spec §1, screen 5): the own path tests their latest post, the creator path a video they upload. */
export function lockedAction(isOwn: boolean): string {
  return `${isOwn ? "Your latest post, played to them" : "Test your first video on them"} — ${TRIAL.price}`;
}

/** The pay-first card (spec §1 "Pay-first"). */
export function payFirstAction(): string {
  return `Your audience builds the moment you start — ${TRIAL.price}`;
}

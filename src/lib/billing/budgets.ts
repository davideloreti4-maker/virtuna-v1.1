/**
 * THE WEEKLY BUDGETS — what each plan may cost us in model and scrape spend. First locked 2026-12-08 at
 * $2.50 / $7 / $35 (spec docs/superpowers/specs/2026-12-08-usage-meter-design.md §1); reset the same day to
 * 1 : 5 : 20, the "1× / 5× / 20× usage" the plan cards sell (#707, owner ruling), anchored on Studio's $35.
 * The ratio is the promise; the week-1 report may move the level, never the ratio.
 *
 * SERVER-ONLY. A dollar figure in the client bundle is readable by anyone who opens the JS, and users
 * never see dollars, only "% used". Never move these into src/lib/pricing.ts, which client code imports.
 */
import "server-only";

import type { NumenTier } from "@/lib/whop/config";

/** Per week (Monday 00:00 UTC → next Monday). `free` (lapsed or never paid) has none: every metered action reaches the wall. */
export const WEEKLY_BUDGET_USD: Readonly<Record<NumenTier, number>> = Object.freeze({
  free: 0,
  starter: 1.75, // Creator, $49/mo: "1× usage"
  pro: 8.75, // $99/mo: "5× more usage than Creator"
  studio: 35, // $399/mo: "20× more usage than Creator"; no longer "unlimited"
});

/** The $1 trial: ONE pool for the whole 3 days, on every plan. No weekly reset inside it. */
export const TRIAL_BUDGET_USD = 0.75;

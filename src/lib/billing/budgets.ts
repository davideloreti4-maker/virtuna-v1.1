/**
 * THE WEEKLY BUDGETS — what each plan may cost us in model and scrape spend. Owner-locked 2026-12-08
 * (spec docs/superpowers/specs/2026-12-08-usage-meter-design.md §1); re-checked against the week-1 report.
 *
 * SERVER-ONLY. A dollar figure in the client bundle is readable by anyone who opens the JS, and users
 * never see dollars, only "% used". Never move these into src/lib/pricing.ts, which client code imports.
 */
import "server-only";

import type { NumenTier } from "@/lib/whop/config";

/** Per week (Monday 00:00 UTC → next Monday). `free` (lapsed or never paid) has none: every metered action reaches the wall. */
export const WEEKLY_BUDGET_USD: Readonly<Record<NumenTier, number>> = Object.freeze({
  free: 0,
  starter: 2.5, // Creator, $49/mo
  pro: 7, // $99/mo, 2.8× Creator
  studio: 35, // $499/mo, 14× Creator; no longer "unlimited"
});

/** The $1 trial: ONE pool for the whole 3 days, on every plan. No weekly reset inside it. */
export const TRIAL_BUDGET_USD = 0.75;

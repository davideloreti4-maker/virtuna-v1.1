/**
 * PRICING — the single source of truth for what Attila costs and what each plan buys.
 *
 * THE PLANS AND WHAT THEY SELL — client-safe (it ships in the bundle). Three plans, every one starting with the
 * $1 / 3-day trial: Creator $49, Pro $99, Studio $399 a month. They are sold in USAGE: Creator's weekly usage, Pro
 * 5× and Studio 20× it (USAGE_MULTIPLE). The budgets behind those multiples are dollars and live server-side only
 * (lib/billing/budgets.ts); a user sees a percentage, never dollars or credits (spec
 * docs/superpowers/specs/2026-12-08-usage-meter-design.md). Credits were the meter until phase 4 of that spec.
 *
 * ⚠️ PUBLIC NAME vs INTERNAL ID. The tier ids stay `starter | pro | studio` because they are
 * persisted (`user_subscriptions.virtuna_tier`, a CHECK constraint) and read by every gate.
 * `starter` is the id; **"Creator" is what the customer sees.** Renaming the id would mean a
 * data migration for zero user-visible gain — so the mapping lives here, in one place, and
 * nowhere else. Never print a tier id in the UI; print `plan.name`.
 *
 * This module is import-safe from both server and client components: it holds NO secrets
 * (Whop product ids come from env, in `lib/whop/config.ts`) and no `process.env` reads.
 */

/** The paid tiers. `free` is NOT a plan — it is the lapsed/never-subscribed state. */
export type PaidPlanId = "starter" | "pro" | "studio";

/**
 * THE BILLABLE ACTIONS — the ledger's `mode` values (reading_events.mode): one per action a paid route gates and
 * records on delivery. Not a price list any more: what an action cost is measured in dollars (usage_costs) and drawn
 * from the user's weekly budget (lib/billing/meter.ts).
 *
 *   score          a full Reading — score mode on /api/analyze
 *   remix          a remix decode — /api/analyze mode=remix and /api/tools/remix/run
 *   script         one generated script
 *   predict        a Predict verb run
 *   simulate       a Simulate verb run
 *   profile        a Profile read (evidence → profile)
 *   hooks          a hooks pack
 *   ideas          an ideas pack
 *   develop        develop-this-idea (anchored hooks run)
 *   read           a concept Read against the selected audience
 *   react          a room reaction (/api/tools/react): its own key so the ledger tells it from `read`; free until
 *                  2026-07-28
 *   refine         a scoped card refine
 *   explore        explore from the cached corpus
 *   explore_scrape explore that triggers a LIVE outlier scrape (Apify spend)
 *   account        a Read on the creator's own account (/api/account-read): two Apify runs, no model call; it ran
 *                  unmetered until 2026-07-29
 *   discover       a Discover pull (POST /api/discover) on a cache miss: one Apify scrape; ran unmetered until
 *                  2026-08-02. Cache hits stay free and ungated.
 */
export const BILLABLE_ACTIONS = [
  "score",
  "remix",
  "script",
  "predict",
  "simulate",
  "profile",
  "hooks",
  "ideas",
  "develop",
  "read",
  "react",
  "refine",
  "explore",
  "explore_scrape",
  "account",
  "discover",
] as const;

export type BillableAction = (typeof BILLABLE_ACTIONS)[number];

/**
 * THE DEMO ENTITLEMENT — what an ANONYMOUS visitor gets before the $1.
 *
 * Owner, 2026-07-27: *"we give the demo to the user for free but to unlock the complete
 * result/value they need to start their 3 day trial and unlock the complete platform."*
 *
 * So it is ONE free Test — a genuine engine run on the visitor's own video, paid for by us —
 * and NOTHING else. Every other skill, and the simulation verdict on that very run, is what
 * the dollar buys. This makes one Reading the funnel's cost-per-visitor ceiling.
 *
 * It is an ENTITLEMENT, counted in delivered runs (quota.ts `demoVerdict`), never a balance.
 *
 * ⚠️ Unlike every other allowance here, it is enforced **regardless of
 * `BILLING_ENFORCE_QUOTA`**. That flag exists so real customers are not locked out before the
 * Whop plans are buyable; it has nothing to say about how much free engine spend an
 * unauthenticated stranger may trigger, and anonymous users are unbounded in number. Leaving
 * this to the flag would mean the demo is uncapped in exactly the window where the funnel is
 * live and the meter is off.
 */
/** The one action the demo entitles: a full video Test. Its ledger `mode` is what's counted. */
export const DEMO_ACTION = "score" as const;
/** How many of them. One. */
export const DEMO_RUNS = 1;

/**
 * THE ACTIVATION ENTITLEMENT — one free card for a creator who just calibrated.
 *
 * Owner call, 2026-08-04, after the funnel was walked end to end on a production build:
 * fund the first card with an entitlement rather than a credit grant.
 *
 * The defect it closes: a new signup spent ~135 seconds and ~$0.05 of Apify watching us read
 * their account, arrived on /home, and the ONE action the product offered them — "Read my
 * recent posts", the single CTA in the single sentence of in-app onboarding — returned 402
 * "You don't have a plan yet". The entire activation path dead-ended on a paywall the instant
 * it was touched. `BILLING_ENFORCE_QUOTA` is true in production and the free tier is
 * `limit: 0`, so this was not an edge case; it was every new user, every time.
 *
 * ── Why `ideas` and not `account` ──────────────────────────────────────────────────────────
 * The card has to be about THEM or it teaches nothing, and it has to be nearly free or it
 * cannot be given away per signup. `ideas` is both: it runs against the personas already in
 * hand from calibration, so it is ONE model call and ZERO Apify calls. `account` (the CTA
 * that was 402ing) is the opposite: two Apify scrapes for the same teaching moment.
 *
 * ── What keys it, and what must NEVER key it ───────────────────────────────────────────────
 * It is keyed on HAVING CALIBRATED — a real personal audience on file — plus the free tier
 * and no trial. Deliberately NOT keyed on:
 *   · `is_anonymous` — that is the /go demo's key (DEMO_ACTION above); a funnel-B visitor is a
 *     different person at a different point in the funnel and already has their own free run;
 *   · tier `free` ALONE — every existing user is tier free, so that would hand a free pack to
 *     the entire user base. This exact confusion is what made onboarding unreachable in #423.
 *
 * ── Entitlement, not wallet ────────────────────────────────────────────────────────────────
 * Counted as DELIVERED RUNS of `ACTIVATION_ACTION`, exactly like the demo. Spend and
 * entitlement are different questions.
 */
/** The one action activation entitles: an ideas pack against the audience just calibrated. */
export const ACTIVATION_ACTION = "ideas" as const;
/** How many. One — this is a teaching moment, not a free tier. */
export const ACTIVATION_RUNS = 1;

/** The $1 trial, offered on every plan. */
export const TRIAL = {
  /** What the card is charged today. */
  price: "$1",
  /** How long the trial runs before it converts to the plan's monthly price. */
  days: 3,
  /** The badge on every pricing card. */
  badge: "$1 for 3 days",
  /**
   * The risk-reducer under every CTA: it renews at the plan price. Burying that is how you earn
   * chargebacks. No credit count since the weekly usage meter (phase 3, 2026-12-08): the trial's
   * pool is a hidden budget, and users never see credits or dollars.
   */
  microcopy: "$1 for 3 days, then the plan price — cancel anytime",
} as const;

export interface Plan {
  /** Persisted tier id (`user_subscriptions.virtuna_tier`). NOT for display. */
  id: PaidPlanId;
  /** The public name. This is the ONLY name a customer should ever see. */
  name: string;
  /** Display price, e.g. "$49". */
  price: string;
  /** Display suffix, e.g. "/mo". */
  priceSuffix: string;
  /** The billed amount in USD — the number, for anything that must compute. */
  monthlyPriceUsd: number;
  /** Seats included on the plan. */
  seats: number;
  /** Optional card badge (the "best value" flag). */
  badge?: string;
  /** The one card that gets the primary CTA + border. */
  highlighted?: boolean;
  /** One line naming who the plan is for. */
  tagline: string;
  /** 3–4 bullets. The first is always the plan's usage (usageLabel): that is what they're buying. */
  bullets: readonly string[];
}

export const PLANS: readonly Plan[] = [
  {
    id: "starter",
    name: "Creator",
    price: "$49",
    priceSuffix: "/mo",
    monthlyPriceUsd: 49,
    seats: 1,
    tagline: "For the creator posting every week.",
    bullets: [
      "1× usage",
      "Every skill: Readings, hooks, ideas, scripts, explore",
      "Retention curve: the exact moment viewers drop",
      "The 1,000-viewer simulation",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: "$99",
    priceSuffix: "/mo",
    monthlyPriceUsd: 99,
    seats: 1,
    badge: "Best value",
    highlighted: true,
    tagline: "For the creator who posts daily and can't afford a miss.",
    bullets: [
      "5× more usage than Creator",
      "Everything in Creator",
      "Priority support",
    ],
  },
  {
    id: "studio",
    name: "Studio",
    price: "$399",
    priceSuffix: "/mo",
    monthlyPriceUsd: 399,
    seats: 5,
    tagline: "For agencies and teams running many accounts.",
    bullets: [
      "20× more usage than Creator",
      "Everything in Pro",
      "5 seats for your team",
      "API access + dedicated support",
    ],
  },
] as const;

const PLAN_BY_ID: Record<PaidPlanId, Plan> = PLANS.reduce(
  (acc, p) => ({ ...acc, [p.id]: p }),
  {} as Record<PaidPlanId, Plan>
);

export function getPlan(id: PaidPlanId): Plan {
  return PLAN_BY_ID[id];
}

export function isPaidPlanId(value: unknown): value is PaidPlanId {
  return value === "starter" || value === "pro" || value === "studio";
}

/**
 * Each plan's weekly usage as a multiple of Creator's: the plan cards' "1× / 5× / 20×" (owner ruling on #707,
 * 2026-12-08). The server's weekly budgets (`lib/billing/budgets.ts`) keep exactly this ratio; a test holds them
 * together. Never a dollar figure here: this file ships to the client.
 */
export const USAGE_MULTIPLE: Readonly<Record<PaidPlanId, number>> = Object.freeze({ starter: 1, pro: 5, studio: 20 });

/** "1× usage" / "5× more usage than Creator": the landing cards' words, for every other place that sells a plan. */
export function usageLabel(plan: Plan): string {
  const n = USAGE_MULTIPLE[plan.id];
  return n === 1 ? `${n}× usage` : `${n}× more usage than ${getPlan("starter").name}`;
}

/** "5× Creator's usage": the wall's upgrade line. */
export function usageVsCreator(plan: Plan): string {
  return `${USAGE_MULTIPLE[plan.id]}× ${getPlan("starter").name}'s usage`;
}

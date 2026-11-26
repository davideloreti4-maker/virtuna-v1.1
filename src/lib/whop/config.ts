/**
 * Whop integration configuration and tier management utilities.
 *
 * The customer-facing pricing (names, prices, what each plan buys) lives in
 * `src/lib/pricing.ts` — the SSOT. THIS file only maps our tier ids onto Whop plan ids
 * and answers "does this user's tier clear that bar?".
 *
 * Tier ids are persisted (`whop_subscriptions.virtuna_tier`, CHECK constraint) and are
 * NOT display names: `starter` is sold as **Creator**. See pricing.ts.
 */

import type { BillingCycle, PaidPlanId } from "@/lib/pricing";

export type NumenTier = "free" | PaidPlanId; // free | starter | pro | studio

export type SubscriptionStatus = "active" | "cancelled" | "expired" | "past_due";

export const TIER_HIERARCHY = {
  free: 0,
  starter: 1,
  pro: 2,
  studio: 3,
} as const;

/**
 * The Whop plan a customer buys at full price — one per tier. Create them in the Whop
 * dashboard, then set these env vars.
 */
export const WHOP_PRODUCT_IDS: Record<PaidPlanId, string | undefined> = {
  starter: process.env.WHOP_PRODUCT_ID_STARTER,
  pro: process.env.WHOP_PRODUCT_ID_PRO,
  studio: process.env.WHOP_PRODUCT_ID_STUDIO,
};

/**
 * The $1 trial SKUs — a SEPARATE Whop plan per tier whose initial price is $1 for
 * `TRIAL.days` (7) days and which then renews at the plan's monthly price. The trial length is
 * set on the plan in Whop's dashboard; keep it equal to `TRIAL.days`.
 *
 * A missing trial plan id degrades to the full-price plan (see `resolveWhopPlanId`), so
 * an unset env var means "no trial offered on that plan" — never a broken checkout.
 */
export const WHOP_TRIAL_PLAN_IDS: Record<PaidPlanId, string | undefined> = {
  starter: process.env.WHOP_TRIAL_PLAN_ID_STARTER,
  pro: process.env.WHOP_TRIAL_PLAN_ID_PRO,
  studio: process.env.WHOP_TRIAL_PLAN_ID_STUDIO,
};

/**
 * The annual plans — Creator only ($399 a year, paid at once, no trial; `ANNUAL` in pricing.ts).
 * An unset id means annual is not offered there: the checkout answers "unavailable".
 */
export const WHOP_ANNUAL_PLAN_IDS: Partial<Record<PaidPlanId, string | undefined>> = {
  starter: process.env.WHOP_ANNUAL_PLAN_ID_STARTER,
};

/**
 * Which Whop plan to send a buyer to. `billing: "annual"` picks the annual plan and ignores
 * `trial` (annual has no trial); an unset annual id is undefined, never the monthly plan.
 * Otherwise `trial` picks the $1 SKU when one exists, else the full-price plan.
 * Returns undefined when the tier has no plan configured at all (env unset) — callers
 * must treat that as "checkout unavailable", never as a silent free grant.
 */
export function resolveWhopPlanId(
  planId: PaidPlanId,
  opts: { trial?: boolean; billing?: BillingCycle } = {}
): string | undefined {
  if (opts.billing === "annual") return WHOP_ANNUAL_PLAN_IDS[planId] || undefined;
  if (opts.trial) {
    const trialPlan = WHOP_TRIAL_PLAN_IDS[planId];
    if (trialPlan) return trialPlan;
  }
  return WHOP_PRODUCT_IDS[planId];
}

/**
 * Is this Whop plan one of the $1 trial SKUs? The webhook uses this to stamp the trial window
 * on the subscription, which is what caps the trial at TRIAL.credits (100). The annual plan is
 * never a trial.
 *
 * Returns false when no trial plans are configured — a plan we cannot recognise as a trial
 * is treated as a full-price plan, which is the SAFE direction to be wrong in for tier
 * GRANTS (the customer gets what they paid for) but note it also means no trial cap. Keep
 * `WHOP_TRIAL_PLAN_ID_*` in sync with the Whop dashboard.
 */
export function isTrialPlanId(productId: string): boolean {
  if (!productId) return false;
  return (["starter", "pro", "studio"] as const).some(
    (tier) => productId === WHOP_TRIAL_PLAN_IDS[tier]
  );
}

/**
 * Map a Whop plan id (from a webhook) back to the tier it grants. A plan, its $1 trial SKU and
 * its annual plan grant the SAME tier — someone a few days into a $1 Pro trial IS on Pro; what
 * differs is their credit pool (TRIAL.credits, not the plan's monthly allowance), enforced via
 * the trial window.
 */
export function mapWhopProductToTier(productId: string): NumenTier {
  for (const tier of ["starter", "pro", "studio"] as const) {
    if (productId && productId === WHOP_PRODUCT_IDS[tier]) return tier;
    if (productId && productId === WHOP_TRIAL_PLAN_IDS[tier]) return tier;
    if (productId && productId === WHOP_ANNUAL_PLAN_IDS[tier]) return tier;
  }
  return "free";
}

/**
 * Can the annual plan be bought right now — is its Whop plan id configured? With the env unset
 * the checkout answers "unavailable", so the app must not offer it. Creator is the only annual
 * plan (`ANNUAL.planId`).
 */
export function isAnnualAvailable(): boolean {
  return !!WHOP_ANNUAL_PLAN_IDS.starter;
}

/** How the membership behind this Whop plan id is billed: the annual plan → "annual", else "monthly". */
export function billingCycleOf(productId: string | null | undefined): BillingCycle {
  if (!productId) return "monthly";
  return Object.values(WHOP_ANNUAL_PLAN_IDS).includes(productId) ? "annual" : "monthly";
}

export function getTierFromPlanId(planId: PaidPlanId): string | undefined {
  return WHOP_PRODUCT_IDS[planId];
}

export function hasAccessToTier(
  userTier: NumenTier,
  requiredTier: NumenTier
): boolean {
  return TIER_HIERARCHY[userTier] >= TIER_HIERARCHY[requiredTier];
}

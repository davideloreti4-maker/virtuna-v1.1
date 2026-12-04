/**
 * The 402 — "you're out of credits" — as a thing the client can actually reason about.
 *
 * Every paid route answers a spent allowance with `402 Payment Required` and this body. The
 * client used to throw away everything but the slug (`throw new Error(err.error)`), so the one
 * moment in the whole product where we have to say something precise and generous — "your $1
 * trial's 100 credits are spent, your Creator allowance starts on the 16th" — came out as the
 * word `credit_quota_exceeded` in an error line. This carries the payload instead.
 *
 * Client-safe: a type and a type-guard, no server imports, no `process.env`.
 */

import type { NumenTier } from "@/lib/whop/config";

/** The machine-readable slug in the 402 body — the one string worth matching on. */
export const CREDIT_QUOTA_EXCEEDED = "credit_quota_exceeded";

/**
 * The pre-credits slug. Nothing outside this repo ever consumed it (enforcement has never
 * been on), but stray client bundles from a mid-deploy session may still send/match it —
 * the type-guard accepts both for one release.
 */
export const LEGACY_READING_QUOTA_EXCEEDED = "reading_quota_exceeded";

export interface CreditQuotaExceeded {
  /** Human copy, written server-side where the tier and window are known. Show THIS. */
  message: string;
  tier: NumenTier;
  /** Credits spent in the window that applies. */
  used: number;
  /** The allowance that was hit. Null only for a fair-use refusal (unlimited tier). */
  limit: number | null;
  /** True = they spent the $1-trial pool (TRIAL.credits), NOT their plan's allowance. */
  inTrial: boolean;
  /**
   * True = the anonymous /go demo entitlement decided this refusal; false = a signed-in user.
   * Tells the two `trial_required` walls apart. Optional only because bodies sent before the
   * field existed lack it — those were all anonymous.
   */
  isDemo?: boolean;
  /**
   * Which wall was hit.
   *  - `allowance`  — the period allowance is spent.
   *  - `fair_use`   — the daily ceiling behind "unlimited".
   *  - `demo_used`  — the /go funnel visitor has had their ONE free Test. A DIFFERENT
   *    situation from the other two and the highest-intent moment in the product: they are
   *    not a customer who ran out, they are a stranger who just watched their free read and
   *    is one dollar from the rest of it.
   *  - `trial_required` — no trial and no plan. Either the /go visitor asked for something the
   *    free demo never included (any skill but the Test; `isDemo` true), or a signed-in user on
   *    tier `free` outside a trial asked for any paid action (spec 6a; `isDemo` false — never
   *    started a trial, or it ended without a plan). NOT a balance: an anonymous visitor's free
   *    Test may still be untouched, so a wall that says "that was your free test" here would be
   *    a lie. The answer is the trial (or, once it is used, the plans).
   *
   * ⚠️ `demo_used` has always crossed the wire (quotaRefusalBody forwards `verdict.reason`
   * verbatim, and quota.ts sets it for every anonymous refusal) — this union simply never
   * admitted it, so the one branch worth special-casing was invisible to every client that
   * narrowed on this field.
   */
  reason: "allowance" | "fair_use" | "demo_used" | "trial_required";
  /** What the refused action would have cost, in credits. */
  cost: number;
}

/** Is this 402 body the quota wall (and not some other payment error)? */
export function isCreditQuotaExceeded(body: unknown): body is CreditQuotaExceeded {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Record<string, unknown>;
  const slugMatches =
    b.error === CREDIT_QUOTA_EXCEEDED || b.error === LEGACY_READING_QUOTA_EXCEEDED;
  return slugMatches && typeof b.message === "string";
}

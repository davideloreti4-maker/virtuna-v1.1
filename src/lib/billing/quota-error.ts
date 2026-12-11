/**
 * The 402 — "this week's usage is used", or one of the funnel's doors — as a thing the client can actually reason
 * about. Every paid route answers a refusal with `402 Payment Required` and this body; the client raises the wall
 * dialog with it (credit-wall.ts) instead of printing the slug.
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
  /** True = the trial's one pool is what was used, not a plan's week. */
  inTrial: boolean;
  /**
   * Which wall was hit.
   *  - `allowance`  — this week's usage (or the trial's) is used.
   *  - `demo_used`  — the /go funnel visitor has had their ONE free Test. A DIFFERENT
   *    situation from the other two and the highest-intent moment in the product: they are
   *    not a customer who ran out, they are a stranger who just watched their free read and
   *    is one dollar from the rest of it.
   *  - `trial_required` — the /go visitor asked for something the free demo never included
   *    (any skill but the Test). NOT a balance: their free Test may still be untouched, so a
   *    wall that says "that was your free test" here would be a lie. The answer is the trial.
   *  - `ip_daily_cap` — the funnel's per-IP daily free builds are used (`src/lib/funnel-next/ip-bucket.ts`): a
   *    visitor with no plan building audiences from one connection. Not their balance, and not the handle:
   *    the answer is the trial, as for `trial_required`.
   *
   * ⚠️ `demo_used` has always crossed the wire (quotaRefusalBody forwards `verdict.reason`
   * verbatim, and quota.ts sets it for every anonymous refusal) — this union simply never
   * admitted it, so the one branch worth special-casing was invisible to every client that
   * narrowed on this field.
   */
  reason: "allowance" | "demo_used" | "trial_required" | "ip_daily_cap";
  /** 0–100, floored; 100 = this week's (or the trial's) usage is used. Never dollars. */
  percentUsed?: number;
  /** When the usage resets (ISO), or null with no plan or on a funnel door. */
  resetsAt?: string | null;
}

/** Is this 402 body the quota wall (and not some other payment error)? */
export function isCreditQuotaExceeded(body: unknown): body is CreditQuotaExceeded {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Record<string, unknown>;
  const slugMatches =
    b.error === CREDIT_QUOTA_EXCEEDED || b.error === LEGACY_READING_QUOTA_EXCEEDED;
  return slugMatches && typeof b.message === "string";
}

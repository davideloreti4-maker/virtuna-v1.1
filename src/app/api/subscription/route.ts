/**
 * GET /api/subscription — what plan am I on, and how much of it have I used?
 *
 * One endpoint, because every caller needs both halves together: the settings page shows the
 * plan AND the balance, and the composer's indicator is meaningless without the tier. Splitting
 * it would just mean two round-trips to render one line of text.
 *
 * It used to drop `isTrial` / `trialEndsAt` on the floor even though `useSubscription` reads
 * them — which is why `UpgradePrompt` (gated on `isTrial`) could never render, for anyone. They
 * are returned now.
 *
 * The `usage` block is the honest quota verdict whether or not enforcement is on:
 * `usage.enforced` says whether we would actually BLOCK. Under the credit meter (the default),
 * `used` / `limit` are true either way. The UI shows a customer their balance the moment they
 * have a plan; the flag only decides whether hitting the limit stops them.
 *
 * Under `BILLING_METER=usd` the `usage` block is the percentage instead: exactly
 * `{ percentUsed, resetsAt, enforced, inTrial }`, and nothing about dollars or credits (spec §4.5).
 * The flag flips with phase 3's UI (owner, 2026-12-08), so today's credit UI never reads this shape.
 *
 * `trialUsed` is here for one reason: every "Start for $1" CTA in the product needs to know
 * whether this account can still HAVE the dollar before it promises one. `/api/whop/checkout`
 * has always denied a second trial server-side; until this field existed the UI could not see
 * that decision, so a returning customer was offered $1 and charged $99. Same predicate, same
 * columns — see `lib/billing/trial-eligibility`.
 */

import { NextResponse } from "next/server";

import { checkCreditQuota } from "@/lib/billing/quota";
import { hasUsedTrial } from "@/lib/billing/trial-eligibility";
import { DEMO_ACTION } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";
import type { NumenTier } from "@/lib/whop/config";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // `*` rather than a column list, on purpose: `trial_started_at` does not exist until
    // migration 20260713140000 is applied, and naming a missing column makes PostgREST reject
    // the entire SELECT. Same reasoning as lib/billing/quota.ts.
    const { data: subscription, error: subscriptionError } = await supabase
      .from("user_subscriptions")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();
    // supabase-js RESOLVES a failed read as `{ data: null, error }`. Throw it: the catch answers 500, which every caller
    // reads as "unknown" (the action goes on to the server gate, which fails open for a real user). A 200 that says
    // `tier: "free"` made `openPaywall` raise the $1 wall on a paying customer.
    if (subscriptionError) throw subscriptionError;

    const row = subscription as Record<string, unknown> | null;

    // `checkReadingQuota`, not `getReadingQuotaVerdict`: the verdict helper re-SELECTs
    // `user_subscriptions` itself, and we are holding that row already. The composer calls this
    // endpoint on every mount, so the duplicate read was on a hot path for nothing.
    const toDate = (v: unknown): Date | null => {
      if (typeof v !== "string") return null;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? null : d;
    };

    const tier: NumenTier = (row?.virtuna_tier as NumenTier) ?? "free";
    // Cost 0: this is a BALANCE readout, not an admission check — "where do they stand",
    // not "can they afford action X". (Under the credit meter, for Studio this also means `used`
    // reports TODAY's fair-use spend, since unlimited has no monthly window to report.)
    //
    // Priced as the DEMO action so an anonymous /go visitor reads back their actual standing:
    // "the free Test is still available" or "it's been used". Any other action would report the
    // trial wall, which is not a balance.
    const quota = await checkCreditQuota(
      supabase,
      user,
      tier,
      DEMO_ACTION,
      0,
      {
        trialStartedAt: toDate(row?.trial_started_at),
        trialEndsAt: toDate(row?.trial_ends_at),
      },
      new Date(),
      toDate(row?.current_period_end)
    );

    const usage =
      quota.meter === "usd"
        ? {
            /** 0–100, floored: 100 exactly when the next metered action is refused. Never dollars (spec §4.5). */
            percentUsed: quota.percentUsed,
            /** When this usage resets: next Monday 00:00 UTC, or the trial's end. Null with no plan. */
            resetsAt: quota.resetsAt?.toISOString() ?? null,
            /** Whether a refusal actually blocks right now (BILLING_ENFORCE_QUOTA, or an anonymous session). */
            enforced: quota.enforced,
            inTrial: quota.inTrial,
          }
        : {
            /** Credits spent in the window that applies. */
            used: quota.used,
            /** null = unlimited (Studio, outside a trial). */
            limit: quota.limit,
            /** What's left. null = unlimited. Never negative — an over-limit balance reads as 0. */
            remaining: quota.limit === null ? null : Math.max(0, quota.limit - quota.used),
            /** Whether that limit is actually enforced right now (BILLING_ENFORCE_QUOTA). */
            enforced: quota.enforced,
            /** Whether the 50-credit $1-trial pool is what's being measured. */
            inTrial: quota.inTrial,
            /** When this allowance resets — the renewal date, or the day the trial converts. */
            renewsAt: quota.renewsAt?.toISOString() ?? null,
            periodStart: quota.periodStart.toISOString(),
          };

    if (!row) {
      return NextResponse.json({
        tier: "free",
        status: "active",
        isTrial: false,
        trialEndsAt: null,
        // No row at all — nobody has ever stamped a trial window for this account, so the
        // dollar is genuinely still on the table.
        trialUsed: false,
        whopConnected: false,
        cancelAtPeriodEnd: false,
        currentPeriodEnd: null,
        usage,
      });
    }

    return NextResponse.json({
      tier: quota.tier,
      status: (row.status as string | null) ?? "active",
      // The TRUTH is the [trial_started_at, trial_ends_at) window that the quota check reads —
      // not the denormalised `is_trial` flag, which exists for reporting.
      isTrial: quota.inTrial,
      trialEndsAt: (row.trial_ends_at as string | null) ?? null,
      // Whether the $1 is still available to offer. NOT the same question as `isTrial`
      // (are they in one right now) — this is history, and it outlives cancellation.
      trialUsed: hasUsedTrial(row),
      whopConnected: !!row.whop_membership_id,
      cancelAtPeriodEnd: (row.cancel_at_period_end as boolean | null) ?? false,
      currentPeriodEnd: (row.current_period_end as string | null) ?? null,
      usage,
    });
  } catch (error) {
    console.error("Error fetching subscription:", error);
    return NextResponse.json(
      { error: "Failed to fetch subscription" },
      { status: 500 }
    );
  }
}

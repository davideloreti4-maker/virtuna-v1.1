/**
 * free-build.ts — one free audience build per account (funnel spec 3.3: "one audience build per new
 * account stays free (and is capped: one per user)").
 *
 * `POST /api/audiences/calibrate` has no credit check (it is how a new creator's audience is made, free by
 * decision). Without this, a creator without a trial or plan could build audiences forever (~$0.05 of
 * scraping each). The rule: while `BILLING_ENFORCE_QUOTA` is on, a user on tier `free` outside a trial who
 * already owns a calibrated audience (not General, not a preset, with a signature) is refused with the
 * credit wall's 402 body, reason `trial_required`. A failed or thin read makes no audience, so the guided
 * build's retry and its fallback still run. Fails OPEN on a read error: the build is cheap.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { isQuotaEnforced, isTrialActive } from "@/lib/billing/quota";
import { createLogger } from "@/lib/logger";
import { CREDIT_QUOTA_EXCEEDED, type CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { trialRequiredMessage } from "@/lib/paywall/words";
import { isPaidPlanId } from "@/lib/pricing";

export const FREE_AUDIENCE_BUILDS = 1;

const log = createLogger({ module: "billing.free-build" });

const toDate = (v: unknown): Date | null => {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** A paid plan or a running trial, from a `user_subscriptions` row (null: no row). */
export function payingRow(row: Record<string, unknown> | null, now: Date): boolean {
  const tier = typeof row?.virtuna_tier === "string" ? row.virtuna_tier : "free";
  const trial = { trialStartedAt: toDate(row?.trial_started_at), trialEndsAt: toDate(row?.trial_ends_at) };
  return isPaidPlanId(tier) || isTrialActive(trial, now);
}

/** Whether the user pays now. A read error answers true: the funnel's per-IP bucket then stays out of a buyer's
 *  way (it fails open, as this file's gate does). */
export async function payingNow(supabase: SupabaseClient, userId: string, now: Date = new Date()): Promise<boolean> {
  const { data, error } = await supabase.from("user_subscriptions").select("*").eq("user_id", userId).maybeSingle();
  if (error) {
    log.error("paying read failed, counting the user as paying", { code: (error as { code?: unknown }).code ?? null });
    return true;
  }
  return payingRow(data as Record<string, unknown> | null, now);
}

export async function freeBuildRefusal(
  supabase: SupabaseClient,
  user: { id: string },
  now: Date = new Date(),
): Promise<(CreditQuotaExceeded & { error: string }) | null> {
  if (!isQuotaEnforced()) return null;
  try {
    const { data, error } = await supabase.from("user_subscriptions").select("*").eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    const row = data as Record<string, unknown> | null;
    if (payingRow(row, now)) return null;

    const { count, error: countError } = await supabase
      .from("audiences")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_general", false)
      .eq("is_preset", false)
      .not("signature", "is", null);
    if (countError) throw countError;
    if ((count ?? 0) < FREE_AUDIENCE_BUILDS) return null;
  } catch (e) {
    const code = (e as { code?: unknown })?.code ?? null;
    log.error("read failed, letting the build run", { code });
    return null;
  }
  return {
    error: CREDIT_QUOTA_EXCEEDED,
    message: trialRequiredMessage(),
    tier: "free",
    used: 0,
    limit: 0,
    inTrial: false,
    reason: "trial_required",
    cost: 0,
  };
}

/**
 * THE GATE + THE TILL — the two lines every paid route adds, and nothing else.
 *
 *   const { refusal, verdict } = await creditGate(supabase, user, "hooks", log);
 *   if (refusal) return refusal;              // ← before any engine spend
 *   ...pipeline runs, blocks persist...
 *   await billUsage({ userId: user.id, action: "hooks", tier: verdict.tier }, log);  // ← on success only
 *
 * One module so the refusal copy, the 402 shape, and the "record on delivery, best-effort"
 * rules cannot drift apart across a dozen skill routes. The analyze route uses the same body
 * builder — the wall dialog renders ONE payload shape wherever it was hit.
 *
 * The names say "credit" for history: the meter is the weekly usage meter (quota.ts, meter.ts),
 * and the 402 slug `credit_quota_exceeded` is the wire contract every client matches on.
 *
 * SERVER-ONLY (imports the service client). The client-safe half lives in `quota-error.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { getCreditQuotaVerdict, type QuotaUser, type QuotaVerdict } from "@/lib/billing/quota";
import { CREDIT_QUOTA_EXCEEDED, type CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { recordUsage, type RecordUsageInput } from "@/lib/billing/record-usage";
import { TRIAL, type BillableAction } from "@/lib/pricing";
import { createServiceClient } from "@/lib/supabase/service";

/** Minimal logger shape — every route's scoped logger satisfies it. */
interface Log {
  info?: (msg: string, meta?: Record<string, unknown>) => void;
  warn: (msg: string, meta?: Record<string, unknown>) => void;
}

/**
 * The refusal copy (spec §2): usage, never credits or dollars. Written server-side, where the tier and the window are
 * known; the dialog SHOWS this, it never invents its own. The reset day is said without a time: Monday 00:00 UTC is
 * Sunday evening in the Americas, so "Monday" is never later than the truth. Studio has no plan above it, so its
 * wall offers no upgrade.
 */
export function quotaRefusalMessage(v: QuotaVerdict): string {
  // The anonymous funnel visitor, first: they are tier `free` with no plan, which would match the
  // "start a plan" branch — the wrong door at the product's highest-intent moment.
  if (v.reason === "trial_required") return `${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — every skill.`;
  if (v.isDemo) return `That was your free test. ${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — the simulation verdict included.`;
  if (v.inTrial) return "Your plan's weekly usage starts when the trial ends.";
  if (v.tier === "free") return `Start a plan — the ${TRIAL.price} trial unlocks every skill for ${TRIAL.days} days.`;
  if (v.tier === "studio") return "Your usage resets every Monday.";
  return "Upgrade to keep going now, or wait for the reset.";
}

/** The 402 body: the one shape `isCreditQuotaExceeded` recognises client-side. A percentage and a reset, never a number of anything else. */
export function quotaRefusalBody(verdict: QuotaVerdict): CreditQuotaExceeded & { error: string } {
  return {
    error: CREDIT_QUOTA_EXCEEDED,
    message: quotaRefusalMessage(verdict),
    tier: verdict.tier,
    inTrial: verdict.inTrial,
    reason: verdict.reason ?? "allowance",
    percentUsed: verdict.percentUsed,
    resetsAt: verdict.resetsAt?.toISOString() ?? null,
  };
}

export interface CreditGateResult {
  /** The 402 to return, or null to proceed. */
  refusal: Response | null;
  /** The verdict either way — `verdict.tier` is what the success path stamps on the ledger row. */
  verdict: QuotaVerdict;
}

/**
 * The admission check for `action`. Runs BEFORE any engine spend, which is the entire point: a
 * refused request must cost nothing.
 *
 * Inert while BILLING_ENFORCE_QUOTA is off (verdict.enforced=false → refusal null) for a real
 * user, and fail-open inside the meter — a flaky read must never block a paying customer.
 */
export async function creditGate(
  supabase: SupabaseClient,
  /**
   * The USER, not their id — `is_anonymous` decides which rules apply (the /go demo entitlement
   * vs a plan), and passing the id made that a separate optional argument every route but one
   * forgot. See QuotaUser in quota.ts for what that cost.
   */
  user: QuotaUser,
  action: BillableAction,
  log?: Log
): Promise<CreditGateResult> {
  const verdict = await getCreditQuotaVerdict(supabase, user, action);

  if (verdict.enforced && !verdict.allowed) {
    log?.info?.("credit_gate_refused", {
      action,
      tier: verdict.tier,
      percentUsed: verdict.percentUsed,
      inTrial: verdict.inTrial,
      reason: verdict.reason,
    });
    return { refusal: Response.json(quotaRefusalBody(verdict), { status: 402 }), verdict };
  }

  return { refusal: null, verdict };
}

/**
 * THE CHAT TURN'S GATE. A plain chat turn is metered like every skill (spec rule 1), so it is admitted here, before
 * anything is written or spent. A SEALED /go visitor's turn (anonymous, no plan) is never gated (rule 8): unbound turns
 * on the cheap model, rate-limited, logged, never counted — and never read. An anonymous session that bought the trial
 * is not sealed: it is a customer and is metered like one. `sealed` is the route's own per-request `isProductSealed`
 * answer, so the turn reads the plan once for the wall.
 */
export async function chatGate(
  supabase: SupabaseClient,
  user: QuotaUser,
  sealed: boolean,
  log?: Log,
): Promise<Response | null> {
  if (user.is_anonymous === true && sealed) return null;
  const verdict = await getCreditQuotaVerdict(supabase, user, "chat");
  if (!verdict.enforced || verdict.allowed) return null;
  log?.info?.("chat_gate_refused", { tier: verdict.tier, inTrial: verdict.inTrial, reason: verdict.reason });
  return Response.json(quotaRefusalBody(verdict), { status: 402 });
}

/**
 * Record a DELIVERED action — call it where the result has been persisted and nothing after
 * can un-deliver it. Best-effort all the way down: it builds its own service client (the
 * ledger takes only service-role writes) and swallows every failure with a loud log —
 * a delivered result outranks our accounting, always.
 */
export async function billUsage(input: RecordUsageInput, log?: Log): Promise<void> {
  try {
    const service = createServiceClient();
    await recordUsage(service, input, log);
  } catch (err) {
    // createServiceClient throws when SUPABASE_SERVICE_ROLE_KEY is absent (local dev
    // without the secret). The action stays free-of-record rather than failing the route.
    log?.warn("usage_bill_skipped", {
      action: input.action,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

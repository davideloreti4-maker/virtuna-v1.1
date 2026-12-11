/**
 * THE QUOTA VERDICT — may this user start the next metered action, and how much of their usage is gone?
 *
 * One meter since phase 4 of the usage meter (spec docs/superpowers/specs/2026-12-08-usage-meter-design.md): a
 * hidden weekly dollar budget per plan (budgets.ts), drawn down by what each delivered action really cost
 * (meter.ts). Users see a percentage and a reset instant, never dollars. There are no credits any more.
 *
 * ⚠️ Enforcement is behind `BILLING_ENFORCE_QUOTA=true` (on in production since 2026-12-07). With it off the
 * verdict is still the honest one: it reports `enforced: false`, and callers let the request through.
 *
 * Two ENTITLEMENTS are decided first, by counting DELIVERED runs, never dollars (spec rule 8):
 *   · THE DEMO: an anonymous `/go` visitor who has bought nothing gets ONE delivered `DEMO_ACTION` run (a real
 *     Test on their own video) and nothing else; the rest of the platform is what the $1 trial unlocks. Enforced
 *     whether or not `BILLING_ENFORCE_QUOTA` is set. See `demoVerdict`.
 *   · ACTIVATION: one free `ideas` pack for a signed-in free creator who has just calibrated. See
 *     `activationVerdict`.
 *
 * Fails OPEN for a real user (a broken read never blocks a paying customer) and CLOSED for an anonymous visitor
 * (failing open there hands strangers unmetered engine runs).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { ACTIVATION_ACTION, ACTIVATION_RUNS, DEMO_ACTION, DEMO_RUNS, type BillableAction } from "@/lib/pricing";
import type { NumenTier } from "@/lib/whop/config";

import { usageVerdict } from "./meter";
import { noteUsageUser } from "./usage-context";

/**
 * What a gate can be asked about: a skill, or a plain chat turn. Callers never send an anonymous visitor's chat
 * turn through the gate: it is never gated (`chatGate` returns before any read).
 */
export type GatedAction = BillableAction | "chat";

/**
 * WHO the meter is measuring — and `is_anonymous` is part of that identity, not an option
 * beside it.
 *
 * It used to be an optional 6th argument (`opts.isAnonymous`) on `creditGate`, and eleven of
 * the twelve paid routes simply never passed it: an anonymous visitor read as a real customer,
 * enforcement fell back to `BILLING_ENFORCE_QUOTA` (off in production), and every skill but
 * the Test ran free and unmetered for strangers. Taking the USER means a route cannot forget —
 * omitting it is a type error, not a silent policy change.
 */
export interface QuotaUser {
  id: string;
  /** The Supabase JWT claim. Absent/false = a real user (see verdict-seal.ts on polarity). */
  is_anonymous?: boolean;
}

/** Enforcement is opt-in — see the module note. */
export function isQuotaEnforced(): boolean {
  return process.env.BILLING_ENFORCE_QUOTA === "true";
}

/** Postgres `undefined_table` — the ledger migration has not been applied yet. */
const UNDEFINED_TABLE = "42P01";

/** The trial window recorded on the subscription row (both null when it isn't a trial). */
export interface TrialWindow {
  trialStartedAt: Date | null;
  trialEndsAt: Date | null;
}

/** Is the $1 trial running right now? */
export function isTrialActive(window: TrialWindow, now: Date = new Date()): boolean {
  if (!window.trialStartedAt || !window.trialEndsAt) return false;
  return now >= window.trialStartedAt && now < window.trialEndsAt;
}

export interface QuotaVerdict {
  /** Whether the caller should actually block: an anonymous session, or `BILLING_ENFORCE_QUOTA`. */
  enforced: boolean;
  /** Whether the action may start now. */
  allowed: boolean;
  /** The tier the budget came from. */
  tier: NumenTier;
  /** Whether the $1 trial's one pool is what's being measured. */
  inTrial: boolean;
  /**
   * Which wall a refusal hit. Only meaningful when `allowed` is false.
   *  - `allowance`      — this week's usage (or the trial's) is used.
   *  - `demo_used`      — the anonymous visitor's ONE free Test is already delivered.
   *  - `trial_required` — an anonymous visitor asked for something the demo never included.
   *    Not a balance at all: it is the $1 door, and their free Test may still be untouched.
   */
  reason: "allowance" | "demo_used" | "trial_required" | null;
  /**
   * True when the DEMO entitlement is what's being applied: an anonymous visitor who has bought nothing. False for
   * an anonymous session that HAS bought (the funnel's post-checkout, pre-claim window): that is a customer.
   */
  isDemo: boolean;
  /** 0–100, floored; 100 exactly when the next metered action is refused. An entitlement reads 0 or 100. */
  percentUsed: number;
  /** Next Monday 00:00 UTC, the trial's end, or null (no plan, or an entitlement). */
  resetsAt: Date | null;
}

/**
 * Can this user start `action` now? The entitlements first (run counts), then the weekly meter (meter.ts), which is
 * cost-blind: an action starts while spend is below the budget and is debited when it finishes (spec rule 2).
 */
export async function checkCreditQuota(
  supabase: SupabaseClient,
  user: QuotaUser,
  tier: NumenTier,
  action: GatedAction,
  trial: TrialWindow = { trialStartedAt: null, trialEndsAt: null },
  now: Date = new Date()
): Promise<QuotaVerdict> {
  const userId = user.id;
  const inTrial = isTrialActive(trial, now);
  const isAnonymous = user.is_anonymous === true;
  // THE DEMO applies to an anonymous visitor with NOTHING BOUGHT. An anonymous session that
  // holds a trial or a paid tier is a CUSTOMER: the funnel's own flow puts them there —
  // checkout stamps the subscription while the session is still anonymous (the email claim
  // comes afterwards) — and reading the demo onto them would refuse the very verdict they just
  // paid for.
  const isDemo = isAnonymous && !inTrial && tier === "free";
  // Anonymous spend is metered ALWAYS. `BILLING_ENFORCE_QUOTA` exists so paying customers are
  // not locked out before the plans are buyable — it is not a licence for unbounded free
  // engine runs by strangers, whether they are running the free demo or a $1 trial they bought
  // without ever leaving an email. See the DEMO_ACTION note in pricing.ts.
  const enforced = isAnonymous || isQuotaEnforced();
  const base: VerdictBase = { enforced, tier, inTrial, isDemo };

  if (isDemo) return demoVerdict(supabase, userId, action, base);

  // ── ACTIVATION: one free card for a creator who just calibrated ────────────────────────────
  // Checked BEFORE the meter, because the free tier's budget is 0 and enforcement is on in
  // production — so falling through to it is exactly the 402 this exists to prevent. An
  // anonymous visitor never reaches here (isDemo returned above), so the two entitlements can
  // never be spent by the same session.
  if (!isAnonymous && !inTrial && tier === "free" && action === ACTIVATION_ACTION) {
    const verdict = await activationVerdict(supabase, userId, base);
    // `null` = not entitled (never calibrated, or already used it): the ordinary wall below.
    if (verdict) return verdict;
  }

  // THE WEEKLY METER: everyone else, an anonymous session that bought a trial included.
  const v = await usageVerdict({ userId, tier, inTrial, trial, now, enforced });
  return {
    enforced: v.enforced,
    allowed: v.allowed,
    tier: v.tier,
    inTrial: v.inTrial,
    reason: v.reason,
    isDemo: false,
    percentUsed: v.percentUsed,
    resetsAt: v.resetsAt,
  };
}

/** What every verdict shares before its decision is made. */
type VerdictBase = Pick<QuotaVerdict, "enforced" | "tier" | "inTrial" | "isDemo">;

/** An entitlement's verdict: a run count, so 0% while it stands and 100% once refused. It never resets. */
function entitlement(base: VerdictBase, allowed: boolean, reason: QuotaVerdict["reason"]): QuotaVerdict {
  return { ...base, allowed, reason, percentUsed: allowed ? 0 : 100, resetsAt: null };
}

/**
 * THE ACTIVATION ENTITLEMENT — one free `ideas` pack for a creator who has just calibrated.
 * See the long note in `lib/pricing.ts` for why it exists and what it must not be keyed on.
 *
 * Returns `null` for "not entitled", so the caller falls through to the meter and the user gets
 * the ordinary refusal. That is deliberate: an entitlement that does not apply should be
 * invisible, not a second kind of wall with its own vocabulary.
 *
 * ── The calibration test ───────────────────────────────────────────────────────────────────
 * A row in `audiences` with a non-null `signature`, not general and not a preset. `signature`
 * is what the calibration pipeline writes (it carries `provenance.videos_analyzed`), so its
 * presence means a real scrape actually completed for this user.
 *
 * ⚠️ This queries the audiences TABLE, never `/api/audiences`. That endpoint composes DB rows
 * with five VIRTUAL constants, and any predicate over its output needs `SENTINEL_IDS` too —
 * mistaking a virtual template for the user's own audience is precisely what made onboarding
 * unreachable for every account until PR #423. A table read has no sentinels in it.
 *
 * ── Failure direction ──────────────────────────────────────────────────────────────────────
 * Fails CLOSED (returns null → the normal wall), matching the demo. Failing open would hand a
 * free engine run to anyone whose audience query happened to error; failing closed costs one
 * conversion, recoverable by retry.
 */
async function activationVerdict(
  supabase: SupabaseClient,
  userId: string,
  base: VerdictBase
): Promise<QuotaVerdict | null> {
  try {
    const { data: calibrated, error: audienceError } = await supabase
      .from("audiences")
      .select("id")
      .eq("user_id", userId)
      .eq("is_general", false)
      .eq("is_preset", false)
      .not("signature", "is", null)
      .limit(1)
      .maybeSingle();

    if (audienceError || !calibrated) return null;

    const priorRuns = await countActionRuns(supabase, userId, ACTIVATION_ACTION);
    if (priorRuns >= ACTIVATION_RUNS) return null;

    return entitlement(base, true, null);
  } catch (error) {
    console.error("[quota] activation check failed — falling through to the wall", error);
    return null;
  }
}

/**
 * THE DEMO ENTITLEMENT — one free Test, and the trial for everything else.
 *
 * Owner, 2026-07-27: *"we give the demo to the user for free but to unlock the complete
 * result/value they need to start their 3 day trial and unlock the complete platform."*
 *
 *   · `DEMO_ACTION` (the video Test) is free ONCE — decided by counting DELIVERED runs, so
 *     nothing else can consume it.
 *   · everything else is what the $1 buys, refused with `trial_required`. That refusal takes
 *     NO count: it is not a balance question, so there is nothing to measure and nothing to
 *     fail open on.
 */
async function demoVerdict(
  supabase: SupabaseClient,
  userId: string,
  action: GatedAction,
  base: VerdictBase
): Promise<QuotaVerdict> {
  if (action !== DEMO_ACTION) return entitlement(base, false, "trial_required");

  let priorRuns: number;
  try {
    priorRuns = await countActionRuns(supabase, userId, DEMO_ACTION);
  } catch (error) {
    // Fail CLOSED, and deliberately: failing open here would hand EVERY visitor unlimited free
    // engine runs for as long as the ledger is down, which is unbounded spend; failing closed
    // costs conversions during an outage. (Real customers fail OPEN — see meter.ts.)
    console.error("[quota] demo run count failed — failing CLOSED", error);
    return entitlement(base, false, "demo_used");
  }

  const unused = priorRuns < DEMO_RUNS;
  return entitlement(base, unused, unused ? null : "demo_used");
}

/**
 * DELIVERED runs of one action by this user, all time — the entitlements' meter.
 *
 * Counts LEDGER rows (`reading_events.mode`), which are written on delivery and only on
 * delivery: a Test that died mid-pipeline must not spend the visitor's one free run. All-time on
 * purpose — the free Test is once per identity; there is no window to reset.
 *
 * Two runs launched in the same second can both pass (neither has delivered yet): at most one
 * extra Reading per visitor, in the customer-friendly direction.
 */
export async function countActionRuns(
  supabase: SupabaseClient,
  userId: string,
  action: BillableAction
): Promise<number> {
  const { count, error } = await supabase
    .from("reading_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("mode", action)
    .eq("billed", true);

  if (!error) return count ?? 0;
  if (error.code !== UNDEFINED_TABLE) throw error;

  // Pre-ledger: one Reading = one `analysis_results` row, all time. That count includes the
  // placeholder row a FAILED run leaves behind (analyze route, Pitfall #6), so in this one
  // migration state a dead Test can spend the demo. Money-safe direction, and the state does
  // not exist in production.
  const { count: legacy, error: legacyError } = await supabase
    .from("analysis_results")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", new Date(0).toISOString());
  if (legacyError) throw legacyError;
  return legacy ?? 0;
}

/**
 * The whole check in one call, for a request handler that already has an authed client: read the
 * user's tier and trial window, then decide.
 *
 * A missing subscription row is `free` — budget 0 — which is correct: with no free plan on the
 * pricing page, "no subscription" means "hasn't started a trial yet".
 *
 * Selects `*` rather than naming the trial columns, so a missing column can never make PostgREST
 * reject the whole SELECT and send the TIER lookup down the fail-open path.
 */
export async function getCreditQuotaVerdict(
  supabase: SupabaseClient,
  user: QuotaUser,
  action: GatedAction,
  now: Date = new Date()
): Promise<QuotaVerdict> {
  // The usage ledger learns whose request this is and what it is for (usage-context.ts).
  noteUsageUser(user.id, action);
  let tier: NumenTier = "free";
  let trial: TrialWindow = { trialStartedAt: null, trialEndsAt: null };

  try {
    const { data, error } = await supabase
      .from("user_subscriptions")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();
    // supabase-js RESOLVES a failed read as `{ data: null, error }`; it never throws. Unchecked, a DB blip read as
    // "no row": tier free, budget 0, and a paying customer got the wall. Throw it so the catch below decides.
    if (error) throw error;

    const row = data as Record<string, unknown> | null;
    if (typeof row?.virtuna_tier === "string") tier = row.virtuna_tier as NumenTier;
    trial = {
      trialStartedAt: toDate(row?.trial_started_at),
      trialEndsAt: toDate(row?.trial_ends_at),
    };
  } catch (error) {
    // If we cannot read the tier we must not invent a limit: a real user fails OPEN. An anonymous session fails
    // CLOSED, even though this is also the branch a PAID-but-anonymous visitor lands in during an outage: we cannot
    // tell the two apart without this row, and one lost paid run beats handing every stranger an unmetered engine.
    const isAnonymous = user.is_anonymous === true;
    console.error(
      `[quota] tier lookup failed — failing ${isAnonymous ? "CLOSED (anonymous)" : "open"}`,
      error
    );
    return {
      enforced: isAnonymous || isQuotaEnforced(),
      allowed: !isAnonymous,
      tier: "free",
      inTrial: false,
      reason: isAnonymous ? (action === DEMO_ACTION ? "demo_used" : "trial_required") : null,
      isDemo: isAnonymous,
      percentUsed: isAnonymous ? 100 : 0,
      resetsAt: null,
    };
  }

  return checkCreditQuota(supabase, user, tier, action, trial, now);
}

/** A timestamptz off a raw row — null for a missing column, a null value, or an unparseable one. */
function toDate(value: unknown): Date | null {
  if (typeof value !== "string" && !(value instanceof Date)) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

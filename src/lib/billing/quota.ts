/**
 * CREDIT QUOTA — the meter the plans are sold on.
 *
 * Pricing (src/lib/pricing.ts) promises "500 credits a month" (Creator), "1,500" (Pro),
 * "Unlimited (fair use)" (Studio). This module is what makes that promise true: it sums the
 * credits a user has spent in their current billing period and answers whether the NEXT
 * action — at its CREDIT_COSTS price — is within their plan.
 *
 * ⚠️ INERT BY DEFAULT. Enforcement is behind `BILLING_ENFORCE_QUOTA=true` because the Whop
 * plans do not exist yet — with no way to BUY a plan, enforcing limits would lock out
 * every existing user (all of whom are tier `free`, allowance 0). Flip the flag the day the
 * three Whop products go live. `checkCreditQuota` still computes the honest answer when the
 * flag is off; it just reports `enforced: false`, so callers let the request through and the
 * numbers can be watched — and SHOWN — before the gate ever closes.
 *
 * Enforcement is not the same thing as visibility: the UI shows a customer their balance
 * whenever they have a plan, flag or no flag. The flag only decides whether we BLOCK.
 *
 * WHAT COUNTS — the ledger, in credits.
 * Usage is Σ `reading_events.credits` over billed rows: every delivered paid action writes
 * one row stamped with its price (a Reading 10, a script 2, a hooks pack 1 — see
 * CREDIT_COSTS). Rows written before the credits migration carry the column DEFAULT of 10,
 * which is exact: every pre-credits row WAS a full Reading.
 *
 * The sum runs server-side via the `credits_used_since` RPC (an aggregate on the hot path
 * must not fetch rows — a row-fetch would also silently truncate at PostgREST's page size
 * and under-count). Two fallbacks keep behaviour correct either side of each migration:
 *   - RPC missing (credits migration not applied) → COUNT reading_events × 10, since every
 *     pre-migration row is a Reading;
 *   - reading_events missing (ledger migration not applied) → legacy analysis_results
 *     count × 10, the original meter.
 *
 * TWO WINDOWS, and the trial wins:
 *   - inside the $1 / 3-day trial → the pool is `TRIAL.credits` (50) on EVERY plan, counted
 *     from the instant the trial started. This is the leech guard: without it $1 buys 1,500
 *     Pro credits (~$22 of engine spend), or unlimited on Studio.
 *   - after it converts → the plan's allowance for the current BILLING period, counted from
 *     the subscription's renewal anchor (not the 1st of the calendar month).
 *
 * AND THEN THERE IS THE DEMO, which is not an allowance at all. An anonymous `/go` visitor who
 * has bought nothing is entitled to ONE delivered `DEMO_ACTION` run — a real Test on their own
 * video — and to nothing else; the rest of the platform is what the $1 trial unlocks. That is a
 * RUN COUNT, not a credit sum, and it is enforced whether or not `BILLING_ENFORCE_QUOTA` is set.
 * See `demoVerdict` for why those two facts are the whole point.
 *
 * UNLIMITED HAS A FLOOR UNDER IT: Studio's `null` allowance is subject to a fair-use
 * ceiling of UNLIMITED_DAILY_CREDIT_CEILING credits per UTC day — "unlimited" prices an
 * honest team month, not a scripted farm. The verdict says which wall was hit (`reason`)
 * so the paywall can tell a Studio team "resets at midnight UTC", not "upgrade".
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  ACTIVATION_ACTION,
  ACTIVATION_CREDITS,
  ACTIVATION_RUNS,
  creditAllowanceFor,
  creditCost,
  CREDITS_PER_READING,
  DEMO_ACTION,
  DEMO_CREDITS,
  DEMO_RUNS,
  UNLIMITED_DAILY_CREDIT_CEILING,
  type BillableAction,
} from "@/lib/pricing";
import type { NumenTier } from "@/lib/whop/config";

import { billingMeter, usageVerdict, type BillingMeter } from "./meter";
import { noteUsageUser } from "./usage-context";

/**
 * What a gate can be asked about: a priced skill, or (under the dollar meter only) a plain chat turn. Callers must
 * never send an anonymous visitor's chat turn through the gate: it is never gated (`chatGate` returns before any read).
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
/** Postgres `undefined_function` / PostgREST schema-cache miss — credits migration absent. */
const UNDEFINED_FUNCTION = "42883";
const POSTGREST_FUNCTION_NOT_FOUND = "PGRST202";

/**
 * The same day-of-month as `anchor`, in the given month, clamped to that month's length.
 *
 * A subscription that renews on the 31st has no 31st in February: it must land on the 28th
 * (29th in a leap year), not spill into March. `Date.UTC` rolls a `monthIndex` of -1 back into
 * the previous December on its own, so no special-casing is needed there.
 *
 * The time of day is carried over from the anchor: a period that ends today at 14:00 must not
 * be treated as having already rolled over at 00:00 this morning, or the customer gets their
 * next allowance up to a day early.
 */
function anchoredIn(year: number, monthIndex: number, anchor: Date): Date {
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const day = Math.min(anchor.getUTCDate(), daysInMonth);
  return new Date(
    Date.UTC(
      year,
      monthIndex,
      day,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds()
    )
  );
}

/**
 * When the current billing period began — the instant this month's allowance reset.
 *
 * Driven by the subscription's renewal date (`user_subscriptions.current_period_end`, which
 * Whop sends as `renewal_period_end`). Subscribe on the 28th and your allowance runs the 28th
 * → the 28th; it does NOT reset three days later because a calendar month happened to tick
 * over. That was the old behaviour and it handed out a second month of credits for free to
 * anyone who subscribed near the end of a month.
 *
 * Derived from the renewal day-of-month rather than "period end minus one month" so that a
 * STALE `current_period_end` (a row Whop hasn't refreshed) still resolves to the most recent
 * anchor at or before `now`, instead of opening a window months wide.
 *
 * With no subscription row (`periodEnd` null) there is no billing date to anchor to, so it
 * falls back to the calendar month.
 */
export function currentPeriodStart(now: Date = new Date(), periodEnd: Date | null = null): Date {
  if (!periodEnd || Number.isNaN(periodEnd.getTime())) {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  }

  // The anchor as it falls in the current month; if that is still in the future, this period
  // began with last month's anchor.
  const thisMonth = anchoredIn(now.getUTCFullYear(), now.getUTCMonth(), periodEnd);
  if (thisMonth <= now) return thisMonth;
  return anchoredIn(now.getUTCFullYear(), now.getUTCMonth() - 1, periodEnd);
}

/** Midnight UTC today — the fair-use window for "unlimited" tiers. */
export function currentUtcDayStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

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

interface VerdictCommon {
  /** Whether the caller should actually block. False while the flag is off. */
  enforced: boolean;
  /** Whether this user can afford the action being checked right now. */
  allowed: boolean;
  /** The tier the allowance came from. */
  tier: NumenTier;
  /** Whether the $1 trial pool is what's being enforced. */
  inTrial: boolean;
  /**
   * Which wall a refusal hit. Only meaningful when `allowed` is false.
   *  - `allowance`      — the period allowance (or the trial pool) is spent.
   *  - `fair_use`       — the daily ceiling behind "unlimited".
   *  - `demo_used`      — the anonymous visitor's ONE free Test is already delivered.
   *  - `trial_required` — an anonymous visitor asked for something the demo never included.
   *    Not a balance at all: it is the $1 door, and their free Test may still be untouched.
   */
  reason: "allowance" | "fair_use" | "demo_used" | "trial_required" | null;
  /**
   * True when the DEMO entitlement is what's being applied rather than a plan's allowance —
   * an anonymous visitor who has bought nothing. The wall reads differently here: they are not
   * "out of credits, upgrade", they are one dollar from the rest of the product.
   *
   * False for an anonymous session that HAS bought (the funnel's post-checkout, pre-claim
   * window): that is a customer on the trial pool.
   */
  isDemo: boolean;
  /**
   * When the window being counted began — the trial's start, or the billing anchor.
   *
   * Under the dollar meter, a metered verdict's `periodStart` is where spend counts from: this
   * week's Monday, the trial's start, or the trial's end in the first paid week. An entitlement
   * verdict (the demo, activation) or a failed tier read keeps the credit billing anchor. It is
   * never sent to the client under usd.
   */
  periodStart: Date;
}

/** The credit meter (BILLING_METER unset or `credits`). */
export interface CreditQuotaVerdict extends VerdictCommon {
  meter: "credits";
  /** Credits spent in the window that applies (the trial, or the billing period). */
  used: number;
  /** The allowance that applies; `null` = unlimited (never true inside a trial). */
  limit: number | null;
  /** When this allowance next resets. Null when unknown (no subscription row). */
  renewsAt: Date | null;
}

/** The weekly dollar meter (BILLING_METER=usd). No credits, and never dollars: a percentage and a reset instant. */
export interface UsdQuotaVerdict extends VerdictCommon {
  meter: "usd";
  /** 0–100, floored; 100 exactly when the next metered action is refused. */
  percentUsed: number;
  /** Next Monday 00:00 UTC, the trial's end, or null (no plan, or an entitlement). */
  resetsAt: Date | null;
}

export type QuotaVerdict = CreditQuotaVerdict | UsdQuotaVerdict;

/**
 * Credits spent since `since` — the start of the billing period, the trial's start, or
 * midnight UTC for the fair-use check.
 *
 * Falls back when a migration is missing (see module note). Any OTHER error is thrown, so
 * the caller can fail open — quietly substituting a wrong number would risk blocking a
 * customer who is within their plan.
 */
export async function countCreditsSince(
  supabase: SupabaseClient,
  userId: string,
  since: Date
): Promise<number> {
  const { data, error } = await supabase.rpc("credits_used_since", {
    p_user_id: userId,
    p_since: since.toISOString(),
  });

  if (!error) return typeof data === "number" ? data : Number(data ?? 0);

  const missingRpc =
    error.code === UNDEFINED_FUNCTION || error.code === POSTGREST_FUNCTION_NOT_FOUND;
  if (!missingRpc) throw error;

  // Pre-credits-migration: every ledger row is a full Reading. Count × 10 is exact.
  return (await countLedgerRows(supabase, userId, since)) * CREDITS_PER_READING;
}

/** Row count of the ledger (pre-credits fallback); falls through to the legacy meter. */
async function countLedgerRows(
  supabase: SupabaseClient,
  userId: string,
  since: Date
): Promise<number> {
  const { count, error } = await supabase
    .from("reading_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("billed", true)
    .gte("created_at", since.toISOString());

  if (!error) return count ?? 0;
  if (error.code !== UNDEFINED_TABLE) throw error;

  // Pre-ledger: the original meter — one Reading = one `analysis_results` row.
  return countLegacyAnalysisRows(supabase, userId, since);
}

/** The pre-ledger meter: one Reading = one `analysis_results` row. See the module note. */
async function countLegacyAnalysisRows(
  supabase: SupabaseClient,
  userId: string,
  since: Date
): Promise<number> {
  const { count, error } = await supabase
    .from("analysis_results")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", since.toISOString());

  if (error) throw error;
  return count ?? 0;
}

/**
 * Can this user afford the NEXT action, priced at `cost` credits?
 *
 * Two windows, and the trial wins: while the $1 trial runs, the pool is TRIAL.credits (50)
 * counted from the moment the trial started — NOT the plan's monthly allowance, and NOT
 * unlimited on Studio. Once it converts, it is the plan's allowance for the current billing
 * period.
 *
 * `allowed` is "used + cost fits": a customer with 3 credits left can run a 1-credit hooks
 * pack but not a 10-credit Reading. The alternative (block only once the pool is already
 * spent) would let every action overdraw by its own price minus one.
 *
 * Unlimited (Studio) is checked against the fair-use daily ceiling instead — a second,
 * cheaper sum over today's spend, run only for unlimited tiers.
 *
 * Fails OPEN on a counting error: a flaky count must never cost a paying customer their
 * action. The alternative (fail closed) turns a transient DB blip into "you've hit your
 * limit" for someone who hasn't — the worse of the two failures by far.
 */
export async function checkCreditQuota(
  supabase: SupabaseClient,
  user: QuotaUser,
  tier: NumenTier,
  action: GatedAction,
  cost: number = action === "chat" ? 0 : creditCost(action),
  trial: TrialWindow = { trialStartedAt: null, trialEndsAt: null },
  now: Date = new Date(),
  periodEnd: Date | null = null
): Promise<QuotaVerdict> {
  const meter = billingMeter();
  const userId = user.id;
  const inTrial = isTrialActive(trial, now);
  const isAnonymous = user.is_anonymous === true;
  // THE DEMO applies to an anonymous visitor with NOTHING BOUGHT. An anonymous session that
  // holds a trial or a paid tier is a CUSTOMER: the funnel's own flow puts them there —
  // checkout stamps the subscription while the session is still anonymous (the email claim
  // comes afterwards) — and reading the demo onto them would refuse the very verdict they just
  // paid for, on 10 credits instead of the trial's 50.
  const isDemo = isAnonymous && !inTrial && tier === "free";
  // Anonymous spend is metered ALWAYS. `BILLING_ENFORCE_QUOTA` exists so paying customers are
  // not locked out before the plans are buyable — it is not a licence for unbounded free
  // engine runs by strangers, whether they are running the free demo or a $1 trial they bought
  // without ever leaving an email. See the DEMO_ACTION note in pricing.ts.
  const enforced = isAnonymous || isQuotaEnforced();

  // The trial pool is counted from the trial's start; a plan's allowance from its billing
  // anchor. The trial's "renewal" is the day it converts.
  const periodStart =
    inTrial && trial.trialStartedAt ? trial.trialStartedAt : currentPeriodStart(now, periodEnd);
  const renewsAt = inTrial ? trial.trialEndsAt : periodEnd;

  const base = { meter: "credits" as const, enforced, tier, inTrial, periodStart, renewsAt, isDemo };

  // The entitlements are RUN counts in both meters (spec rule 8): decided first, never by the dollar ledger.
  // The demo is an entitlement (one run), not an allowance (a balance) — its own path.
  if (isDemo) return inMeter(meter, await demoVerdict(supabase, userId, action, base));

  // ── ACTIVATION: one free card for a creator who just calibrated ────────────────────────────
  // Same entitlement shape as the demo, a different person at a different point in the funnel.
  // Checked BEFORE the allowance below, because the free tier's allowance is 0 and enforcement
  // is on in production — so falling through to it is exactly the 402 this exists to prevent.
  //
  // Order matters against the demo too: an anonymous visitor never reaches here (isDemo returned
  // above), so the two entitlements can never be spent by the same session.
  if (
    !isAnonymous &&
    !inTrial &&
    tier === "free" &&
    action === ACTIVATION_ACTION
  ) {
    const verdict = await activationVerdict(supabase, userId, base);
    // `null` = not entitled (never calibrated, or already used it). Fall through to the normal
    // allowance so the refusal is the ordinary one, in the ordinary units.
    if (verdict) return inMeter(meter, verdict);
  }

  // THE WEEKLY DOLLAR METER (phase 2): everyone else, an anonymous session that bought a trial included.
  if (meter === "usd") {
    const v = await usageVerdict({ userId, tier, inTrial, trial, now, enforced });
    return {
      meter: "usd",
      enforced: v.enforced,
      allowed: v.allowed,
      tier: v.tier,
      inTrial: v.inTrial,
      reason: v.reason,
      isDemo: false,
      periodStart: v.since,
      percentUsed: v.percentUsed,
      resetsAt: v.resetsAt,
    };
  }

  const limit = creditAllowanceFor(tier, { inTrial });

  // Unlimited (Studio, outside a trial): no monthly wall, but the fair-use daily ceiling.
  if (limit === null) {
    const dayStart = currentUtcDayStart(now);
    let usedToday: number;
    try {
      usedToday = await countCreditsSince(supabase, userId, dayStart);
    } catch (error) {
      console.error("[quota] fair-use count failed — failing open", error);
      return { ...base, allowed: true, used: 0, limit: null, reason: null };
    }

    const withinCeiling = usedToday + cost <= UNLIMITED_DAILY_CREDIT_CEILING;
    return {
      ...base,
      allowed: withinCeiling,
      used: usedToday,
      limit: null,
      reason: withinCeiling ? null : "fair_use",
    };
  }

  let used: number;
  try {
    used = await countCreditsSince(supabase, userId, periodStart);
  } catch (error) {
    // Fail OPEN for real customers — a flaky meter must never block someone who paid. (The
    // anonymous demo is the exception and fails CLOSED; see demoVerdict.)
    console.error("[quota] count failed — failing open", error);
    return { ...base, allowed: true, used: 0, limit, reason: null };
  }

  const fits = used + cost <= limit;
  return { ...base, allowed: fits, used, limit, reason: fits ? null : "allowance" };
}

/** The verdict fields `demoVerdict` fills in — everything else is decided by its caller. */
type VerdictBase = Omit<CreditQuotaVerdict, "allowed" | "used" | "limit" | "reason">;

/**
 * THE DEMO ENTITLEMENT — one free Test, and the trial for everything else.
 *
 * Owner, 2026-07-27: *"we give the demo to the user for free but to unlock the complete
 * result/value they need to start their 3 day trial and unlock the complete platform."*
 *
 * Two rules, and they are not the same rule:
 *
 *   · `DEMO_ACTION` (the video Test) is free ONCE — decided by counting DELIVERED runs, so
 *     nothing else can consume it. It used to be a 10-credit wallet checked as
 *     `used + cost <= DEMO_CREDITS`, which meant a single 1-credit Ideas tap made it 11 > 10
 *     and the free Test was refused forever — and refused with "That was your free test", to
 *     someone who had never had one. Spend and entitlement are now different questions.
 *   · everything else is what the $1 buys, refused with `trial_required`. That refusal takes
 *     NO count: it is not a balance question, so there is nothing to measure, nothing to get
 *     wrong, and nothing to fail open on. `used: 0` is the honest number — being refused an
 *     Ideas pack does not spend the free Test.
 *
 * `limit`/`used` are reported in credits (one Test's price) purely so the 402 body stays in the
 * same units as every other wall. The decision is the run count.
 */
/**
 * THE ACTIVATION ENTITLEMENT — one free `ideas` pack for a creator who has just calibrated.
 * See the long note in `lib/pricing.ts` for why it exists and what it must not be keyed on.
 *
 * Returns `null` for "not entitled", so the caller falls through to the ordinary allowance and
 * the user gets the ordinary refusal. That is deliberate: an entitlement that does not apply
 * should be invisible, not a second kind of wall with its own vocabulary.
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
 * Fails CLOSED (returns null → the normal wall), matching the demo. The asymmetry is the same:
 * failing open would hand a free engine run to anyone whose audience query happened to error,
 * and the cost of failing closed is one conversion, recoverable by retry.
 */
async function activationVerdict(
  supabase: SupabaseClient,
  userId: string,
  base: VerdictBase
): Promise<CreditQuotaVerdict | null> {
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

    return {
      ...base,
      allowed: true,
      used: 0,
      limit: ACTIVATION_CREDITS,
      reason: null,
    };
  } catch (error) {
    console.error("[quota] activation check failed — falling through to the wall", error);
    return null;
  }
}

async function demoVerdict(
  supabase: SupabaseClient,
  userId: string,
  action: GatedAction,
  base: VerdictBase
): Promise<CreditQuotaVerdict> {
  if (action !== DEMO_ACTION) {
    return { ...base, allowed: false, used: 0, limit: DEMO_CREDITS, reason: "trial_required" };
  }

  let priorRuns: number;
  try {
    priorRuns = await countActionRuns(supabase, userId, DEMO_ACTION);
  } catch (error) {
    // Fail CLOSED, and deliberately: the two failures are not symmetric. Failing open here
    // would hand EVERY visitor unlimited free engine runs for as long as the ledger is down,
    // which is unbounded spend; failing closed costs conversions during an outage. Cheaper to
    // lose the conversion. (Real customers fail OPEN — see checkCreditQuota.)
    console.error("[quota] demo run count failed — failing CLOSED", error);
    return { ...base, allowed: false, used: DEMO_CREDITS, limit: DEMO_CREDITS, reason: "demo_used" };
  }

  const unused = priorRuns < DEMO_RUNS;
  return {
    ...base,
    allowed: unused,
    used: unused ? 0 : DEMO_CREDITS,
    limit: DEMO_CREDITS,
    reason: unused ? null : "demo_used",
  };
}

/**
 * An entitlement's verdict (the demo, the activation card) in the shape of the meter that is on. The decision is
 * the run count either way; under `usd` only the wire shape changes, so no credit number crosses it.
 */
function inMeter(meter: BillingMeter, v: CreditQuotaVerdict): QuotaVerdict {
  if (meter === "credits") return v;
  const { used: _used, limit: _limit, renewsAt: _renewsAt, ...rest } = v;
  return { ...rest, meter: "usd", percentUsed: v.allowed ? 0 : 100, resetsAt: null };
}

/**
 * DELIVERED runs of one action by this user, all time — the demo entitlement's meter.
 *
 * Counts LEDGER rows (`reading_events.mode`), which are written on delivery and only on
 * delivery: a Test that died mid-pipeline charged nothing (see record-usage.ts) and must not
 * spend the visitor's one free run either. All-time on purpose — the free Test is once per
 * identity, not once a month; there is no window to reset.
 *
 * Two runs launched in the same second can both pass (neither has delivered yet). That is the
 * same overdraw-by-one the credit gate already accepts, in the customer-friendly direction, and
 * it costs at most one extra Reading per visitor.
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

  // Pre-ledger: the original meter — one Reading = one `analysis_results` row, all time. That
  // count includes the placeholder row a FAILED run leaves behind (analyze route, Pitfall #6),
  // so in this one migration state a dead Test can spend the demo. Money-safe direction, and
  // the state does not exist in production.
  return countLegacyAnalysisRows(supabase, userId, new Date(0));
}

/**
 * The whole check in one call, for a request handler that already has an authed client:
 * read the user's tier and billing window, then measure the action's `cost` against their
 * credits.
 *
 * A missing subscription row is `free` — allowance 0 — which is correct: with no free plan
 * on the pricing page, "no subscription" means "hasn't started a trial yet". It only bites
 * once BILLING_ENFORCE_QUOTA is on, which is the point.
 *
 * Selects `*` rather than naming the trial columns: `trial_started_at` does not exist until
 * migration 20260713140000 is applied, and naming a missing column makes PostgREST reject the
 * whole SELECT — which would send even the TIER lookup down the fail-open path (and log an
 * error on every single paid request). Reading the fields defensively off the row costs
 * nothing and works either side of the migration.
 */
export async function getCreditQuotaVerdict(
  supabase: SupabaseClient,
  user: QuotaUser,
  action: GatedAction,
  cost: number = action === "chat" ? 0 : creditCost(action),
  now: Date = new Date()
): Promise<QuotaVerdict> {
  // The usage ledger learns whose request this is and what it is for (usage-context.ts).
  noteUsageUser(user.id, action);
  let tier: NumenTier = "free";
  let trial: TrialWindow = { trialStartedAt: null, trialEndsAt: null };
  let periodEnd: Date | null = null;

  try {
    const { data, error } = await supabase
      .from("user_subscriptions")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();
    // supabase-js RESOLVES a failed read as `{ data: null, error }`; it never throws. Unchecked, a DB blip read as
    // "no row": tier free, allowance 0, and a paying customer got the wall. Throw it so the catch below decides.
    if (error) throw error;

    const row = data as Record<string, unknown> | null;

    if (typeof row?.virtuna_tier === "string") tier = row.virtuna_tier as NumenTier;
    trial = {
      trialStartedAt: toDate(row?.trial_started_at),
      trialEndsAt: toDate(row?.trial_ends_at),
    };
    periodEnd = toDate(row?.current_period_end);
  } catch (error) {
    // Same fail-open rationale: if we cannot read the tier we must not invent a limit.
    // An anonymous session is the exception and fails CLOSED — see demoVerdict. It fails closed
    // even though this is also the branch a PAID-but-anonymous visitor lands in during an
    // outage: we cannot tell the two apart without this row, and one lost paid run beats
    // handing every stranger an unmetered engine.
    const isAnonymous = user.is_anonymous === true;
    console.error(
      `[quota] tier lookup failed — failing ${isAnonymous ? "CLOSED (anonymous)" : "open"}`,
      error
    );
    return inMeter(billingMeter(), {
      meter: "credits",
      enforced: isAnonymous || isQuotaEnforced(),
      allowed: !isAnonymous,
      used: isAnonymous ? DEMO_CREDITS : 0,
      limit: isAnonymous ? DEMO_CREDITS : null,
      tier: "free",
      inTrial: false,
      reason: isAnonymous ? (action === DEMO_ACTION ? "demo_used" : "trial_required") : null,
      periodStart: currentPeriodStart(now),
      renewsAt: null,
      isDemo: isAnonymous,
    });
  }

  return checkCreditQuota(supabase, user, tier, action, cost, trial, now, periodEnd);
}

/** A timestamptz off a raw row — null for a missing column, a null value, or an unparseable one. */
function toDate(value: unknown): Date | null {
  if (typeof value !== "string" && !(value instanceof Date)) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * THE WEEKLY METER — a hidden dollar budget per plan, drawn down by what each delivered action really cost
 * (spec docs/superpowers/specs/2026-12-08-usage-meter-design.md §4.5; phase 2).
 *
 * Inert until BILLING_METER=usd: under `credits` (the default) nothing here is called. Users see only a
 * percentage and a reset instant, never dollars, which is why this module is server-only.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { createLogger } from "@/lib/logger";
import { createServiceClient } from "@/lib/supabase/service";
import type { NumenTier } from "@/lib/whop/config";

import { TRIAL_BUDGET_USD, WEEKLY_BUDGET_USD } from "./budgets";
import { deploymentEnv } from "./cost-ledger";
import type { TrialWindow } from "./quota";

export type BillingMeter = "credits" | "usd";

/** Which meter decides admission: `credits` until the owner sets BILLING_METER=usd (with phase 3's UI). */
export function billingMeter(): BillingMeter {
  return process.env.BILLING_METER === "usd" ? "usd" : "credits";
}

const isProduction = (): boolean => process.env.VERCEL_ENV === "production";

/**
 * Whose rows count (owner, 2026-12-08). Production counts production rows, always. Any other deployment counts
 * its own, so a local or preview test never reads or moves a customer's meter. `USAGE_METER_ENV` lets a local
 * server read production rows for the pre-flip probe; production ignores it.
 */
export function meterEnv(): string {
  if (isProduction()) return "production";
  return process.env.USAGE_METER_ENV || deploymentEnv();
}

const DAY_MS = 86_400_000;

/** The week holding `now`: Monday 00:00 UTC to the next Monday, the same for everyone (spec rule 4). */
export function weekWindow(now: Date): { start: Date; end: Date } {
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysSinceMonday));
  return { start, end: new Date(start.getTime() + 7 * DAY_MS) };
}

/** Off production only: one budget for every plan, for the $0.01 live check (spec §7). */
function budgetOverride(): number | null {
  if (isProduction()) return null;
  const raw = process.env.USAGE_BUDGET_OVERRIDE_USD;
  if (!raw) return null;
  const usd = Number(raw);
  return Number.isFinite(usd) && usd >= 0 ? usd : null;
}

/** The budget that applies now: the trial's one pool, or the plan's week. */
export function budgetFor(input: { tier: NumenTier; inTrial: boolean }): number {
  const override = budgetOverride();
  if (override !== null) return override;
  if (input.inTrial) return TRIAL_BUDGET_USD;
  return WEEKLY_BUDGET_USD[input.tier] ?? 0;
}

export interface MeterWindow {
  budgetUsd: number;
  /** Spend counts from here. */
  since: Date;
  /** When the window ends: next Monday 00:00 UTC, or the trial's end. Null with no budget. */
  resetsAt: Date | null;
  inTrial: boolean;
}

/**
 * The window that applies (spec rules 4 and 5). Inside the trial: its own pool from `trial_started_at` to
 * `trial_ends_at`. Otherwise this week, counted from the trial's end when the trial ended this week, so trial
 * spend never eats the first paid week. `inTrial` is the caller's `isTrialActive`.
 */
export function meterWindow(input: { tier: NumenTier; inTrial: boolean; trial: TrialWindow; now: Date }): MeterWindow {
  const { tier, inTrial, trial, now } = input;
  if (inTrial && trial.trialStartedAt) {
    return {
      budgetUsd: budgetFor({ tier, inTrial: true }),
      since: trial.trialStartedAt,
      resetsAt: trial.trialEndsAt,
      inTrial: true,
    };
  }
  const week = weekWindow(now);
  const budgetUsd = budgetFor({ tier, inTrial: false });
  const ended = trial.trialEndsAt;
  const since = ended && ended > week.start && ended <= now ? ended : week.start;
  return { budgetUsd, since, resetsAt: budgetUsd > 0 ? week.end : null, inTrial: false };
}

/**
 * 0–100, floored (owner, 2026-12-08): 100 exactly when spend has reached the budget, which is exactly when the
 * next action is refused. Below it the reading never shows 100.
 */
export function percentUsed(spentUsd: number, budgetUsd: number): number {
  if (budgetUsd <= 0 || spentUsd >= budgetUsd) return 100;
  return Math.max(0, Math.min(99, Math.floor((spentUsd / budgetUsd) * 100)));
}

const log = createLogger({ module: "billing.meter" });

/** A user's delivered spend since an instant. The database is its only I/O, so tests swap it. */
export type SpendReader = (userId: string, since: Date) => Promise<number>;

/**
 * Σ usd over the user's DELIVERED rows of this deployment's env since `since`: one aggregate in Postgres
 * (`usage_usd_since`, service_role only). Throws on any error, so the verdict can fail open (spec rule 10).
 */
export async function spentUsd(
  client: SupabaseClient,
  userId: string,
  since: Date,
  env: string = meterEnv(),
): Promise<number> {
  const { data, error } = await client.rpc("usage_usd_since", {
    p_user_id: userId,
    p_since: since.toISOString(),
    p_env: env,
  });
  if (error) throw new Error(`usage_usd_since failed: ${error.message}`);
  const usd = typeof data === "number" ? data : Number(data ?? 0);
  if (!Number.isFinite(usd)) throw new Error(`usage_usd_since returned ${String(data)}`);
  return usd;
}

/**
 * The real reader, through the SERVICE client: usage_costs has no user policy, and dollars never touch a user session.
 * Async so a client that cannot be built (no service key) is a rejected promise, never a throw at the call.
 */
export const readSpentFromLedger: SpendReader = async (userId, since) =>
  spentUsd(createServiceClient() as unknown as SupabaseClient, userId, since);

export interface UsageVerdict {
  /** Whether a refusal actually blocks. The caller decides (anonymous || BILLING_ENFORCE_QUOTA). */
  enforced: boolean;
  /** spent < budget. Cost-blind: an action starts below 100% and is debited when it finishes. */
  allowed: boolean;
  /** 0–100, floored. Never dollars. */
  percentUsed: number;
  resetsAt: Date | null;
  inTrial: boolean;
  tier: NumenTier;
  reason: "allowance" | null;
  /** Where this window's spend counts from. */
  since: Date;
}

/**
 * Can this user start a metered action now? Anonymous /go visitors never reach here: the demo and activation
 * entitlements are decided before the meter (quota.ts), and an anonymous chat turn is never gated.
 */
export async function usageVerdict(
  input: { userId: string; tier: NumenTier; inTrial: boolean; trial: TrialWindow; now: Date; enforced: boolean },
  readSpent: SpendReader = readSpentFromLedger,
): Promise<UsageVerdict> {
  const window = meterWindow(input);
  const base = {
    enforced: input.enforced,
    tier: input.tier,
    inTrial: window.inTrial,
    resetsAt: window.resetsAt,
    since: window.since,
  };
  // No budget (lapsed or never paid): nothing to measure; every metered action reaches the wall (rule 7).
  if (window.budgetUsd <= 0) return { ...base, allowed: false, percentUsed: 100, reason: "allowance" };

  let spent: number;
  try {
    spent = await readSpent(input.userId, window.since);
  } catch (error) {
    // Fail OPEN (rule 10): a broken meter never blocks a paying customer.
    log.error("meter read failed, failing open", { error: error instanceof Error ? error.message : String(error) });
    return { ...base, allowed: true, percentUsed: 0, reason: null };
  }
  const allowed = spent < window.budgetUsd;
  return { ...base, allowed, percentUsed: percentUsed(spent, window.budgetUsd), reason: allowed ? null : "allowance" };
}

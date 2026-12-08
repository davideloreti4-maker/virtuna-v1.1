/**
 * THE WEEKLY METER — a hidden dollar budget per plan, drawn down by what each delivered action really cost
 * (spec docs/superpowers/specs/2026-12-08-usage-meter-design.md §4.5; phase 2).
 *
 * Inert until BILLING_METER=usd: under `credits` (the default) nothing here is called. Users see only a
 * percentage and a reset instant, never dollars, which is why this module is server-only.
 */
import "server-only";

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

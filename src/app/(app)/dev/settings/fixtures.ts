/**
 * /dev/settings' made-up account and plans. Every day is a fixed word ("14 Dec"), not a date read
 * against today's clock, so each state reads the same every day. Names and prices come from `PLANS`,
 * as `planViewOf` writes them. No real ids.
 */
import { getPlan, type PaidPlanId } from "@/lib/pricing";
import type { PlanView } from "@/lib/settings/plan-view";

type Plan = Extract<PlanView, { kind: "plan" }>;

export const DEV_EMAIL = "nia@example.com";

const planOf = (id: PaidPlanId) => {
  const plan = getPlan(id);
  return { kind: "plan" as const, name: plan.name, price: `${plan.price} a month` };
};

/** Creator, renewing 14 Dec, its usage not read (no usage row; the card never shows credits, owner 2026-12-09). */
export const PAID: Plan = { ...planOf("starter"), state: "renews", on: "14 Dec", credits: null };
export const CANCELLED: Plan = { ...PAID, state: "cancelled" };
export const PAST_DUE: Plan = { ...PAID, state: "pastDue" };
/** The $1 trial of Creator: it becomes the plan on 29 Nov. */
export const IN_TRIAL: Plan = { ...PAID, state: "trial", on: "29 Nov" };
export const STUDIO: Plan = { ...planOf("studio"), state: "renews", on: "2 Dec", credits: null };
/**
 * The weekly usage meter (BILLING_METER=usd): Creator at 74% of this week, resetting Monday 14 Dec 00:00 UTC (shown in
 * the viewer's own time); the trial at 40% of its pool, ending Thursday 10 Dec 17:12 UTC; a week at 100%.
 */
export const USAGE: Plan = { ...PAID, credits: null, meter: { percent: 74, resetsAt: "2026-12-14T00:00:00Z", inTrial: false } };
export const USAGE_TRIAL: Plan = { ...IN_TRIAL, credits: null, meter: { percent: 40, resetsAt: "2026-12-10T17:12:00Z", inTrial: true } };
export const USAGE_FULL: Plan = { ...USAGE, meter: { percent: 100, resetsAt: "2026-12-14T00:00:00Z", inTrial: false } };
export const NO_PLAN: PlanView = { kind: "none", trialAvailable: true };
export const NO_PLAN_TRIAL_USED: PlanView = { kind: "none", trialAvailable: false };

/**
 * The wall's words (spec 2026-12-11 §2): which wall a refusal is, what it says, and which door it opens. Pure: the
 * dialog (components/app/reading-limit-dialog.tsx) keeps the behaviour and draws this. Every price and day is
 * pricing's. The server's sentence (`quota.message`) is not shown: the refusal carries every fact the words need,
 * and `reason` is a closed union, so a new reason is a type error here, not a silent wall.
 *
 * The order is the wall's, and it matters:
 *   · in the trial — they paid $1 and their plan starts on its own: a date, never a second purchase;
 *   · no plan, a trial before (it survives cancelling) — the plan at full price;
 *   · no plan, the dollar still theirs — the trial: the /go visitor's three doors (free test used, a skill the
 *     free test never had, the connection's free builds) say what happened; anyone else gets the plain door, and
 *     the creator who just finished onboarding (a calibrated audience on file) is counted as the activation wall;
 *   · a plan's week used — the usage, and the plan above it (none above Studio).
 */
import { localWhen } from "@/lib/billing/local-when";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { PLANS, TRIAL, getPlan, isPaidPlanId, usageVsCreator, type PaidPlanId, type Plan } from "@/lib/pricing";

export type WallKind = "trialSpent" | "trialRequired" | "demoUsed" | "ipCap" | "trialDoor" | "noPlan" | "planSpent";

export interface WallFacts {
  quota: CreditQuotaExceeded;
  /** A trial was started before (it survives cancelling): the $1 door is closed to them. */
  trialUsed: boolean;
  /** A calibrated audience on file: with no plan and no trial, the creator who just finished onboarding. */
  hasAudience: boolean;
  /** The plan picked on the landing; the trial starts on it. */
  pickedPlan: PaidPlanId | null;
  /** For tests; a browser passes none and reads its own. */
  timeZone?: string;
}

/** Settings' usage row, as the wall draws it: "This week" over "Resets Monday 1:00 AM", "100% used" at the right. */
export interface WallUsage {
  label: string;
  when: string | null;
  used: string;
  percent: number;
}

/** The wall's door: the checkout for `plan`, on the $1 trial or at the plan's price. */
export interface WallAction {
  label: string;
  plan: PaidPlanId;
  trial: boolean;
}

export interface WallView {
  kind: WallKind;
  title: string;
  body: string | null;
  usage: WallUsage | null;
  primary: WallAction | null;
  /** "Not now" beside a door, "Close" alone. */
  dismiss: "Not now" | "Close";
  /** The just-activated creator's wall: counted as `activation_wall_shown`. */
  activation: boolean;
}

/** The next plan up from `tier`, or null at the top (Studio) or off-plan. */
function nextPlanUp(tier: string): PaidPlanId | null {
  if (!isPaidPlanId(tier)) return null;
  const next = PLANS[PLANS.findIndex((p) => p.id === tier) + 1];
  return next ? next.id : null;
}

/** "$1 for 3 days, then $49 a month. Cancel anytime." */
const priceLine = (plan: Plan) => `${TRIAL.price} for ${TRIAL.days} days, then ${plan.price} a month. Cancel anytime.`;

const TRIAL_DOOR_BODY = "Every skill, tested on your audience.";

export function wallView({ quota, trialUsed, hasAudience, pickedPlan, timeZone }: WallFacts): WallView {
  const plan = isPaidPlanId(quota.tier) ? getPlan(quota.tier) : null;
  const resetAt = localWhen(quota.resetsAt, timeZone);
  const closeOnly = { usage: null, primary: null, dismiss: "Close" as const, activation: false, body: null };

  if (quota.inTrial) {
    const whose = plan ? `Your ${plan.name} plan` : "Your plan";
    return {
      ...closeOnly,
      kind: "trialSpent",
      title: "You've used your trial's usage",
      body: resetAt ? `${whose} starts ${resetAt}.` : `${whose} starts when the trial ends.`,
    };
  }

  if (!plan) {
    if (trialUsed) {
      const door = getPlan("starter");
      return {
        ...closeOnly,
        kind: "noPlan",
        title: "You don't have a plan",
        body: `${door.name} is ${door.price} a month. Cancel anytime.`,
        primary: { label: `Start ${door.name}`, plan: door.id, trial: false },
        dismiss: "Not now",
      };
    }
    const door = getPlan(pickedPlan ?? "starter");
    const open = { ...closeOnly, primary: { label: `Start for ${TRIAL.price}`, plan: door.id, trial: true }, dismiss: "Not now" as const };
    switch (quota.reason) {
      case "demo_used":
        return {
          ...open,
          kind: "demoUsed",
          title: "That was your free test",
          body: `Start your trial to see the full verdict and use every skill. ${priceLine(door)}`,
        };
      case "trial_required":
        return { ...open, kind: "trialRequired", title: "This needs the trial", body: `${TRIAL_DOOR_BODY} ${priceLine(door)}` };
      case "ip_daily_cap":
        return {
          ...open,
          kind: "ipCap",
          title: "Today's free builds are used",
          body: `Start your trial to build your audience now. ${priceLine(door)}`,
        };
      case "allowance":
        return {
          ...open,
          kind: "trialDoor",
          title: "Start your trial to keep going",
          body: `${TRIAL_DOOR_BODY} ${priceLine(door)}`,
          activation: hasAudience,
        };
    }
  }

  const percent = quota.percentUsed ?? 100;
  const usage = { label: "This week", when: resetAt ? `Resets ${resetAt}` : null, used: `${percent}% used`, percent };
  const up = nextPlanUp(quota.tier);
  if (!up) return { ...closeOnly, kind: "planSpent", title: "You've hit this week's limit", usage };
  const upPlan = getPlan(up);
  return {
    ...closeOnly,
    kind: "planSpent",
    title: "You've hit this week's limit",
    usage,
    body: `${upPlan.name} has ${usageVsCreator(upPlan)}, ${upPlan.price} a month.`,
    primary: { label: `Upgrade to ${upPlan.name}`, plan: up, trial: false },
    dismiss: "Not now",
  };
}

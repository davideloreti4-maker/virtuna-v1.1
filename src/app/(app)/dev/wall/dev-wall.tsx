"use client";

import { WallSurface } from "@/components/app/wall-surface";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { wallView, type WallFacts } from "@/lib/paywall/wall-words";

export type DevWallState =
  | "plan-spent"
  | "pro-spent"
  | "studio-spent"
  | "trial-spent"
  | "trial-door"
  | "trial-door-pro"
  | "demo"
  | "trial-required"
  | "ip-cap"
  | "no-plan-used"
  | "unlocking"
  | "activating";

/** Monday 00:00 UTC, the meter's reset. */
const RESET = "2026-12-14T00:00:00.000Z";
const refusal = (over: Partial<CreditQuotaExceeded>): CreditQuotaExceeded => ({
  message: "",
  tier: "starter",
  inTrial: false,
  reason: "allowance",
  percentUsed: 100,
  resetsAt: RESET,
  ...over,
});
const paidBefore = { trialUsed: true, hasAudience: true, pickedPlan: null };
const newcomer = { trialUsed: false, hasAudience: false, pickedPlan: null };

const FACTS: Record<Exclude<DevWallState, "unlocking" | "activating">, WallFacts> = {
  "plan-spent": { quota: refusal({}), ...paidBefore },
  "pro-spent": { quota: refusal({ tier: "pro" }), ...paidBefore },
  "studio-spent": { quota: refusal({ tier: "studio" }), ...paidBefore },
  "trial-spent": { quota: refusal({ inTrial: true, resetsAt: "2026-12-17T17:12:00.000Z" }), ...paidBefore },
  "trial-door": { quota: refusal({ tier: "free", resetsAt: null }), ...newcomer, hasAudience: true },
  "trial-door-pro": { quota: refusal({ tier: "free", resetsAt: null }), ...newcomer, hasAudience: true, pickedPlan: "pro" },
  demo: { quota: refusal({ tier: "free", reason: "demo_used", resetsAt: null }), ...newcomer },
  "trial-required": { quota: refusal({ tier: "free", reason: "trial_required", resetsAt: null }), ...newcomer },
  "ip-cap": { quota: refusal({ tier: "free", reason: "ip_daily_cap", resetsAt: null }), ...newcomer },
  "no-plan-used": { quota: refusal({ tier: "free", resetsAt: null }), ...paidBefore },
};

const keep = () => {};

export function DevWall({ state }: { state: DevWallState }) {
  if (state === "unlocking" || state === "activating") {
    const unlocking = state === "unlocking";
    return (
      <WallSurface
        open
        onClose={keep}
        title={unlocking ? "Unlocking your trial…" : "Payment received"}
        body={unlocking ? "Payment received. This takes a few seconds." : "Your plan is still activating. Try again in a moment."}
        usage={null}
        primary={null}
        dismiss="Close"
      />
    );
  }
  const view = wallView(FACTS[state]);
  return (
    <WallSurface
      open
      onClose={keep}
      title={view.title}
      body={view.body}
      usage={view.usage}
      dismiss={view.dismiss}
      primary={view.primary && { label: view.primary.label, onClick: keep }}
    />
  );
}

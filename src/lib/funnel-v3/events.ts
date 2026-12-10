import { track } from "@/lib/analytics/funnel-events";

/** Part 1's screens. Part 2 widens this union with its own. */
export type FunnelV3Step = "goal" | "account" | "locked" | "checkout_email" | "checkout_card";

const KEPT = ["goal", "platform", "noAccount", "trialApplied", "notice"] as const;

/** One `funnel_step` per screen shown. Only the named answers travel: never the handle or the email. */
export function trackStep(step: FunnelV3Step, payload: Record<string, unknown> = {}): void {
  const kept: Record<string, unknown> = {};
  for (const k of KEPT) if (payload[k] !== undefined) kept[k] = payload[k];
  track("funnel_step", { step, flow: "v3", ...kept });
}

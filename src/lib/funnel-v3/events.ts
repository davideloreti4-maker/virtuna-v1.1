import { track } from "@/lib/analytics/funnel-events";

/** Part 1's screens, then part 2's first run (spec part 2, "Events"). */
export type FunnelV3Step =
  | "goal"
  | "account"
  | "locked"
  | "checkout_email"
  | "checkout_card"
  | "home_first_run"
  | "trial_ready"
  | "niche_given"
  | "first_test_sent"
  | "first_result_seen"
  | "email_confirmed";

const KEPT = ["goal", "platform", "noAccount", "trialApplied", "notice"] as const;

/** One `funnel_step` per screen shown. Only the named answers travel: never the handle or the email. */
export function trackStep(step: FunnelV3Step, payload: Record<string, unknown> = {}): void {
  const kept: Record<string, unknown> = {};
  for (const k of KEPT) if (payload[k] !== undefined) kept[k] = payload[k];
  track("funnel_step", { step, flow: "v3", ...kept });
}

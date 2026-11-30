/**
 * openPaywall — the one door to the paywall (funnel spec 3.4, 3.5; master plan "Paywall API").
 *
 * PART 2 SHIPS THIS AS A STUB; part 3 replaces the body with the real sheet and the pending-action replay.
 * The stub: a creator with a plan or a running trial gets the action at once (`pending`); one without gets
 * the existing wall (`maven:credit-wall`, the same dialog a server 402 opens) and the action does not run.
 * When the plan cannot be read, the action runs: the server is the authority and answers with its own 402.
 */
import { raiseCreditWall } from "@/lib/billing/credit-wall";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import type { Goal, Platform } from "@/lib/onboarding/answers";
import { isPaidPlanId } from "@/lib/pricing";

import { trialRequiredMessage } from "./words";

export type PaywallReason = CreditQuotaExceeded["reason"];

export interface PaywallContext {
  niche?: string;
  platform?: Platform;
  handle?: string;
  goal?: Goal;
  displayName?: string;
}

export interface OpenPaywallInput {
  reason: PaywallReason;
  context: PaywallContext;
  pending?: () => void | Promise<void>;
}

/** True with a plan or a running trial, false without, null when it cannot be read. */
async function hasPlan(): Promise<boolean | null> {
  try {
    const res = await fetch("/api/subscription");
    if (!res.ok) return null;
    const body = (await res.json()) as { tier?: unknown; isTrial?: unknown };
    return isPaidPlanId(body.tier) || body.isTrial === true;
  } catch {
    return null;
  }
}

export async function openPaywall({ reason, pending }: OpenPaywallInput): Promise<void> {
  if ((await hasPlan()) !== false) {
    await pending?.();
    return;
  }
  raiseCreditWall({ message: trialRequiredMessage(), tier: "free", used: 0, limit: 0, inTrial: false, reason, cost: 0 });
}

"use client";

import { useState, useEffect } from "react";
import { WhopCheckoutEmbed } from "@whop/checkout/react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ANNUAL, getPlan, TRIAL, type BillingCycle, type PaidPlanId } from "@/lib/pricing";
import { track } from "@/lib/analytics/funnel-events";

/**
 * The checkout's answer to a second membership (409 `plan_running`, one membership at a time): a
 * running plan is changed on Whop, never bought twice. A caller may pass its own words for it.
 */
export const PLAN_RUNNING_MESSAGE = "You already have a plan. Change it on Whop.";

/**
 * The checkout's answer when it could not read the buyer's plan (503 `plan_check_failed`: it fails
 * closed before any Whop call). Retryable, so it says so, not the raw status text.
 */
export const PLAN_CHECK_FAILED_MESSAGE = "We couldn't check your plan. Try again in a minute.";

interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  /** Persisted tier id. The dialog shows the plan's PUBLIC name (`starter` → "Creator"). */
  planId: PaidPlanId;
  /**
   * Buy the $1 trial SKU (`TRIAL.days` days) instead of the full-price plan. The API resolves
   * this to a different Whop plan; if that plan isn't configured it falls back to full price, so
   * a buyer is never charged less than what the button promised.
   */
  trial?: boolean;
  /**
   * How the plan is billed: monthly (default) or annual (Creator only, paid at once — the API
   * ignores `trial` for it). Sent in the request.
   */
  billing?: BillingCycle;
  /** The words for a refused second plan (409 `plan_running`); defaults to `PLAN_RUNNING_MESSAGE`. */
  planRunningMessage?: string;
  /**
   * The onboarding funnel's checkout (the sealed drill's $1 wall). Forwarded to the API so
   * any full-page redirect out of the embed lands back on /home — an anonymous visitor has
   * no business on /settings.
   */
  funnel?: boolean;
  /**
   * Copy overrides for the RESOLVED-trial state only. The denied/full-price branches keep
   * their honest defaults — a caller's funnel framing must never dress a full-price charge.
   */
  heading?: string;
  subheading?: string;
  onComplete?: () => void;
}

export function CheckoutModal({
  open,
  onClose,
  planId,
  trial = false,
  billing = "monthly",
  planRunningMessage = PLAN_RUNNING_MESSAGE,
  funnel = false,
  heading,
  subheading,
  onComplete,
}: CheckoutModalProps) {
  const plan = getPlan(planId);
  // The annual plan (Creator only) is paid at once and never has the trial: its own words.
  const annual = billing === "annual";
  const [checkoutConfigId, setCheckoutConfigId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What the server actually RESOLVED — false when the $1 trial was denied (one per
  // account) or its SKU isn't configured. The heading must match the price in the embed,
  // not the price the button hoped for.
  const [trialApplied, setTrialApplied] = useState(trial);

  // Fetch checkout config when modal opens
  useEffect(() => {
    if (!open) return;

    const fetchCheckoutConfig = async () => {
      setLoading(true);
      setError(null);
      setCheckoutConfigId(null);
      setTrialApplied(trial);

      try {
        const res = await fetch("/api/whop/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planId, trial, billing, funnel }),
        });

        if (res.status === 409) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          if (body?.error === "plan_running") {
            setError(planRunningMessage);
            return;
          }
        }

        if (res.status === 503) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          if (body?.error === "plan_check_failed") {
            setError(PLAN_CHECK_FAILED_MESSAGE);
            return;
          }
        }

        if (!res.ok) {
          throw new Error(`Failed to create checkout session: ${res.statusText}`);
        }

        const data = await res.json();
        setCheckoutConfigId(data.checkoutConfigId);
        setTrialApplied(Boolean(data.trialApplied));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load checkout");
      } finally {
        setLoading(false);
      }
    };

    fetchCheckoutConfig();
  }, [open, planId, trial, billing, funnel, planRunningMessage]);

  // Reset state when modal closes
  useEffect(() => {
    if (!open) {
      setCheckoutConfigId(null);
      setLoading(false);
      setError(null);
      setTrialApplied(trial);
    }
  }, [open, trial]);

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      onClose();
    }
  };

  // ── The scoreboard (DESIGN §8) ─────────────────────────────────────────────
  // `checkout_paid` is the one number the whole funnel is judged on, and until
  // 2026-08-04 it had never been emitted: the spine existed, but its only call
  // sites were in the walkthrough §0b retired. It is recorded HERE, at the one
  // component every purchase passes through, rather than at each of the callers
  // — a caller that forgets is a conversion that never happened, as far as the
  // funnel can tell.
  useEffect(() => {
    if (open) track("checkout_open", { planId, trial });
  }, [open, planId, trial]);

  const handleComplete = () => {
    track("checkout_paid", { planId, trial: trialApplied, funnel });
    onComplete?.();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="lg" className="p-0 overflow-hidden">
        <DialogHeader className="p-6 pb-4">
          <DialogTitle>
            {annual
              ? `Start ${plan.name} yearly`
              : trialApplied
              ? (heading ?? `Start ${plan.name} for ${TRIAL.price}`)
              : trial
                ? `Get ${plan.name}`
                : `Upgrade to ${plan.name}`}
          </DialogTitle>
          <DialogDescription>
            {annual
              ? `${ANNUAL.label}, billed once. Cancel any time on Whop.`
              : trialApplied
              ? (subheading ??
                `${TRIAL.price} for ${TRIAL.days} days, then ${plan.price}${plan.priceSuffix}. Cancel anytime.`)
              : trial
                ? `Your account has already used its $1 trial — ${plan.name} is ${plan.price}${plan.priceSuffix}.`
                : `Complete your payment to unlock ${plan.name}.`}
          </DialogDescription>
        </DialogHeader>
        <div className="px-6 pb-6">
          {loading && (
            <div className="flex items-center justify-center py-12">
              <div className="text-sm text-zinc-400">Loading checkout...</div>
            </div>
          )}
          {error && (
            <div className="text-sm text-red-400 py-4">{error}</div>
          )}
          {checkoutConfigId && (
            <WhopCheckoutEmbed
              sessionId={checkoutConfigId}
              theme="dark"
              skipRedirect
              onComplete={handleComplete}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import { CreditCard, ExternalLink, Calendar, Check } from "lucide-react";
import { CheckoutModal } from "@/components/app/checkout-modal";
import { Button } from "@/components/ui";
import { useSubscription } from "@/hooks/use-subscription";
import { PLANS, TRIAL, getPlan, isPaidPlanId, usageLabel, type PaidPlanId } from "@/lib/pricing";
import type { NumenTier } from "@/lib/whop/config";

/**
 * BILLING — the plan, and the plans to choose from (the old look; the new look's Settings is
 * components/settings-next).
 *
 * Everything here reads from src/lib/pricing.ts. The old hardcoded grid had drifted badly: it
 * listed a "Free" plan that does not exist, omitted Studio entirely, and sold the plans on
 * generic copy ("Enhanced features for growing creators") rather than the meter they are
 * actually priced on.
 */

// The tier chip. `starter` is SOLD AS "Creator" — never print a tier id (see pricing.ts).
const TIER_LABELS: Record<NumenTier, string> = {
  free: "No plan",
  starter: "Creator",
  pro: "Pro",
  studio: "Studio",
};

// Status is genuine semantic state → score-zone tokens. Plans stay neutral (the dosage rule:
// no brand colour per tier).
const STATUS_COLORS: Record<string, string> = {
  active: "text-success bg-success/10",
  cancelled: "text-warning bg-warning/10",
  expired: "text-error bg-error/10",
  past_due: "text-error bg-error/10",
};

const CARD = "rounded-lg border border-white/[0.06] p-6";
const CARD_STYLE = {
  backgroundColor: "var(--color-charcoal-composer)",
  boxShadow: "rgba(255,255,255,0.05) 0 1px 0 0 inset",
} as const;

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function BillingSection() {
  const {
    tier,
    status,
    isTrial,
    trialUsed,
    currentPeriodEnd,
    whopConnected,
    cancelAtPeriodEnd,
    isLoading,
    refetch,
  } = useSubscription();
  const [checkoutPlan, setCheckoutPlan] = useState<PaidPlanId | null>(null);

  if (isLoading) {
    return (
      <div className="space-y-8">
        <div>
          <h2 className="text-lg font-medium text-foreground">Billing</h2>
          <p className="mt-1 text-sm text-foreground-secondary">Loading subscription details…</p>
        </div>
        <div className="h-32 animate-pulse rounded-lg bg-white/[0.05]" />
      </div>
    );
  }

  const plan = isPaidPlanId(tier) ? getPlan(tier) : null;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-lg font-medium text-foreground">Billing</h2>
        <p className="mt-1 text-sm text-foreground-secondary">
          Your plan, and its usage.
        </p>
      </div>

      {/* Current plan */}
      <div className={CARD} style={CARD_STYLE}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <CreditCard className="h-5 w-5 text-foreground-muted" />
              <span className="text-sm text-foreground-secondary">Current plan</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <h3 className="text-2xl font-semibold text-foreground">{TIER_LABELS[tier]}</h3>
              {plan && (
                <span className="text-sm text-foreground-muted">
                  {plan.price}
                  {plan.priceSuffix}
                </span>
              )}
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                  STATUS_COLORS[status] ?? STATUS_COLORS.active
                }`}
              >
                {status === "past_due"
                  ? "Past due"
                  : status.charAt(0).toUpperCase() + status.slice(1)}
              </span>
              {isTrial && (
                <span className="rounded-full bg-[var(--color-charcoal-chip)] px-2.5 py-1 text-xs font-medium text-foreground-secondary">
                  {TRIAL.badge}
                </span>
              )}
            </div>
            {cancelAtPeriodEnd && (
              <p className="mt-2 text-sm text-warning">
                Your plan ends at the end of the current period.
              </p>
            )}
            {/* `free` covers two different customers: one who never subscribed, and one who
                trialled, converted and cancelled. Only the first still has a dollar coming. */}
            {tier === "free" && !trialUsed && (
              <p className="mt-2 text-sm text-foreground-secondary">
                Start any plan for {TRIAL.price} for {TRIAL.days} days.
              </p>
            )}
          </div>
          {whopConnected && (
            <Button variant="secondary" asChild>
              <a href="https://whop.com/hub/memberships" target="_blank" rel="noopener noreferrer">
                Manage on Whop
                <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          )}
        </div>
      </div>

      {/* Plans — the meter is the headline, because it is what they are buying. */}
      <div className={CARD} style={CARD_STYLE}>
        <h3 className="mb-4 text-sm font-medium text-foreground">
          {tier === "free" ? "Choose a plan" : "Plans"}
        </h3>
        <div className="grid gap-4 sm:grid-cols-3">
          {PLANS.map((p) => {
            const isCurrent = p.id === tier;
            return (
              <div
                key={p.id}
                className={`flex flex-col rounded-lg border p-4 ${
                  isCurrent ? "border-border-hover bg-white/[0.02]" : "border-white/[0.06]"
                }`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span
                    className={`text-sm font-medium ${
                      isCurrent ? "text-foreground" : "text-foreground-secondary"
                    }`}
                  >
                    {p.name}
                  </span>
                  {isCurrent && <Check className="h-4 w-4 text-success" />}
                </div>
                <p className="text-sm text-foreground">
                  {p.price}
                  <span className="text-foreground-muted">{p.priceSuffix}</span>
                </p>
                <p className="mt-1 text-xs text-foreground-muted">{usageLabel(p)}</p>
                {!isCurrent && (
                  <Button
                    type="button"
                    variant={p.highlighted ? "primary" : "secondary"}
                    size="sm"
                    className="mt-4 w-full"
                    onClick={() => setCheckoutPlan(p.id)}
                  >
                    {tier === "free"
                      ? trialUsed
                        ? `Upgrade · ${p.price}/month`
                        : `Start for ${TRIAL.price}`
                      : `Switch to ${p.name}`}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Next billing date */}
      {currentPeriodEnd && (
        <div className={CARD} style={CARD_STYLE}>
          <div className="flex items-center gap-3">
            <Calendar className="h-5 w-5 text-foreground-muted" />
            <span className="text-sm font-medium text-foreground">Next billing date</span>
          </div>
          <p className="mt-2 text-lg text-foreground-secondary">{formatDate(currentPeriodEnd)}</p>
        </div>
      )}

      {checkoutPlan && (
        <CheckoutModal
          open={!!checkoutPlan}
          onClose={() => setCheckoutPlan(null)}
          planId={checkoutPlan}
          // Everyone without a plan comes in through the $1 trial — it is the only door.
          // Unless they have already walked through it once: one trial per account, and
          // asking for a second one just makes the dialog correct itself a beat later.
          trial={tier === "free" && !trialUsed}
          onComplete={() => {
            setCheckoutPlan(null);
            void refetch();
          }}
        />
      )}
    </div>
  );
}

"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Button, Spinner } from "@/components/ui";
import { FadeIn } from "@/components/motion";
import { Check, X } from "@phosphor-icons/react";
import { CheckoutModal } from "@/components/app/checkout-modal";
import { createClient } from "@/lib/supabase/client";
import { useSubscription } from "@/hooks/use-subscription";
import { hasAccessToTier } from "@/lib/whop/config";
import { OFFERED_PLANS, TRIAL, getPlan, creditsLabel, type PaidPlanId } from "@/lib/pricing";

/**
 * The /pricing page. Owner-locked 2026-07-13, Studio taken off sale 2026-11-26: two paid
 * plans — Creator $49 · Pro $99 (best value) — every one of them startable for $1 for 7 days.
 * There is no free plan: the $1 trial is the way in. The cards and the table list
 * `OFFERED_PLANS`; Studio stays in `PLANS` for the customers who already have it.
 *
 * Prices, names, the meter and the bullets all come from the pricing SSOT
 * (`src/lib/pricing.ts`). Nothing on this page hardcodes a number — change the SSOT and
 * the page, the landing teaser, the checkout dialog and the quota check all move together.
 *
 * Tier ids (`starter`) are persisted and never displayed; `plan.name` ("Creator") is.
 *
 * ⚠️ ONE TRIAL PER ACCOUNT, and this page has to say so BEFORE the click. `/api/whop/checkout`
 * has always refused a second $1 trial; this page used to promise one anyway, so a returning
 * customer read "Start for $1" and met $99 in the embed. Everything trial-flavoured here —
 * the CTA, the microcopy, the subhead — is gated on `trialUsed` for that reason. It is not a
 * copy preference; an offer you will not honour is the shape a chargeback takes.
 *
 * A RUNNING plan (a paid tier that is active or past due, or a $1 trial) is changed on Whop, not
 * here: `/api/whop/checkout` answers 409 to a second checkout. So every other card shows a
 * "Change plan on Whop" link instead of a checkout button; the current plan keeps "Current plan".
 */

const WHOP_MEMBERSHIPS = "https://whop.com/hub/memberships";
const CHANGE_ON_WHOP = "Change plan on Whop";

/** The plans this page sells (Creator, Pro). */
type OfferedPlanId = Exclude<PaidPlanId, "studio">;

interface PricingFeature {
  name: string;
  /** Per-plan cell: `true`/`false` for a tick/cross, or a string for a value. */
  values: Record<OfferedPlanId, boolean | string>;
}

/** The meter cell: "500" / "1,500" / "Unlimited" — the row label carries the unit. */
function creditsCell(planId: PaidPlanId): string {
  const credits = getPlan(planId).creditsPerMonth;
  return credits === null ? "Unlimited" : credits.toLocaleString("en-US");
}

const features: PricingFeature[] = [
  {
    // The meter, first — it is what the plans are actually sold on.
    name: "Credits a month",
    values: {
      starter: creditsCell("starter"),
      pro: creditsCell("pro"),
    },
  },
  {
    name: "Virality score + the why",
    values: { starter: true, pro: true },
  },
  {
    name: "Retention curve — where viewers drop",
    values: { starter: true, pro: true },
  },
  {
    name: "Your room reacts",
    values: { starter: "10 personas", pro: "10 personas" },
  },
  {
    name: "Population depth",
    values: { starter: false, pro: "1,000 viewers" },
  },
  {
    name: "Seats",
    values: { starter: "1", pro: "1" },
  },
  {
    name: "Support",
    values: { starter: "Standard", pro: "Priority" },
  },
];

function FeatureValue({ value }: { value: boolean | string }) {
  if (value === true) {
    return <Check size={18} weight="bold" className="text-foreground-secondary mx-auto" />;
  }
  if (value === false) {
    return <X size={18} weight="bold" className="text-foreground-muted/50 mx-auto" />;
  }
  return <span className="text-sm text-foreground">{value}</span>;
}

export function PricingSection() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [checkoutPlan, setCheckoutPlan] = useState<PaidPlanId | null>(null);
  const [checkoutSuccess, setCheckoutSuccess] = useState<PaidPlanId | null>(null);
  const { tier, status, isTrial, trialUsed, pollForTierChange, isPolling } = useSubscription();
  // The billing section's predicate, plus the trial: a plan that runs is changed on Whop.
  const planRuns = isTrial || (tier !== "free" && (status === "active" || status === "past_due"));

  // Only a signed-in account HAS a trial history. A signed-out visitor is offered the dollar
  // because, as far as anything on this page can know, it is still theirs to take.
  const trialAvailable = !(isAuthenticated && trialUsed);

  useEffect(() => {
    const checkAuth = async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setIsAuthenticated(true);
    };
    checkAuth();
  }, []);

  function renderCTA(planTier: PaidPlanId) {
    const plan = getPlan(planTier);
    const variant = plan.highlighted ? "primary" : "secondary";

    // Signed out → signup owns the hand-off; carry the plan so the flow can resume it.
    if (!isAuthenticated) {
      return (
        <Button variant={variant} size="lg" className="w-full" asChild>
          <Link href={`/signup?plan=${planTier}`}>Start for {TRIAL.price}</Link>
        </Button>
      );
    }

    // A plan runs → the current one says so; every other plan is changed on Whop (a second
    // checkout would be refused with 409).
    if (planRuns) {
      if (tier === planTier) {
        return (
          <Button variant={variant} size="lg" className="w-full" disabled>
            Current plan
          </Button>
        );
      }
      return (
        <Button variant="secondary" size="lg" className="w-full" asChild>
          <a
            href={WHOP_MEMBERSHIPS}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${CHANGE_ON_WHOP}, opens Whop in a new tab`}
          >
            {CHANGE_ON_WHOP}
          </a>
        </Button>
      );
    }

    // Already on this tier (or above it) → nothing to sell.
    if (hasAccessToTier(tier, planTier)) {
      return (
        <Button variant={variant} size="lg" className="w-full" disabled>
          {tier === planTier ? "Current plan" : "Included"}
        </Button>
      );
    }

    // Signed in, not on this plan. The $1 is offered only if this account can still have it —
    // otherwise the button names the price that will actually be charged.
    return (
      <Button
        variant={variant}
        size="lg"
        className="w-full"
        onClick={() => setCheckoutPlan(planTier)}
      >
        {trialAvailable
          ? `Start for ${TRIAL.price}`
          : `Upgrade · ${plan.price}/month`}
      </Button>
    );
  }

  return (
    <section className="py-24">
      <div className="mx-auto max-w-4xl px-6">
        {/* Header */}
        <FadeIn>
          <div className="text-center mb-16">
            <h1 className="text-[36px] sm:text-[44px] md:text-[52px] leading-[1.1] font-normal text-foreground">
              Simple, transparent pricing
            </h1>
            <p className="mt-4 text-lg text-foreground-secondary max-w-xl mx-auto">
              {trialAvailable ? (
                <>
                  Every plan starts at {TRIAL.price} for {TRIAL.days} days — {TRIAL.credits}{" "}
                  credits to judge it on your own videos. Cancel before it renews and
                  you&apos;ve spent a dollar.
                </>
              ) : (
                <>
                  You&apos;ve already used your {TRIAL.price} trial — one per account. Pick a
                  plan below at its monthly price, and cancel anytime.
                </>
              )}
            </p>
          </div>
        </FadeIn>

        {/* Post-checkout feedback */}
        {isPolling && (
          <div className="mb-8 flex items-center justify-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
            <Spinner size="sm" className="text-foreground-secondary" />
            <span className="text-sm text-foreground-secondary">Confirming your subscription...</span>
          </div>
        )}
        {checkoutSuccess && !isPolling && (
          <div className="mb-8 flex items-center justify-center gap-2 rounded-xl border border-success/20 bg-success/5 px-4 py-3">
            <Check size={18} className="text-success" />
            <span className="text-sm text-foreground">
              Welcome to {getPlan(checkoutSuccess).name}! Your plan is now active.
            </span>
          </div>
        )}

        {/* The plans for sale */}
        <FadeIn delay={0.1}>
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 mb-16">
            {OFFERED_PLANS.map((plan) => (
              <div
                key={plan.id}
                className={
                  plan.highlighted
                    ? "relative rounded-[12px] border border-border-hover/30 p-8"
                    : "rounded-[12px] border border-white/[0.06] p-8"
                }
                style={{
                  boxShadow: "rgba(255, 255, 255, 0.05) 0px 1px 0px 0px inset",
                }}
              >
                {plan.badge && (
                  <div className="absolute -top-3 left-8">
                    <span className="rounded-full bg-action px-3 py-1 text-xs font-medium text-action-foreground">
                      {plan.badge}
                    </span>
                  </div>
                )}
                <div className="mb-8">
                  <h3 className="text-lg font-medium text-foreground">{plan.name}</h3>
                  <p className="mt-1 text-sm text-foreground-muted">{plan.tagline}</p>
                  <div className="mt-6 flex items-baseline gap-1">
                    <span className="text-[48px] font-normal text-foreground">
                      {plan.price}
                    </span>
                    <span className="text-foreground-muted">/month</span>
                  </div>
                  {/* The meter, stated on the card — not buried in the table. */}
                  <p className="mt-2 text-sm text-foreground-secondary">
                    {creditsLabel(plan)}
                  </p>
                </div>
                {renderCTA(plan.id)}
                <p className="mt-3 text-center text-xs text-foreground-muted">
                  {/* The meter is already stated above the CTA — don't repeat it here. */}
                  {trialAvailable
                    ? TRIAL.microcopy
                    : `${plan.price}${plan.priceSuffix}, billed monthly — cancel anytime`}
                </p>
              </div>
            ))}
          </div>
        </FadeIn>

        {/* Comparison table */}
        <FadeIn delay={0.2}>
          <div className="rounded-[12px] border border-white/[0.06] overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="border-b border-white/[0.06]">
                  <th className="py-4 px-6 text-left text-sm font-medium text-foreground-muted">
                    Feature
                  </th>
                  {OFFERED_PLANS.map((plan) => (
                    <th
                      key={plan.id}
                      className={
                        plan.highlighted
                          ? "py-4 px-6 text-center text-sm font-medium text-foreground w-36"
                          : "py-4 px-6 text-center text-sm font-medium text-foreground-secondary w-36"
                      }
                    >
                      {plan.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {features.map((feature, index) => (
                  <tr
                    key={feature.name}
                    className={
                      index < features.length - 1
                        ? "border-b border-white/[0.06]"
                        : ""
                    }
                  >
                    <td className="py-4 px-6 text-sm text-foreground">
                      {feature.name}
                    </td>
                    {OFFERED_PLANS.map((plan) => (
                      <td key={plan.id} className="py-4 px-6 text-center">
                        <FeatureValue value={feature.values[plan.id as OfferedPlanId]} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </FadeIn>
      </div>

      {checkoutPlan && (
        <CheckoutModal
          open={!!checkoutPlan}
          onClose={() => setCheckoutPlan(null)}
          planId={checkoutPlan}
          // Every plan is sold as the $1 / 7-day trial that converts into it — but only to an
          // account that still has its trial. Asking for one the server will refuse makes the
          // dialog open on the wrong heading and correct itself a beat later.
          trial={trialAvailable}
          onComplete={async () => {
            const plan = checkoutPlan;
            setCheckoutPlan(null);
            if (plan) {
              const newTier = await pollForTierChange(tier);
              if (newTier !== tier) {
                setCheckoutSuccess(plan);
                setTimeout(() => setCheckoutSuccess(null), 5000);
              }
            }
          }}
        />
      )}
    </section>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";

import { CheckoutModal } from "@/components/app/checkout-modal";
import { useSubscription } from "@/hooks/use-subscription";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { PLANS, TRIAL, getPlan, isPaidPlanId, creditsLabel, usageVsCreator, type PaidPlanId } from "@/lib/pricing";
import { localWhen } from "@/lib/billing/local-when";
import { useCalibratedAudience } from "@/hooks/use-calibrated-audience";
import { track } from "@/lib/analytics/funnel-events";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { paywallClosed, paywallPaid } from "@/lib/paywall/open";
import { clearPickedPlan, readPickedPlan } from "@/lib/paywall/picked-plan";
import { trialOfferMessage } from "@/lib/paywall/words";

/**
 * THE WALL — what a customer sees when their credits are spent.
 *
 * This is the only moment in the product where we take something away, so it is the moment to
 * be precise and generous instead of cryptic. Before this existed, the 402 came back through
 * the stream hook as `new Error(err.error)` and the user read the string
 * `credit_quota_exceeded` in a failure line — indistinguishable from the engine crashing.
 *
 * Six walls, six honest next steps — and they are NOT the same:
 *
 *   · TRIAL SPENT — they have paid us $1 and their plan is about to start. Pushing a second
 *     purchase here would be a way to double-charge a customer who already bought. So the
 *     answer is a date, not a checkout.
 *   · FREE TEST USED (/go, anonymous) — they have had the one run the demo gives. The $1 door,
 *     and the verdict on the run they are looking at is what it opens.
 *   · NEEDS THE TRIAL (/go, anonymous) — they tapped a skill the demo never included. Their
 *     free Test may still be untouched, so this wall must not claim they spent it.
 *   · JUST ACTIVATED — they finished onboarding, spent the one free card the activation
 *     entitlement gives, and are standing at the wall holding a calibrated audience. See below.
 *   · NO PLAN — the $1 trial is the only door in. Offer it.
 *   · PLAN SPENT — offer the next plan up, and say when the current one resets, because
 *     "wait until the 16th" is a perfectly good answer that costs them nothing.
 *   · FAIR-USE (Studio) — there is nothing above them to sell. The answer is a time
 *     (midnight UTC), full stop.
 *
 * ── Why JUST ACTIVATED is its own wall ──────────────────────────────────────────────────────
 * It is the highest-intent moment the product has, and it was being served the most generic
 * copy in the file. A creator who has just spent ~135 seconds watching us read their account,
 * seen ten personas built from it, and read one card written for one of those people, was told:
 * "You don't have a plan yet." That sentence is about US. Everything they have done for the
 * last three minutes is about THEM.
 *
 * Subscription-app paywall research is unusually consistent on this point: surfacing the user's
 * own stated goal in the paywall headline converts meaningfully better than a generic benefits
 * list, and the onboarding paywall — reached at peak motivation, right after setup — carries
 * roughly half of all trial starts. This product has something better than a stated goal: it
 * has ten personas it derived from their real account. So the wall quotes those back.
 *
 * Identified WITHOUT a new reason code, deliberately. The activation entitlement falls through
 * to the ordinary free-tier allowance once spent (lib/billing/quota.ts), which is the right
 * behaviour — an entitlement that no longer applies should be invisible, not a second refusal
 * vocabulary. So the wall recognises the PERSON instead: free tier, no trial history, and a
 * calibrated audience on file. Nobody else can be in that state.
 *
 * ── After the payment ───────────────────────────────────────────────────────────────────────
 * A wall `openPaywall` raised keeps the action its creator asked for (Test on my viewers, Remix).
 * Once its checkout is paid the wall stays, says it is unlocking, and `paywallPaid` runs that action
 * when the plan shows (it arrives by webhook). A server 402's wall keeps nothing and closes at once.
 */

interface ReadingLimitDialogProps {
  quota: CreditQuotaExceeded;
  open: boolean;
  onClose: () => void;
  /** When the allowance resets — the renewal date, or the day a trial converts. */
  renewsAt?: string | null;
}

/** The next plan up from `tier`, or null at the top (Studio) / off-plan. */
function nextPlanUp(tier: string): PaidPlanId | null {
  if (!isPaidPlanId(tier)) return null;
  const i = PLANS.findIndex((p) => p.id === tier);
  const next = PLANS[i + 1];
  return next ? next.id : null;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-US", { month: "long", day: "numeric" });
}

/**
 * After `checkout_paid`, for a wall that keeps an action: the plan arrives by webhook, so the wall says it is
 * waiting for it, and says so plainly when it has not landed in time (the action is then not run).
 */
const UNLOCKING_TRIAL = "Unlocking your trial…";
const UNLOCKING_PLAN = "Unlocking your plan…";
const UNLOCKING = "Payment received. This takes a few seconds.";
const PAID = "Payment received";
const STILL_ACTIVATING = "Your plan is still activating. Try again in a moment.";

export function ReadingLimitDialog({ quota, open, onClose, renewsAt }: ReadingLimitDialogProps) {
  const [checkoutPlan, setCheckoutPlan] = useState<PaidPlanId | null>(null);
  const walled = useRef(false);
  // The plan picked on the landing (a plan card's button), read once as the wall mounts: the trial starts on it.
  // Its yearly flag is not honoured: the checkout has no yearly billing until PR #589, so the plan is monthly.
  const [picked] = useState(() => readPickedPlan(browserStorage("local")));
  // Set once a wall that keeps an action (`openPaywall`'s) is paid: the wait for the plan, shown where the wall
  // was, then the plain news when the plan did not land in time. For that wall only.
  const [paid, setPaid] = useState<{ wall: CreditQuotaExceeded; state: "unlocking" | "activating" } | null>(null);
  // The NO PLAN wall is reached by two different people: someone who never subscribed, and
  // someone who trialled, converted and cancelled (cancellation returns tier `free` but
  // `trial_used_at` survives it, by design). Only the first is still owed a dollar.
  // This component is dynamically imported and rendered only once a 402 has landed, so the
  // fetch costs nothing until a customer is actually standing at the wall.
  const { trialUsed } = useSubscription();
  // Only read for the personalised branch below; the dialog is dynamically imported and mounts
  // only after a 402, so this fetch costs nothing until someone is actually at the wall.
  const { audience: calibrated } = useCalibratedAudience();

  const plan = isPaidPlanId(quota.tier) ? getPlan(quota.tier) : null;
  const fairUse = quota.reason === "fair_use";
  // The /go funnel visitor who just spent the anonymous demo pool. They are tier `free` with
  // no plan, so without this they fell into the no-plan branch and the dialog opened with
  // "You don't have a plan yet" — a sentence that contradicts its own body ("That was your
  // free test…") and answers a question nobody asked, on a page that spent its whole length
  // promising "free · no account". State what actually happened instead.
  const demo = quota.reason === "demo_used";
  // The same visitor, one step earlier: they tapped something the free demo never included, and
  // their free Test may still be sitting untouched. "That's your free test used" would be false
  // here, and "You don't have a plan yet" answers a question nobody asked — name the situation.
  const trialRequired = quota.reason === "trial_required";
  // No upsell inside a trial (they already paid) and none at the fair-use ceiling (there is
  // nothing above Studio) — those two walls end in a date, never a checkout.
  const upgrade = quota.inTrial || fairUse ? null : nextPlanUp(quota.tier);
  const noPlan = !plan;
  // The weekly usage meter's 402 (BILLING_METER=usd) carries a percentage and its own reset instant, never a credit
  // count: its words say "this week" and "usage", read the reset from the refusal, in the viewer's time. The credit
  // meter's 402 keeps the credit words until phase 4 deletes that meter.
  const meter = quota.percentUsed !== undefined;
  const resetAt = meter ? localWhen(quota.resetsAt) : null;

  // JUST ACTIVATED — the creator who finished onboarding and spent their one free card: a
  // calibrated audience they own, no plan, and no trial history.
  //
  // ⚠️ `!demo && !trialRequired` is load-bearing. The comment here used to claim anonymous /go
  // visitors were "excluded by construction … and have no calibrated audience at all". They are
  // not: middleware exempts anonymous users from the /welcome redirect but does not block them,
  // and both `/welcome` and `/audience/new` render for an anonymous session while
  // `/api/audiences/calibrate` and `/api/audiences` admit them on a bare `getUser()`. So an
  // anonymous visitor CAN own a calibrated audience — and then tier `free` made `noPlan` true
  // and this predicate fired underneath a `demo_used` verdict.
  //
  // The title already ordered `demo`/`trialRequired` above this branch; the description and the
  // CTA did not, so the wall contradicted itself — "That's your free test used" over a body
  // about a card written for their room, and a "Write for all 10 — $1" button. Measured live.
  // Ordering the FACT here keeps all three in agreement instead of only the heading.
  // The funnel's per-IP cap (`ip_daily_cap`, PAY_FIRST_REFUSAL) is a connection's daily limit, not a spent free card:
  // never the activation wall, and never counted as `activation_wall_shown`.
  const justActivated =
    noPlan &&
    !trialUsed &&
    !quota.inTrial &&
    !fairUse &&
    !demo &&
    !trialRequired &&
    quota.reason !== "ip_daily_cap" &&
    Boolean(calibrated);
  const personaCount = calibrated?.personas?.length ?? 0;
  const audienceName = calibrated?.name ?? null;

  // THE NO-PLAN DOOR. With the dollar still theirs it starts the trial, on the plan picked on the landing when
  // there is one; without (trial used) it is the full-price plan, as before. Every word about that plan below
  // (its price after the trial, its name in the checkout) is read off this.
  const trialOffered = noPlan && !trialUsed;
  const doorPlan = getPlan(trialOffered ? (picked?.plan ?? "starter") : "starter");
  // What the dollar buys, in place of the server's sentence, on a `trial_required` wall that can offer the
  // trial. Read off the reason, not `trialRequired` above: whichever wall the reason is drawn as, a creator who
  // asked for a Test is told what the trial tests.
  const trialOffer = trialOffered && quota.reason === "trial_required" ? trialOfferMessage(doorPlan) : null;

  // §8's `activation_wall_shown` — the beat between the free card and `checkout_paid`. Fired
  // once per mount and only for the personalised branch, so the ratio it feeds
  // (first_card_shown → activation_wall_shown → checkout_paid) measures this wall specifically
  // rather than every 402 in the product.
  useEffect(() => {
    if (!open || !justActivated || walled.current) return;
    walled.current = true;
    track("activation_wall_shown", { personaCount });
  }, [open, justActivated, personaCount]);

  // The title states the SITUATION; the server's message states the ACTION. Keep them distinct —
  // the no-plan title used to be the server's sentence verbatim, so the dialog said
  // "Start a plan to run a Reading" twice, as its own heading and its own body.
  const title = quota.inTrial
    ? meter
      ? "You've used your trial's usage"
      : "Your trial credits are spent"
    : fairUse
      ? "That's today's fair-use ceiling"
      : trialRequired
        ? "That one needs the trial"
        : demo
          ? "That's your free test used"
          : justActivated
            ? // Their audience, their numbers. "9 more people" is literally true — the card
              // they just read was written for one of the ten, and the other nine are sitting
              // there uncalibrated-for. It also answers "what do I get" with something they
              // have already seen working, rather than with a feature list.
              personaCount > 1
              ? `${personaCount - 1} more people to write for`
              : "Your audience is ready"
            : noPlan
              ? "You don't have a plan yet"
              : meter
                ? "You've hit this week's limit"
                : "You're out of credits";

  // The wall leaves the screen and its action has not run: the action it kept (`openPaywall`'s) is dropped.
  const close = () => {
    paywallClosed(quota);
    onClose();
  };

  // `checkout_paid`. The pick has been bought, so it is cleared. A wall that keeps no action (a server 402's)
  // closes, as before. One that does stays up for the wait: the plan arrives by webhook after the payment, and
  // `paywallPaid` closes the wall and runs the action once it shows, or reports that it did not in time.
  const onPaid = () => {
    setCheckoutPlan(null);
    if (trialOffered) clearPickedPlan(browserStorage("local"));
    const landing = paywallPaid(quota, onClose);
    if (!landing) {
      onClose();
      return;
    }
    setPaid({ wall: quota, state: "unlocking" });
    // No catch: a throw from the action is the action's, and surfaces as it does when it runs without a wall.
    void landing.then((outcome) => {
      if (outcome === "activating") setPaid({ wall: quota, state: "activating" });
    });
  };

  // PAID, THE PLAN ON ITS WAY — the same dialog, so the wall is never a blank screen between the payment and
  // the action. Closing it here drops the action; the creator can ask again.
  if (paid?.wall === quota) {
    const unlocking = paid.state === "unlocking";
    return (
      <Dialog open={open} onOpenChange={(isOpen) => !isOpen && close()}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{unlocking ? (trialOffered ? UNLOCKING_TRIAL : UNLOCKING_PLAN) : PAID}</DialogTitle>
            <DialogDescription aria-live="polite">{unlocking ? UNLOCKING : STILL_ACTIVATING}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" onClick={close}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(isOpen) => !isOpen && close()}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {/* The server writes this copy, where the tier and the window are known — EXCEPT on
                the activation wall, where the server knows the quota but not the audience, and
                the audience is the whole point. The server's sentence there is the generic
                "start a plan" line, which is what this wall exists to stop saying. And on the
                trial's wall (`trialOffer`): what the dollar buys names the plan picked on the
                landing, which the server does not know. */}
            <DialogDescription aria-live="polite">
              {justActivated ? (
                <>
                  That card was written for one of the {personaCount || "ten"} people
                  {audienceName ? ` in ${audienceName}’s room` : " in your room"}. The trial opens
                  the rest — every skill, tested against all of them.
                </>
              ) : (
                trialOffer ?? quota.message
              )}
            </DialogDescription>
          </DialogHeader>

          {/* px-6 to sit on DialogHeader's own p-6 gutter — without it these lines run to the
              dialog's edge while the description above them stays inset. */}
          {meter && (resetAt || upgrade) && (
            <div className="space-y-1 px-6 text-sm text-foreground-secondary">
              {resetAt && (
                <p>{quota.inTrial ? <>Your {plan ? plan.name : "plan"} plan starts {resetAt}.</> : <>Resets {resetAt}.</>}</p>
              )}
              {upgrade && (
                <p>
                  {getPlan(upgrade).name} gives you {usageVsCreator(getPlan(upgrade))} for {getPlan(upgrade).price}
                  {getPlan(upgrade).priceSuffix}.
                </p>
              )}
            </div>
          )}
          {!meter && ((renewsAt && !fairUse) || upgrade) && (
            <div className="space-y-1 px-6 text-sm text-foreground-secondary">
              {/* The fair-use wall resets at midnight UTC (the server's message says so) —
                  the billing renewal date would be the WRONG date to show next to it. */}
              {renewsAt && !fairUse && (
                <p>
                  {quota.inTrial ? (
                    <>
                      Your {plan ? plan.name : "plan"} allowance starts {formatDate(renewsAt)}.
                    </>
                  ) : (
                    <>Your credits reset {formatDate(renewsAt)}.</>
                  )}
                </p>
              )}

              {upgrade && (
                <p>
                  {getPlan(upgrade).name} gives you {creditsLabel(getPlan(upgrade))} for{" "}
                  {getPlan(upgrade).price}
                  {getPlan(upgrade).priceSuffix}.
                </p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="secondary" onClick={close}>
              {/* Not "Cancel": nothing is being cancelled — they are going back to the app. */}
              Close
            </Button>

            {noPlan && (
              <Button variant="primary" onClick={() => setCheckoutPlan(doorPlan.id)}>
                {trialUsed
                  ? `Upgrade · ${doorPlan.price}/month`
                  : justActivated
                    ? // Benefit-led, not mechanism-led. "Start for $1" names what they pay;
                      // this names what they get, which is the thing they just watched work.
                      `Write for all ${personaCount || 10} — ${TRIAL.price}`
                    : `Start for ${TRIAL.price}`}
              </Button>
            )}

            {upgrade && (
              <Button variant="primary" onClick={() => setCheckoutPlan(upgrade)}>
                Upgrade to {getPlan(upgrade).name}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {checkoutPlan && (
        <CheckoutModal
          open={!!checkoutPlan}
          onClose={() => setCheckoutPlan(null)}
          planId={checkoutPlan}
          // Only a customer with no plan AND no trial history enters through the $1 trial. An
          // existing subscriber upgrading pays the plan price — handing them a second $1 trial
          // would be a free month, and (per the webhook's stamp-once guard) a fresh 5-Reading
          // cap on top. A returning ex-subscriber is in the same position.
          trial={noPlan && !trialUsed}
          onComplete={onPaid}
        />
      )}
    </>
  );
}

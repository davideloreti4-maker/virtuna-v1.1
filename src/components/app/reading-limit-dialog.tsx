"use client";

import { useEffect, useRef, useState } from "react";

import { CheckoutModal } from "@/components/app/checkout-modal";
import { WallSurface } from "@/components/app/wall-surface";
import { useSubscription } from "@/hooks/use-subscription";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import type { PaidPlanId } from "@/lib/pricing";
import { useCalibratedAudience } from "@/hooks/use-calibrated-audience";
import { track } from "@/lib/analytics/funnel-events";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { paywallClosed, paywallPaid } from "@/lib/paywall/open";
import { clearPickedPlan, readPickedPlan } from "@/lib/paywall/picked-plan";
import { wallView } from "@/lib/paywall/wall-words";

/**
 * THE WALL — what a customer sees when this week's usage is used, or a funnel door.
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
 *
 * ── The just-activated creator ────────────────────────────────────────────────────────────
 * The creator who finished onboarding (a calibrated audience on file, no plan, no trial history) gets the trial's
 * door and is counted as `activation_wall_shown`, the beat between the free card and `checkout_paid`. The wall used
 * to quote their room back ("9 more people to write for … That card was written for one of the 10 people"), but it
 * fired on ANY refused action, a plain chat question included (seen live), so it claimed a card nobody had just
 * read. It now says what the trial gives, plainly (owner 2026-12-11: the old words "look like AI slop").
 *
 * The words are `wallView`'s (lib/paywall/wall-words.ts), one pure function with the walls' order; the drawing is
 * `WallSurface`'s: Claude desktop's small dialog from 768, the Claude app's sheet on a phone (spec 2026-12-11).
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

export function ReadingLimitDialog({ quota, open, onClose }: ReadingLimitDialogProps) {
  // The door the creator opened: its plan, and whether it is the $1 trial. Only a customer with no plan AND no
  // trial history enters through the trial; an upgrade or a returning ex-subscriber pays the plan's price (a second
  // $1 trial would be a free month, with a fresh trial pool on top).
  const [checkout, setCheckout] = useState<{ plan: PaidPlanId; trial: boolean } | null>(null);
  const walled = useRef(false);
  // The plan picked on the landing (a plan card's button), read once as the wall mounts: the trial starts on it.
  // Its yearly flag is not honoured: the checkout has no yearly billing until PR #589, so the plan is monthly.
  const [picked] = useState(() => readPickedPlan(browserStorage("local")));
  // Set once a wall that keeps an action (`openPaywall`'s) is paid: the wait for the plan, shown where the wall
  // was, then the plain news when the plan did not land in time. For that wall only.
  const [paid, setPaid] = useState<{ wall: CreditQuotaExceeded; trial: boolean; state: "unlocking" | "activating" } | null>(null);
  // Someone who trialled, converted and cancelled is tier `free` again but keeps `trial_used_at`: no second dollar.
  // This component is dynamically imported and mounts only after a 402, so these reads cost nothing until someone
  // is actually at the wall.
  const { trialUsed } = useSubscription();
  const { audience: calibrated } = useCalibratedAudience();
  const view = wallView({ quota, trialUsed, hasAudience: Boolean(calibrated), pickedPlan: picked?.plan ?? null });
  const personaCount = calibrated?.personas?.length ?? 0;

  // §8's `activation_wall_shown`: fired once per mount and only for the just-activated creator, so the ratio it
  // feeds (first_card_shown → activation_wall_shown → checkout_paid) measures this wall, not every 402.
  useEffect(() => {
    if (!open || !view.activation || walled.current) return;
    walled.current = true;
    track("activation_wall_shown", { personaCount });
  }, [open, view.activation, personaCount]);

  // The wall leaves the screen and its action has not run: the action it kept (`openPaywall`'s) is dropped.
  const close = () => {
    paywallClosed(quota);
    onClose();
  };

  // `checkout_paid`. A trial's pick has been bought, so it is cleared. A wall that keeps no action (a server 402's)
  // closes, as before. One that does stays up for the wait: the plan arrives by webhook after the payment, and
  // `paywallPaid` closes the wall and runs the action once it shows, or reports that it did not in time.
  const onPaid = () => {
    const bought = checkout;
    setCheckout(null);
    if (bought?.trial) clearPickedPlan(browserStorage("local"));
    const landing = paywallPaid(quota, onClose);
    if (!landing) {
      onClose();
      return;
    }
    const trial = Boolean(bought?.trial);
    setPaid({ wall: quota, trial, state: "unlocking" });
    // No catch: a throw from the action is the action's, and surfaces as it does when it runs without a wall.
    void landing.then((outcome) => {
      if (outcome === "activating") setPaid({ wall: quota, trial, state: "activating" });
    });
  };

  // PAID, THE PLAN ON ITS WAY — the same surface, so the wall is never a blank screen between the payment and the
  // action. Closing it here drops the action; the creator can ask again.
  if (paid?.wall === quota) {
    const unlocking = paid.state === "unlocking";
    return (
      <WallSurface
        open={open}
        onClose={close}
        title={unlocking ? (paid.trial ? UNLOCKING_TRIAL : UNLOCKING_PLAN) : PAID}
        body={unlocking ? UNLOCKING : STILL_ACTIVATING}
        usage={null}
        primary={null}
        dismiss="Close"
      />
    );
  }

  const door = view.primary;
  return (
    <>
      <WallSurface
        open={open}
        onClose={close}
        title={view.title}
        body={view.body}
        usage={view.usage}
        dismiss={view.dismiss}
        primary={door && { label: door.label, onClick: () => setCheckout({ plan: door.plan, trial: door.trial }) }}
      />

      {checkout && (
        <CheckoutModal
          open
          onClose={() => setCheckout(null)}
          planId={checkout.plan}
          trial={checkout.trial}
          onComplete={onPaid}
        />
      )}
    </>
  );
}

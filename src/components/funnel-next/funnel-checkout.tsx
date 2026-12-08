"use client";

import { useState } from "react";

import { CheckoutModal } from "@/components/app/checkout-modal";
import { funnelReturnPath } from "@/lib/funnel-next/whop-return";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { readPickedPlan } from "@/lib/paywall/picked-plan";

/** Whop's white checkout (unchanged look) with the funnel's return: the audience page, or the build page before
 *  an audience exists. The route reads the audience back from the buyer's own row (never echoes this id).
 *  `onPaid`: the payment finished inside the modal (Whop may also navigate to the return). Rendered on the client
 *  only (after a press), so it reads the browser's origin and the plan picked on the landing directly. */
export function FunnelCheckout({ audienceId, onClose, onPaid }: { audienceId: string | null; onClose(): void; onPaid(): void }) {
  const [plan] = useState(() => readPickedPlan(browserStorage("local"))?.plan ?? "starter");
  return (
    <CheckoutModal
      open
      onClose={onClose}
      onComplete={onPaid}
      planId={plan}
      trial
      funnel="v2"
      funnelAudienceId={audienceId ?? undefined}
      returnUrl={`${window.location.origin}${funnelReturnPath(audienceId)}`}
    />
  );
}

"use client";

import { useState, useEffect, type CSSProperties } from "react";
import { loadWhop } from "@whop/elements";
import { Checkout, CheckoutElement, WhopElements, type Appearance } from "@whop/elements-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { getPlan, TRIAL, type PaidPlanId } from "@/lib/pricing";
import { track } from "@/lib/analytics/funnel-events";

interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  /** Persisted tier id. The dialog shows the plan's PUBLIC name (`starter` → "Creator"). */
  planId: PaidPlanId;
  /**
   * Buy the $1 / 3-day trial SKU instead of the full-price plan. The API resolves this to
   * a different Whop plan; if that plan isn't configured it falls back to full price, so
   * a buyer is never charged less than what the button promised.
   */
  trial?: boolean;
  /**
   * The onboarding funnel's checkout (the sealed drill's $1 wall). Forwarded to the API so
   * any full-page redirect out of the embed lands back on /home — an anonymous visitor has
   * no business on /settings. `"v2"` is the handle-first funnel: Whop's redirect lands on the audience its build
   * made (or the build page before one exists).
   */
  funnel?: boolean | "v2";
  /** The handle-first funnel's audience: the checkout route reads it back from the caller's own row to build the
   *  return address. Sent only with `funnel: "v2"`. */
  funnelAudienceId?: string;
  /**
   * Where Whop sends the tab once the payment is done (and after an off-site bank step, with `payment` and
   * `status`). Only the in-app funnel sets it; without it the buyer stays on this page.
   */
  returnUrl?: string;
  /**
   * Title override for the RESOLVED-trial state only. The denied/full-price branches keep
   * their honest defaults — a caller's funnel framing must never dress a full-price charge.
   */
  heading?: string;
  onComplete?: () => void;
}

/** What the modal says when no checkout can be shown: the server could not make one, or Whop could not load it. */
const CHECKOUT_FAILED = "Checkout didn’t open. Try again in a minute.";

/**
 * The checkout is white, on phone and desktop: Whop's standard light checkout, unrestyled (owner, 2026-12-07,
 * after a dark version). Gray accent keeps the pay button ink, not a colour.
 */
const WHOP_APPEARANCE: Appearance = { theme: { appearance: "light", accentColor: "gray" } };

/**
 * The dialog around it is white too, so the checkout is one white sheet in a dark app. The app's tokens are
 * set on `:root` for the whole page, so the new look's LIGHT values (`:root[data-look="next"]` in
 * globals.css) are re-declared on this dialog alone; its title, text and surface read them through the
 * usual utilities. Keep them in step with globals.css.
 */
const WHITE_SHEET = {
  "--color-float": "#ffffff",
  "--color-surface": "#ffffff",
  "--color-foreground": "#191918",
  "--color-foreground-secondary": "rgba(25, 25, 24, 0.64)",
  "--color-foreground-muted": "rgba(25, 25, 24, 0.48)",
  "--color-border": "rgba(25, 25, 24, 0.1)",
  colorScheme: "light",
} as CSSProperties;

/**
 * Whop's checkout for the session `/api/whop/checkout` made, on Whop Elements (2026-12-07). The iframe this
 * replaced (`@whop/checkout`'s `WhopCheckoutEmbed`) was retired by Whop: on attilalabs.com every session in it,
 * and a bare plan too, read "This checkout is no longer available", while Elements sells the same `ch_` session.
 *
 * No `returnUrl` unless the caller passes one: with one, a finished payment sends the tab there and the action
 * the paywall keeps in memory (`lib/paywall/open.ts`) is lost. Without one the buyer stays here, and `onComplete`
 * reports the payment. Only the in-app funnel passes one.
 * Rendered only on the client, once a session exists: `loadWhop` adds Whop's script to the page.
 */
function WhopCheckout({
  sessionId,
  returnUrl,
  onPaid,
  onFail,
}: {
  sessionId: string;
  returnUrl?: string;
  onPaid: () => void;
  onFail: (reason: string) => void;
}) {
  const [elements] = useState(loadWhop);
  return (
    <WhopElements elements={elements} appearance={WHOP_APPEARANCE} onLoadError={(e) => onFail(e.message)}>
      <Checkout
        checkoutConfiguration={sessionId}
        // The key only when set: Whop's wrapper spreads every prop into the checkout it creates.
        {...(returnUrl ? { returnUrl } : {})}
        onComplete={(completion) => {
          // A saved card or a waitlist entry is not a sale.
          if (completion.result === "payment") onPaid();
        }}
      >
        <CheckoutElement onError={(e) => onFail(e.message)} />
      </Checkout>
    </WhopElements>
  );
}

export function CheckoutModal({
  open,
  onClose,
  planId,
  trial = false,
  funnel = false,
  funnelAudienceId,
  returnUrl,
  heading,
  onComplete,
}: CheckoutModalProps) {
  const plan = getPlan(planId);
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
          body: JSON.stringify({ planId, trial, funnel, ...(funnel === "v2" && funnelAudienceId ? { funnelAudienceId } : {}) }),
        });

        if (!res.ok) {
          // The route's reason is for the log; the buyer gets one plain sentence. (This read
          // `res.statusText`, which HTTP/2 leaves empty, so the buyer saw a line ending in a colon.)
          const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
          throw new Error(`/api/whop/checkout ${res.status}: ${String(body?.error ?? "no reason given")}`);
        }

        const data = await res.json();
        setCheckoutConfigId(data.checkoutConfigId);
        setTrialApplied(Boolean(data.trialApplied));
      } catch (err) {
        console.error("[checkout]", err);
        setError(CHECKOUT_FAILED);
      } finally {
        setLoading(false);
      }
    };

    fetchCheckoutConfig();
  }, [open, planId, trial, funnel, funnelAudienceId]);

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
      {/* Whop's checkout is taller than a phone screen (969 px at 514 wide). Unbounded and clipped, the centred
          dialog hid its title above the screen and its pay button below; capped, it scrolls inside itself. */}
      <DialogContent
        size="lg"
        className="p-0 max-h-[calc(100dvh-2rem)] overflow-x-hidden overflow-y-auto"
        style={WHITE_SHEET}
        // The $1 trial has no line under its title (below), so nothing describes the dialog.
        {...(trialApplied ? { "aria-describedby": undefined } : {})}
      >
        <DialogHeader className="p-6 pb-4">
          <DialogTitle>
            {trialApplied
              ? (heading ?? `Start ${plan.name} for ${TRIAL.price}`)
              : trial
                ? `Get ${plan.name}`
                : `Upgrade to ${plan.name}`}
          </DialogTitle>
          {/* The $1 trial: no line. Whop's form right under the title states the price and when the plan
              starts (owner, 2026-12-07). A refused trial or a plain upgrade keeps its line: it is why the
              price is the plan's. */}
          {!trialApplied && (
            <DialogDescription>
              {trial
                ? `Your account has already used its ${TRIAL.price} trial — ${plan.name} is ${plan.price}${plan.priceSuffix}.`
                : `Complete your payment to unlock ${plan.name}.`}
            </DialogDescription>
          )}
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
            <WhopCheckout
              key={checkoutConfigId}
              sessionId={checkoutConfigId}
              returnUrl={returnUrl}
              onPaid={handleComplete}
              onFail={(reason) => {
                console.error("[checkout] Whop Elements:", reason);
                setCheckoutConfigId(null);
                setError(CHECKOUT_FAILED);
              }}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

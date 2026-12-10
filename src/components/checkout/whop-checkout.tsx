"use client";

import { useState, type CSSProperties } from "react";
import { loadWhop } from "@whop/elements";
import { Checkout, CheckoutElement, WhopElements, type Appearance } from "@whop/elements-react";

/**
 * What the checkout modal says when no checkout can be shown: the server could not make one, or Whop could not load
 * it. Funnel v3's sheet says the same sentence from its own words (`V3_WORDS.checkout.failed`).
 */
export const CHECKOUT_FAILED = "Checkout didn’t open. Try again in a minute.";

/**
 * The checkout is white, on phone and desktop: Whop's standard light checkout, unrestyled (owner, 2026-12-07,
 * after a dark version). Gray accent keeps the pay button ink, not a colour.
 */
export const WHOP_APPEARANCE: Appearance = { theme: { appearance: "light", accentColor: "gray" } };

/**
 * The dialog around it is white too, so the checkout is one white sheet in a dark app. The app's tokens are
 * set on `:root` for the whole page, so the new look's LIGHT values (`:root[data-look="next"]` in
 * globals.css) are re-declared on this dialog alone; its title, text and surface read them through the
 * usual utilities. Funnel v3's sheet also draws its own controls on it (the ink Continue, the email field,
 * the close button), so the action, tint and focus-ring tokens are here too: a token that refers to another
 * (`--focus-ring: var(--color-foreground)`) is resolved where it is declared, on `:root`, so it is restated
 * with the light value, not inherited. Keep them in step with globals.css.
 */
export const WHITE_SHEET = {
  "--color-float": "#ffffff",
  "--color-surface": "#ffffff",
  "--color-surface-sunken": "rgba(25, 25, 24, 0.05)",
  "--color-foreground": "#191918",
  "--color-foreground-secondary": "rgba(25, 25, 24, 0.64)",
  "--color-foreground-muted": "rgba(25, 25, 24, 0.48)",
  "--color-border": "rgba(25, 25, 24, 0.1)",
  "--color-action": "#191918",
  "--color-action-foreground": "#ffffff",
  "--color-hover": "rgba(25, 25, 24, 0.045)",
  "--color-active": "rgba(25, 25, 24, 0.075)",
  "--focus-ring": "#191918",
  colorScheme: "light",
} as CSSProperties;

/**
 * Whop's checkout for the session `/api/whop/checkout` made, on Whop Elements (2026-12-07). The iframe this
 * replaced (`@whop/checkout`'s `WhopCheckoutEmbed`) was retired by Whop: on attilalabs.com every session in it,
 * and a bare plan too, read "This checkout is no longer available", while Elements sells the same `ch_` session.
 *
 * No `returnUrl` unless the caller passes one: with one, a finished payment sends the tab there and the action
 * the paywall keeps in memory (`lib/paywall/open.ts`) is lost. Without one the buyer stays here, and `onComplete`
 * reports the payment. The paywall's modal passes none; the funnels do: v2's checkout (through the modal) and v3's
 * checkout sheet (`funnel-v3/checkout-sheet.tsx`), which also passes step 1's email as `buyerEmail`, locked.
 * Whop's script failing to load (`onLoadError`) and the element's own error both reach `onFail`.
 * Rendered only on the client, once a session exists: `loadWhop` adds Whop's script to the page.
 */
export function WhopCheckout({
  sessionId,
  returnUrl,
  buyerEmail,
  lockBuyerEmail = false,
  onPaid,
  onFail,
}: {
  sessionId: string;
  returnUrl?: string;
  /** Funnel v3 step 1's email: prefilled and, with `lockBuyerEmail`, not editable (Whop Elements 1.10 props). */
  buyerEmail?: string;
  lockBuyerEmail?: boolean;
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
        <CheckoutElement {...(buyerEmail ? { buyerEmail, lockBuyerEmail } : {})} onError={(e) => onFail(e.message)} />
      </Checkout>
    </WhopElements>
  );
}

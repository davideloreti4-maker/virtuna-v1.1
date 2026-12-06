"use client";

import { useSyncExternalStore, type ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { priceWords, startHref, type LandingPlanId } from "./price-words";
import { WORDS } from "./words";

/**
 * Supabase's session cookie: `sb-<project>-auth-token`, or the same split in chunks (`….0`, `….1`) when it is
 * long. Not its PKCE helper (`…-auth-token-code-verifier`), which exists before anyone is signed in.
 */
const SESSION_COOKIE = /(?:^|;\s*)sb-[^=;\s]+-auth-token(?:\.\d+)?=/;

/** True when the cookie string holds a signed-in session. */
export function hasSessionCookie(cookie: string): boolean {
  return SESSION_COOKIE.test(cookie);
}

const VARIANT = {
  ink: styles.inkBtn,
  cream: styles.creamBtn,
  /** The yearly card's outlined button. */
  line: styles.lineBtn,
  header: styles.headerBtn,
  float: cn(styles.inkBtn, styles.float),
} as const;
const stay = () => () => {};

type StartLinkProps = {
  variant: keyof typeof VARIANT;
  /** A plan card's: the plan it starts, whether yearly, and its words ("Start for $1", "Get the year"). */
  plan?: LandingPlanId;
  annual?: boolean;
  label?: string;
} & Omit<ComponentPropsWithoutRef<"a">, "href" | "children">;

/**
 * The page's one action: a plain link to /start, so it works before any script has loaded. Once the page runs, a
 * visitor who is already signed in gets "Open Attila" to the app instead (the server always renders /start).
 *
 * A plan card's button names its plan: `/start?plan=pro`, or `…&cycle=annual` for the year (the funnel can honour the
 * pick later; today /start ignores the query), in the card's words. Signed in, it too opens the app.
 *
 * The page's main buttons (ink: the hero, the paper plan cards; cream: the ink plan card, the close) carry
 * `data-start-main`; the floating button (float-start.tsx) hides while one is on screen (and over every plan card,
 * `data-price-card`). The header's button and the floating one itself do not count.
 */
export function StartLink({ className, variant, plan, annual, label, ...rest }: StartLinkProps) {
  const signedIn = useSyncExternalStore(stay, () => hasSessionCookie(document.cookie), () => false);
  const words = signedIn
    ? WORDS.action.open
    : (label ?? (variant === "header" ? priceWords().headerAction : WORDS.action.start));
  const main = variant === "ink" || variant === "cream" || variant === "line";
  return (
    <a
      {...rest}
      href={signedIn ? "/home" : startHref(plan, annual)}
      className={cn(styles.btn, VARIANT[variant], className)}
      data-start-main={main ? "" : undefined}
    >
      {words}
    </a>
  );
}

"use client";

import { useSyncExternalStore, type ComponentPropsWithoutRef } from "react";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { priceWords } from "./price-words";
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
  header: styles.headerBtn,
  float: cn(styles.inkBtn, styles.float),
} as const;
const stay = () => () => {};

type StartLinkProps = { variant: keyof typeof VARIANT } & Omit<ComponentPropsWithoutRef<"a">, "href" | "children">;

/**
 * The page's one action: a plain link to /start, so it works before any script has loaded. Once the page runs, a
 * visitor who is already signed in gets "Open Attila" to the app instead (the server always renders /start).
 *
 * The page's main buttons (ink: the hero; cream: the price card, the close) carry `data-start-main`; the floating
 * button (float-start.tsx) hides while one is on screen. The header's button and the floating one itself do not count.
 */
export function StartLink({ className, variant, ...rest }: StartLinkProps) {
  const signedIn = useSyncExternalStore(stay, () => hasSessionCookie(document.cookie), () => false);
  const label = signedIn ? WORDS.action.open : variant === "header" ? priceWords().headerAction : WORDS.action.start;
  const main = variant === "ink" || variant === "cream";
  return (
    <a
      {...rest}
      href={signedIn ? "/home" : "/start"}
      className={cn(styles.btn, VARIANT[variant], className)}
      data-start-main={main ? "" : undefined}
    >
      {label}
    </a>
  );
}

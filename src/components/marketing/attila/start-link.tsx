"use client";

import { useSyncExternalStore } from "react";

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

const VARIANT = { ink: styles.inkBtn, cream: styles.creamBtn, header: styles.headerBtn } as const;
const stay = () => () => {};

/**
 * The page's one action: a plain link to /start, so it works before any script has loaded. Once the page runs, a
 * visitor who is already signed in gets "Open Attila" to the app instead (the server always renders /start).
 */
export function StartLink({ className, variant }: { className?: string; variant: "ink" | "cream" | "header" }) {
  const signedIn = useSyncExternalStore(stay, () => hasSessionCookie(document.cookie), () => false);
  const label = signedIn ? WORDS.action.open : variant === "header" ? priceWords().headerAction : WORDS.action.start;
  return (
    <a href={signedIn ? "/home" : "/start"} className={cn(styles.btn, VARIANT[variant], className)}>
      {label}
    </a>
  );
}

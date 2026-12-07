"use client";

import { useId, useSyncExternalStore, type FormEvent } from "react";

import { track } from "@/lib/analytics/funnel-events";
import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { priceWords } from "./price-words";
import { ActionWords, hasSessionCookie, StartLink } from "./start-link";
import { WORDS } from "./words";

const stay = () => () => {};

/**
 * The page's main action with the visitor's handle beside it (the hero and the close): a plain GET form to /start, so
 * it works before any script has loaded. /start opens with TikTok picked and the handle filled, one question further
 * on. The field is optional: left empty, the button starts the same setup from its first question.
 *
 * The button says the price, as the header's does, and carries `data-start-main` (float-start.tsx hides the floating
 * button while one is on screen). A visitor who is already signed in gets the plain "Open Attila" link instead.
 *
 * The field's type is 16.5 px: under 16 px, iOS zooms the page when it takes focus.
 *
 * `landing_start` once per submit, with where the form stands and whether a handle was typed (never the handle).
 */
export function HandleStart({ variant, where, className }: { variant: "ink" | "cream"; where: "hero" | "close"; className?: string }) {
  const id = useId();
  const signedIn = useSyncExternalStore(stay, () => hasSessionCookie(document.cookie), () => false);
  if (signedIn) return <StartLink variant={variant} className={className} />;

  /* counted, then: an empty field is not sent: /start, not /start?handle= (without script the empty value goes, and /start ignores it) */
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    const field = e.currentTarget.elements.namedItem("handle");
    const empty = !(field instanceof HTMLInputElement) || field.value.trim() === "";
    track("landing_start", { where, handle: !empty });
    if (empty) {
      e.preventDefault();
      window.location.assign("/start");
    }
  };

  return (
    <form action="/start" method="get" className={cn(styles.handle, className)} onSubmit={onSubmit} data-handle-start="">
      <label htmlFor={id} className={styles.vh}>
        {WORDS.handle.label}
      </label>
      <span className={styles.handleField}>
        <span aria-hidden="true">{WORDS.handle.at}</span>
        <input
          id={id}
          name="handle"
          type="text"
          inputMode="text"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={64}
          placeholder={WORDS.handle.placeholder}
        />
      </span>
      <button type="submit" className={cn(styles.btn, variant === "ink" ? styles.inkBtn : styles.creamBtn)} data-start-main="">
        <ActionWords words={priceWords().headerAction} />
      </button>
    </form>
  );
}

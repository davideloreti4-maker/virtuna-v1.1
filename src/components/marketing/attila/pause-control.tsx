"use client";

import { useEffect, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { setPaused, usePaused } from "./pause";
import { usePrefersReducedMotion } from "./use-in-view";
import { WORDS } from "./words";

const stay = () => () => {};

/** The glyphs, 12 x 12 (the prototype's d10/top page.html `.pz`): two bars while it plays, a triangle while paused. */
const BARS = (
  <>
    <rect x="2.25" y="1.5" width="2.5" height="9" rx="1" fill="currentColor" />
    <rect x="7.25" y="1.5" width="2.5" height="9" rx="1" fill="currentColor" />
  </>
);
const PLAY = <path d="M3.5 1.9v8.2a.6.6 0 0 0 .9.5l6.6-4.1a.6.6 0 0 0 0-1L4.4 1.4a.6.6 0 0 0-.9.5z" fill="currentColor" />;

/**
 * A section's pause control, for keyboard and screen-reader users: visually hidden until it has focus (like a skip
 * link), then a 32 px round button in the spot `className` gives it. Not shown to mouse or touch users (owner,
 * 2026-12-04). It toggles the page's one pause (pause.ts). Its label names what a press does ("Pause animation" /
 * "Play animation"), with no `aria-pressed` (owner, 2026-12-04: a switching label and a pressed state together read
 * as "Play animation, pressed"). Rendered only once the page runs, and never with reduced motion (nothing moves then).
 * `onFocusChange` tells the section when the control gains or loses focus (the band keeps it while focused).
 */
export function PauseControl({ className, onFocusChange }: { className?: string; onFocusChange?: (focused: boolean) => void }) {
  const hydrated = useSyncExternalStore(stay, () => true, () => false);
  const reduced = usePrefersReducedMotion();
  const paused = usePaused();
  if (!hydrated || reduced) return null;
  return (
    <button
      type="button"
      className={cn(styles.pz, className)}
      aria-label={paused ? WORDS.pause.play : WORDS.pause.pause}
      onClick={() => setPaused(!paused)}
      onFocus={onFocusChange && (() => onFocusChange(true))}
      onBlur={onFocusChange && (() => onFocusChange(false))}
    >
      <svg viewBox="0 0 12 12" aria-hidden="true">
        {paused ? PLAY : BARS}
      </svg>
    </button>
  );
}

const ROOT = '[data-landing="attila"]';

/** Puts `data-paused` on the landing root while the page is paused, so the CSS loops hold (hero.module.css). */
export function PausedAttr() {
  const paused = usePaused();
  useEffect(() => {
    if (!paused) return;
    const roots = document.querySelectorAll(ROOT);
    for (const r of roots) r.setAttribute("data-paused", "");
    return () => {
      for (const r of roots) r.removeAttribute("data-paused");
    };
  }, [paused]);
  return null;
}

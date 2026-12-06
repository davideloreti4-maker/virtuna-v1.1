/**
 * guide-words.ts — every word the guided first look shows (funnel spec 3.3; the sketch's screens 6–9).
 * Pure. No count, percent or time left is claimed for the build: only the elapsed time.
 */
import type { GuideScreen } from "./guide-steps";

export const GUIDE_WORDS = {
  label: "Getting started",
  close: "Close the guide",
  watch: "Watch it build",
  lookAround: "Look around",
  nextNiche: "Next: what works in your niche",
  resumeBody: "Pick up where you left off.",
  resume: "Continue",
  ready: "Your 1,000 viewers are ready.",
  open: "Open",
  pill: "Viewers",
} as const;

const GENERAL = "Your viewers start as a general audience for now.";
const TAIL = "Every video you test, they watch first.";

export interface CoachContext {
  handle: string | null;
  source: "account" | "words" | "general";
  notice: string | null;
  query: string;
  /** The guided build still runs: the Audience and video cards say the 1,000 are not there yet. */
  building?: boolean;
}

/** Said while the guided build runs, on a screen that would otherwise speak of the 1,000 as made. */
const STILL_BUILDING = "Your 1,000 viewers are still being built.";

export function stepLabel(title: string, step: number, total: number): string {
  return `${title} · ${step} of ${total}`;
}

export function coachBody(screen: GuideScreen, c: CoachContext): string {
  switch (screen) {
    case 1:
      return c.source === "account"
        ? "Attila is watching your videos to build 1,000 viewers who act like yours. About 2 minutes."
        : "Attila is building 1,000 viewers from your words. About 2 minutes.";
    case 2: {
      if (c.building) return `${STILL_BUILDING} They show here once they're ready.`;
      if (c.notice) return `${c.notice} ${TAIL}`;
      if (c.source === "general") return `${GENERAL} ${TAIL}`;
      const from = c.source === "account" && c.handle ? `@${c.handle}` : "your words";
      return `These are your 1,000 viewers, in 10 groups, built from ${from}. ${TAIL}`;
    }
    case 3:
      return c.query
        ? `Videos that beat their creator's average, for “${c.query}”. Open the first one.`
        : "Videos that beat their creator's average. Open the first one.";
    case 4:
      // While they build, the Test waits (a Test now would read general viewers, not their 1,000).
      if (c.building) return `${STILL_BUILDING} Once they're ready, test it on them. Or remix it into your own script now.`;
      return "Would your 1,000 watch it to the end? Test it on them, or remix it into your own script. No filming needed.";
  }
}

export function elapsedWords(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function pillLabel(ms: number): string {
  // Starts with what the pill shows ("Viewers 1:12"), so the name a voice user says finds it.
  return `${GUIDE_WORDS.pill} ${elapsedWords(ms)}. Building your audience. Open it.`;
}

/** The general notice, for the build plan's lines. */
export const GENERAL_NOTICE = GENERAL;

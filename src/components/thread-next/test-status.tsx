"use client";

import Link from "next/link";
import { useId } from "react";

import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";

import { clipName, stopWords, type GaugeState } from "./answer-gauge";
import { ChevronIcon } from "./field-icons";

/**
 * A text's test, in one slot (spec 2026-12-07 §2.1, §2.4): what replaced the gauge on a pack row and
 * under a script's opening. "Test" for Simulate (owner 2026-12-07); ink and greys, no accent.
 *
 * - not tested: a labelled pill, its own button ("Test" on a row, "Test the opening" on a script),
 *   named "<label>: <the text, cut to 60>";
 * - queued: "Waiting"; running: "Testing" over a thin bar that only moves (it has no number to fake);
 * - done: the number as a chip, "45%", named "45% would stop to watch"; on a row the leader's tag
 *   ("Best", "Ahead") over it, in the row slot's own width (final review V4: beside it, the slot grew
 *   from 56 to 94 and the row re-wrapped as the tag landed); in a slot "would stop to watch" after it,
 *   and with its result page (`href`: a script has no sheet) the whole is ONE link named "45% would
 *   stop to watch: open the result for <text>" (its name starts with what it shows, WCAG 2.5.3);
 * - failed (empty again, `failed`): the pill again; in a slot "Couldn't test" before it, describing it
 *   (a row says it under its own text, inside the row's button).
 *
 * Every state but the pill passes taps through (`pointer-events-none`): on a pack row the slot sits
 * above the row's button, so a tap on "Testing" or on the number opens the row. The parts keep the
 * gauge's attributes (`data-gauge` empty / waiting / running / done, `data-value`), so the thread's
 * probes read either.
 */

const QUIET = "text-meta font-[560] leading-[18px] text-foreground-secondary";
/**
 * The leader's tag, one 12 line over the 28 chip: 40 together, the content height of the smallest row (an
 * idea's one-line title and grey line), so there it stays inside the row's padding. In a row only 32 tall
 * inside (one line of hook) the stack overflows the 32 slot by 4 above and below, into the row's 10 of
 * padding, never its hairline; the slot's box, and so the row, keep their size.
 */
const LEAD_TAG = "block whitespace-nowrap text-label font-[650] leading-3 text-foreground";
const NUMBER =
  "inline-flex h-7 items-center rounded-md bg-foreground/7 px-2 text-reading font-[650] leading-none tracking-[-0.01em] text-foreground tabular-nums";

/**
 * The bar under "Testing": a segment sweeping across its track (`test-bar` in globals.css). With reduced
 * motion the track alone: a segment standing still would read as a share done, and there is none.
 */
export function TestingBar({ className }: { className?: string }) {
  return (
    <span aria-hidden data-part="test-bar" className={cn("relative block h-[3px] w-12 overflow-hidden rounded-full bg-gauge-track", className)}>
      <span className="absolute inset-y-0 left-0 w-2/5 rounded-full bg-foreground motion-safe:animate-[test-bar_1.2s_ease-in-out_infinite] motion-reduce:hidden" />
    </span>
  );
}

export interface TestStatusProps {
  state: GaugeState;
  /** Its last test failed and it has no number. */
  failed: boolean;
  /** The text the test runs on: it names the pill. */
  text: string;
  /** The pill's words: "Test" on a row, "Test the opening" on a script. */
  label: string;
  /** Runs the test (the thread's one queue). None: the pill is drawn disabled. */
  onTest?: () => void;
  /** The leader's tag beside its number ("Best", "Ahead"): pack rows only. */
  tag?: string | null;
  /** A done slot's result page: the number and its words become one link. Slots only. */
  href?: string | null;
  /** "row": the pack's right-hand slot; "slot": under the script's opening, 40 tall. */
  variant?: "row" | "slot";
}

export function TestStatus({ state, failed, text, label, onTest, tag = null, href = null, variant = "row" }: TestStatusProps) {
  const failedId = useId();
  const slot = variant === "slot";

  if (state.kind === "done") {
    const value = Math.round(state.value);
    const chip = (
      <span role="img" aria-label={stopWords(value)} data-gauge="done" data-value={value} className={NUMBER}>
        {value}%
      </span>
    );
    if (!slot) {
      return (
        <span className="pointer-events-none flex flex-col items-center">
          {tag && (
            <span data-part="lead-tag" className={LEAD_TAG}>
              {tag}
            </span>
          )}
          {chip}
        </span>
      );
    }
    if (!href) {
      // The chip's name already says "41% would stop to watch": the words stay drawn, not read twice.
      return (
        <span className="flex h-10 items-center gap-2">
          {chip}
          <span aria-hidden className={QUIET}>
            would stop to watch
          </span>
        </span>
      );
    }
    // The name starts with the words the link shows (WCAG 2.5.3, label in name; controller ruling
    // 2026-12-07 over the plan's "Open the result: <text>"), so a voice user can say what they see.
    return (
      <Link
        href={href}
        data-slot="done"
        aria-label={`${stopWords(value)}: open the result for ${clipName(text)}`}
        className="tap-44 -mx-1.5 flex h-10 w-fit items-center gap-2 rounded-xl px-1.5"
      >
        {chip}
        <span className={QUIET}>would stop to watch</span>
        <ChevronIcon size={14} strokeWidth={2.1} aria-hidden className="-ml-1 shrink-0 text-foreground-muted" />
      </Link>
    );
  }

  if (state.kind === "running") {
    return (
      <span data-gauge="running" className={cn("pointer-events-none flex flex-col gap-1", slot ? "h-10 items-start justify-center" : "items-end")}>
        <span className={QUIET}>Testing</span>
        <TestingBar />
      </span>
    );
  }

  if (state.kind === "waiting") {
    return (
      <span data-gauge="waiting" className={cn("pointer-events-none", QUIET, slot && "flex h-10 items-center")}>
        Waiting
      </span>
    );
  }

  return (
    <span className={cn("flex items-center gap-2.5", slot && "h-10")}>
      {failed && slot && (
        <span id={failedId} className={QUIET}>
          Couldn&apos;t test
        </span>
      )}
      <Chip
        surface="card"
        data-gauge="empty"
        aria-label={`${label}: ${clipName(text)}`}
        aria-describedby={failed && slot ? failedId : undefined}
        disabled={!onTest}
        onClick={onTest}
        className="pointer-events-auto"
      >
        {label}
      </Chip>
    </span>
  );
}

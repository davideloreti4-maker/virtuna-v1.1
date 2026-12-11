"use client";

import Link from "next/link";
import { useId } from "react";

import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";

import { clipName, resultLinkName, stopWords, type GaugeState } from "./answer-gauge";
import { ChevronIcon } from "./field-icons";

/**
 * A text's test, in one place (spec 2026-12-07 §2.1, §2.4; skill cards redesign, owner 2026-12-10). Ink
 * and greys, no accent. Two parts:
 *
 * - `TestStatus`, the slot under a script's opening and a remix's hook (40 tall): the labelled pill
 *   ("Test the opening", named "<label>: <the text, cut to 60>"), "Waiting", "Testing" over a thin bar
 *   that only moves (it has no number to fake), the number as a chip with "would stop to watch" after it
 *   (with its result page, `href`, the whole is ONE link named "45% would stop to watch: open the result
 *   for <text>": its name starts with what it shows, WCAG 2.5.3), and after a failure "Couldn't test"
 *   before the pill, describing it. Unchanged by the 2026-12-10 redesign until the script and remix cards
 *   get theirs (PR B).
 * - `RowStatus`, a pack row's trailing column (`.scratch/sc/SPEC.md` PR A rule 4): no control at all. The
 *   per-row Test pill is gone (owner 2026-12-10, reversing the 2026-12-07 "labelled Test control per
 *   row"): a hook's own test lives in its detail sheet, the pack's in its foot. The pack draws the column
 *   once it has a test state. Not tested: nothing, or the muted "Pick" tag on Attila's pick; waiting: nothing (the row is not dimmed); running: the small
 *   bar; failed: "Couldn't test"; done: the number as plain text, the leader's in the ink with its tag
 *   ("Best", "Ahead") to its left on the same line, never stacked over it.
 *
 * Neither takes a tap but the slot's pill and link (`pointer-events-none`): on a pack row the column sits
 * above the row's button, so a tap anywhere on the row opens it. The parts keep the gauge's attributes
 * (`data-gauge` empty / waiting / running / done, `data-value`), so the thread's probes read either.
 */

const QUIET = "text-meta font-[560] leading-[18px] text-foreground-secondary";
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
  /** The pill's words: "Test the opening" on a script, "Test the hook" on a remix. */
  label: string;
  /** Runs the test (the thread's one queue). None: the pill is drawn disabled. */
  onTest?: () => void;
  /** A done slot's result page: the number and its words become one link. */
  href?: string | null;
  /**
   * The slot is the only form left (the pack row's is `RowStatus` since 2026-12-10); the script's and the
   * remix's calls still say so, until their cards are redone (PR B).
   */
  variant?: "slot";
}

/** The slot under a script's opening or a remix's hook: one 40 tall box in every state. */
export function TestStatus({ state, failed, text, label, onTest, href = null }: TestStatusProps) {
  const failedId = useId();

  if (state.kind === "done") {
    const value = Math.round(state.value);
    const chip = (
      <span role="img" aria-label={stopWords(value)} data-gauge="done" data-value={value} className={NUMBER}>
        {value}%
      </span>
    );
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
        aria-label={resultLinkName(stopWords(value), text)}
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
      <span data-gauge="running" className="pointer-events-none flex h-10 flex-col items-start justify-center gap-1">
        <span className={QUIET}>Testing</span>
        <TestingBar />
      </span>
    );
  }

  if (state.kind === "waiting") {
    return (
      <span data-gauge="waiting" className={cn("pointer-events-none flex h-10 items-center", QUIET)}>
        Waiting
      </span>
    );
  }

  return (
    <span className="flex h-10 items-center gap-2.5">
      {failed && (
        <span id={failedId} className={QUIET}>
          Couldn&apos;t test
        </span>
      )}
      <Chip
        surface="card"
        data-gauge="empty"
        aria-label={`${label}: ${clipName(text)}`}
        aria-describedby={failed ? failedId : undefined}
        disabled={!onTest}
        onClick={onTest}
        className="pointer-events-auto"
      >
        {label}
      </Chip>
    </span>
  );
}

/**
 * The pack row's trailing column, one fixed width in every state once the pack has a test state (PR A rule
 * 4; before any test the pack draws no column, `pack-answer.tsx`), so the row's text never re-wraps as a test
 * moves on (the 2026-12-07 slot grew from 56 to 94 when "Best" landed beside its chip,
 * final review V4, and stacked the tag over the number to stop it). 84: measured in WebKit and Chromium at
 * 390, "Best 100%" is 73 (the tag 25.6, 4 apart, the number 43.5 at 15 tabular), "Ahead 99%" 76, and the
 * one case past it, "Ahead 100%" (a lead under 10 at the very top), 85, a pixel into the row's gap. A
 * filled tag (37.5 / 49.1) would have needed 99 of a 326 row, the hook's own width.
 */
export const ROW_STATUS_WIDTH = "w-[84px]";

/**
 * A small tag in the column, words only (no fill: see the width above): "Best" / "Ahead" in the ink at
 * 600, "Pick" in the secondary ink.
 */
const TAG = "shrink-0 whitespace-nowrap text-label font-[600] leading-4";
/** The number: plain text, 15 tabular, in the secondary ink (the leader's in the ink). */
const ROW_NUMBER = "text-ui font-[560] leading-[21px] tracking-[-0.01em] tabular-nums";

export interface RowStatusProps {
  state: GaugeState;
  /** Its last test failed and it has no number. */
  failed: boolean;
  /** The leader's tag beside its number ("Best", "Ahead"). */
  tag?: string | null;
  /** Attila's pick, not tested yet: the muted "Pick" tag (the line under the pack names it). */
  pick?: boolean;
  /** The id "Couldn't test" carries, so the row's button is described by it. */
  failedId?: string;
}

export function RowStatus({ state, failed, tag = null, pick = false, failedId }: RowStatusProps) {
  if (state.kind === "done") {
    const value = Math.round(state.value);
    return (
      <span className="flex items-baseline gap-1">
        {tag && (
          <span data-part="lead-tag" className={cn(TAG, "text-foreground")}>
            {tag}
          </span>
        )}
        <span
          role="img"
          aria-label={stopWords(value)}
          data-gauge="done"
          data-value={value}
          className={cn(ROW_NUMBER, tag ? "text-foreground" : "text-foreground-secondary")}
        >
          {value}%
        </span>
      </span>
    );
  }
  if (state.kind === "running") {
    return (
      <span data-gauge="running" className="flex items-center">
        <TestingBar />
      </span>
    );
  }
  // Waiting: nothing drawn and the row's words in their own ink (owner 2026-12-10: no dimmed rows); the
  // header counts the queue, and the row's button is described by "Waiting".
  if (state.kind === "waiting") return <span data-gauge="waiting" />;
  if (failed) {
    return (
      <span id={failedId} data-gauge="empty" data-part="row-failed" className="whitespace-nowrap text-label font-[560] leading-4 text-foreground-secondary">
        Couldn&apos;t test
      </span>
    );
  }
  if (pick) {
    return (
      <span data-gauge="empty" data-part="pick-tag" className={cn(TAG, "text-foreground-secondary")}>
        Pick
      </span>
    );
  }
  return null;
}

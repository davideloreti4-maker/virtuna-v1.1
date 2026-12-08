"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { AudienceRing } from "@/components/result/audience-ring";
import { Button } from "@/components/ui/button";
import type { Archetype } from "@/lib/engine/wave3/persona-registry";
import { ringDots, type RingLayout, type WedgeLook } from "@/lib/result/ring-layout";
import { stopExtremes, sweepOrdered, textRingLooks, type TextGroup, type TextResultModel } from "@/lib/result/text-result";

import { stopWords, type GaugeState } from "./answer-gauge";
import { ChevronIcon } from "./field-icons";

/**
 * "Your audience" in the detail sheet (spec 2026-12-07 §2.2; owner 2026-12-07: a test's result lives in
 * the sheet, one tap from the overview). Three states:
 *
 * - not tested: one full-width secondary button, "Test on your audience" (no cost shown); after a failure
 *   "Couldn't test" above it, read as its description;
 * - waiting / running: the audience ring at the done ring's 140, ten equal wedges. In the done ring a
 *   solid dot means "would stop", so before a result nothing here may read as a stop rate or as a share
 *   done: while it runs ONE wedge is lit at a time and the light chases round, never building up; while
 *   it waits, and with reduced motion, every wedge is pale. One status line: "Waiting"; else the run's own
 *   words (`statusWords`: the seam for the text simulation's live steps, spec §3.4, which arrive with the
 *   loading work); else "Testing";
 * - done: "29% would stop to watch", the same ring lit by group as the result page's (`textRingLooks`),
 *   the two groups that stop most and the one that stops least (`stopExtremes`), and "Full breakdown ›"
 *   to the result page once its address is known (never a dead link).
 *
 * The sheet is a modal, so the card's own live region, outside it, may not be heard there: the block says
 * what lands itself (`audience-news`: the number, or "Couldn't test"). Pressing "Test on your audience"
 * takes the button away with it, so focus moves to the block, never out of the sheet's content.
 *
 * Ink and greys only: the ring's gone dots are pale, never coral.
 */

/** The sheet's ring: 140 square (the result page's is 286), 400 dots so each still reads as one. */
export const SHEET_RING = { r1: 30, R: 66, n: 400, pad: 8 } as const;

const WEDGES = 10;
/** How long the light stays on one wedge before it moves to the next. */
const LIGHT_MS = 260;

/** Ten equal wedges at the done ring's size (`SHEET_RING`, so both are 140 square), laid out once. */
let runningLayout: RingLayout | null = null;
function runningRingLayout(): RingLayout {
  runningLayout ??= ringDots(
    // The ring only counts its wedges; a wedge is named by its place.
    Array.from({ length: WEDGES }, (_, i) => ({ group: String(i) as Archetype, weight: 1, present: true })),
    SHEET_RING,
  );
  return runningLayout;
}

function motionAllowed(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The ring while a test waits or runs: no data, no progress. Moving: one wedge lit, the light chasing
 * round (`lit` the wedge's place). Still (waiting, reduced motion): every wedge pale (`lit` null).
 */
function RunningRing({ moving }: { moving: boolean }) {
  const layout = runningRingLayout();
  // Read once, on its first render. Safe from a hydration mismatch only because the block lives in the
  // sheet, whose content Radix portals after mount: it is never drawn on the server (pinned by a test).
  const [still] = useState(() => !motionAllowed());
  const animate = moving && !still;
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!animate) return;
    const timer = setInterval(() => setStep((n) => (n + 1) % WEDGES), LIGHT_MS);
    return () => clearInterval(timer);
  }, [animate]);
  const lit = animate ? step : null;
  const looks: WedgeLook[] = layout.wedges.map((wedge, i) => ({ on: i === lit ? wedge.dots.length : 0, coral: false, outline: false }));
  return (
    <span data-audience="running-ring" data-lit={lit ?? "none"} className="block">
      <AudienceRing layout={layout} looks={looks} />
    </span>
  );
}

/** The result's ring at the sheet's size: each wedge as wide as its group, lit to its percent. */
function ResultRing({ model }: { model: TextResultModel }) {
  const layout = useMemo(() => sweepOrdered(ringDots(model.wedges, SHEET_RING)), [model]);
  const looks = useMemo(() => textRingLooks(model, layout), [model, layout]);
  return (
    <span data-audience="result-ring" className="block shrink-0">
      <AudienceRing layout={layout} looks={looks} />
    </span>
  );
}

function GroupLine({ group }: { group: TextGroup }) {
  return (
    <dd data-part="extreme" className="m-0 mt-1 flex items-baseline justify-between gap-3 text-ui leading-5 text-foreground">
      <span className="min-w-0 truncate">{group.name}</span>
      <span className="shrink-0 font-[620] tabular-nums">{group.percent}%</span>
    </dd>
  );
}

function Extremes({ model }: { model: TextResultModel }) {
  const { most, least } = stopExtremes(model);
  return (
    <dl data-part="extremes" className="m-0 flex min-w-0 flex-1 flex-col gap-3">
      <div>
        <dt className="text-label font-[560] text-foreground-secondary">Stop most</dt>
        {most.map((g) => (
          <GroupLine key={g.group} group={g} />
        ))}
      </div>
      {least && (
        <div>
          <dt className="text-label font-[560] text-foreground-secondary">Stop least</dt>
          <GroupLine group={least} />
        </div>
      )}
    </dl>
  );
}

/** The block's status as its live region compares it: its number, a failure, or the state it is in. */
function statusOf(state: GaugeState, failed: boolean): string {
  if (state.kind === "done") return `done:${Math.round(state.value)}`;
  if (failed) return "failed";
  return state.kind;
}

/**
 * What changed, in words: the number that landed, or "Couldn't test"; "" when a new test starts (the region
 * is cleared, so the same words can be said again); null when there is nothing to say (the queue moving on,
 * waiting → running, is not news).
 */
function newsOf(was: string, is: string): string | null {
  if (is.startsWith("done:")) return stopWords(Number(is.slice("done:".length)));
  if (is === "failed") return "Couldn't test";
  const busy = (s: string) => s === "waiting" || s === "running";
  return busy(is) && !busy(was) ? "" : null;
}

/**
 * The block's live words: compared with the last render's (state kept, not an effect: React's "adjust state
 * when a prop changes", as the pack card's), so the first render, tested or not, says nothing.
 */
function useLandedNews(state: GaugeState, failed: boolean): string {
  const signature = statusOf(state, failed);
  const [last, setLast] = useState(signature);
  const [news, setNews] = useState("");
  if (signature !== last) {
    setLast(signature);
    const said = newsOf(last, signature);
    if (said !== null) setNews(said);
  }
  return news;
}

/**
 * The heading's rule: the block takes focus as a place, not a control, so it shows no ring. Inline, because
 * the app-wide `:focus-visible` outline in globals.css is unlayered and beats an `outline-none` utility.
 */
const NO_RING: React.CSSProperties = { outline: "none" };

export function SheetAudience({
  state,
  failed,
  result,
  href,
  onTest,
  statusWords = null,
}: {
  state: GaugeState;
  /** Its last test failed and it has no number. */
  failed: boolean;
  /** The per-group result once tested (`TextSimApi.resultOf`); null before. */
  result: TextResultModel | null;
  /** The result page, once tested and its key is known; null: no link (yet). */
  href: string | null;
  /** Runs the test (the thread's one queue). None: the button is drawn disabled. */
  onTest?: () => void;
  /** The running line's words. SEAM for the loading session (`activeStepWords(sim?.stepsOf(text) ?? null)`, passed by `PackSheet`); null → "Testing". Ignored while waiting. */
  statusWords?: string | null;
}) {
  const headingId = useId();
  const failedId = useId();
  const blockRef = useRef<HTMLElement>(null);
  const news = useLandedNews(state, failed);

  // "Test on your audience" leaves as the test starts, and focus would fall out of the sheet's content with
  // it: once the button is gone, the block takes focus. Only for a test started here, and only once the
  // queue took it (a refused test keeps its button, and focus on it).
  const focusOnStart = useRef(false);
  const startTest = onTest
    ? () => {
        focusOnStart.current = true;
        onTest();
      }
    : undefined;
  useLayoutEffect(() => {
    if (!focusOnStart.current || state.kind === "empty") return;
    focusOnStart.current = false;
    const block = blockRef.current;
    if (block && !block.contains(document.activeElement)) block.focus({ preventScroll: true });
  }, [state.kind]);

  let body: React.ReactNode;
  if (state.kind === "done") {
    const value = Math.round(state.value);
    body = (
      <div className="mt-1.5">
        <p data-part="audience-number" className="text-reading text-foreground-secondary">
          <span className="text-title font-[680] tracking-[-0.02em] text-foreground tabular-nums">{value}%</span> would stop to watch
        </p>
        {result && result.groups.length > 0 && (
          <div className="mt-3 flex items-center gap-5">
            <ResultRing model={result} />
            <Extremes model={result} />
          </div>
        )}
        {href && (
          <Link
            href={href}
            data-sheet="full-breakdown"
            className="tap-44 mt-3 inline-flex items-center gap-1 rounded-lg text-reading font-[570] text-foreground"
          >
            Full breakdown
            <ChevronIcon size={14} strokeWidth={2.1} aria-hidden className="shrink-0 text-foreground-muted" />
          </Link>
        )}
      </div>
    );
  } else if (state.kind === "running" || state.kind === "waiting") {
    const words = state.kind === "waiting" ? "Waiting" : statusWords?.trim() || "Testing";
    body = (
      <div className="mt-3 flex flex-col items-center gap-2">
        <RunningRing moving={state.kind === "running"} />
        <p role="status" data-part="audience-status" className="text-meta text-foreground-secondary">
          {words}
        </p>
      </div>
    );
  } else {
    body = (
      <div className="mt-2.5">
        {failed && (
          <p id={failedId} className="mb-2 text-meta text-foreground-secondary">
            Couldn&apos;t test
          </p>
        )}
        <Button
          type="button"
          variant="secondary"
          size="lg"
          className="w-full"
          aria-describedby={failed ? failedId : undefined}
          disabled={!onTest}
          onClick={startTest}
        >
          Test on your audience
        </Button>
      </div>
    );
  }

  return (
    <section
      ref={blockRef}
      data-sheet="audience"
      aria-labelledby={headingId}
      tabIndex={-1}
      style={NO_RING}
      className="border-t border-border px-0.5 py-3"
    >
      <h3 id={headingId} className="text-meta font-[620] text-foreground-secondary">
        Your audience
      </h3>
      {body}
      {/* Mounted in every state, so a change is heard. The running line above says only "Waiting",
          "Testing" or the run's words, never the result, so the number is said once. */}
      <p aria-live="polite" aria-atomic="true" data-part="audience-news" className="sr-only">
        {news}
      </p>
    </section>
  );
}

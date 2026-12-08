"use client";

import { useEffect, useState } from "react";

import { useVideoMeta } from "@/hooks/use-video-meta";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { resultHref } from "@/lib/result/href";
import { clockLabel } from "@/lib/thread-next/beat-timing";
import { cn } from "@/lib/utils";

import { AnswerCard, AnswerPrimary } from "./answer-card";
import { PlayIcon } from "./answer-icons";
import { compactArc } from "@/components/result/gauge";

import { useTextSim } from "./text-sim";
import { GAUGE_SIZE, VideoThumb } from "./video-answer";

/**
 * The video card while it simulates (spec §4.5, P8; drawing
 * `.scratch/next-look/part3/answers/answers.html`, `axVideoRun`, `axBigRun`): the live turn of a
 * video the creator just sent.
 *
 * - The staged file's thumbnail (`useVideoMeta`), a plain tile until the browser has drawn it. A link
 *   run has no file: it shows the post's cover once the run has fetched it, else the first frame the
 *   run cut (loading audit 2026-12-05, L8).
 * - In the gauge's place, its track as dots (22 along the arc) and a clock counting from the moment the
 *   card appeared (or `startedAt`): "0:41". Under it "uploading" until the run has an id, then what to
 *   expect: "of about a minute" (a run takes 45 to 90 seconds, measured 2026-11-19/20), and "taking
 *   longer" past 90 seconds (`runLabel`). A clock that only counts up gave the wait no end (review
 *   2026-11-23). Only the label is a live region; the clock ticks silently.
 * - The dots are a clock face for that minute (owner 2026-12-07: "improve the animation"): while the
 *   file uploads a band of light runs round them; once the run has an id they light in ink one by one
 *   over its first minute, the next one breathing; past the minute the band runs round the lit dial.
 *   Time, not progress: the stream says nothing about how far the run is.
 * - Desktop: the run's words beside the dial, where the done card's sentence lands; phone: under it.
 * - The thumbnail has a band of light passing down it while the run works.
 * - The one primary "Watch it run" (play icon, free, the arrow) opens the run's page once the run
 *   has an id; before that there is none. While any text test in the thread is queued or running
 *   (`useTextSim().busy`) there is none either: leaving would drop every test still waiting (owner
 *   2026-12-08: every result link in the thread waits, and the link is not drawn, as Full breakdown).
 *   Focus on it as it leaves is held by the Test press that started the test (see `VideoAnswer`).
 *
 * No percentage and no stage: the stream carries none the card could name (seam map §2.5).
 *
 * Geometry: the thumbnail 96 (120 on a desk); the dial is the done card's compact gauge (104, its arc
 * as 22 dots), the clock 26 / 700 centred in it, the label one caption line under the arc; the
 * primary 12 under (owner 2026-12-07: the 140 gauge and its number were too big).
 */

/** The dots along the dial's arc. */
export const DOTS = 22;

/** A run usually lands inside this many seconds (45 to 90 measured). */
const USUAL_RUN_S = 90;
/** The dial's face: the dots light over a run's first minute ("of about a minute"). */
const FACE_S = 60;
/** A band of light round the dots (uploading, or past the minute): each dot a step after the last. */
const ROUND = "motion-safe:animate-[result-breathe_1.6s_ease-in-out_infinite]";

/** Under the clock: what is happening, then what to expect. */
function runLabel(running: boolean, elapsedS: number): string {
  if (!running) return "uploading";
  // "of": the clock above counts up, so the line reads "0:44 of about a minute", never as time left.
  return elapsedS <= USUAL_RUN_S ? "of about a minute" : "taking longer";
}

type DialPhase = "uploading" | "running" | "over";

function RunDial({ clock, label, phase, lit, still }: { clock: string; label: string; phase: DialPhase; lit: number; still: boolean }) {
  // The done card's compact gauge: its arc, its size; the dots ride the arc's line.
  const { m, r, height } = compactArc(GAUGE_SIZE);
  const dots = Array.from({ length: DOTS }, (_, i) => {
    const a = ((135 + (270 * i) / (DOTS - 1)) * Math.PI) / 180;
    return { cx: (m + r * Math.cos(a)).toFixed(2), cy: (m + r * Math.sin(a)).toFixed(2) };
  });
  const clockSize = Math.round(GAUGE_SIZE * 0.25);

  return (
    <div data-part="run-dial" data-phase={phase} data-lit={lit} className="shrink-0" style={{ width: GAUGE_SIZE }}>
      <svg aria-hidden width={GAUGE_SIZE} height={height} viewBox={`0 0 ${GAUGE_SIZE} ${height}`} className="block overflow-visible">
        {dots.map((dot, i) => {
          const on = i < lit;
          // The band round the dial (uploading, or past the minute), or the next dot to light, breathing.
          const round = !still && phase !== "running";
          const next = !still && phase === "running" && i === lit;
          return (
            <circle
              key={i}
              data-on={on ? "" : undefined}
              cx={dot.cx}
              cy={dot.cy}
              r={2.2}
              fill="var(--color-foreground)"
              opacity={on ? 0.92 : 0.2}
              className={cn("motion-safe:transition-opacity motion-safe:duration-700", (round || next) && ROUND)}
              style={round ? { animationDelay: `${((i / DOTS) * 1.6 - 1.6).toFixed(3)}s` } : undefined}
            />
          );
        })}
        {/* The figures centred on the arc's centre, as the gauge's number is. */}
        <text
          x={m}
          y={(m + clockSize * 0.36).toFixed(2)}
          textAnchor="middle"
          fontSize={clockSize}
          fontWeight={700}
          letterSpacing="-0.04em"
          fill="var(--color-foreground)"
          className="tabular-nums"
        >
          {clock}
        </text>
      </svg>
      {/* Under the arc, where the done gauge's label stands. */}
      <span aria-live="polite" className="-mt-1 block whitespace-nowrap text-center text-caption font-[430] leading-[14px] text-foreground-secondary">
        {label}
      </span>
    </div>
  );
}

/** A band of light down the thumbnail while the run works; not with reduced motion. */
const SWEEP =
  "pointer-events-none absolute inset-x-0 top-0 h-[38%] [transform:translateY(-106%)] bg-linear-to-b from-transparent via-surface/40 to-transparent motion-safe:animate-[result-sweep_2.8s_cubic-bezier(0.4,0,0.2,1)_infinite]";

export function VideoRunning({
  file,
  analysisId,
  startedAt,
  cover = null,
}: {
  /** The staged video, for its thumbnail. */
  file: File | null;
  /** The run's id once the stream has started it; null while the file uploads. */
  analysisId: string | null;
  /** When the creator sent it (ms). The moment the card appeared when not given. */
  startedAt?: number;
  /** A link run's picture: the post's cover once fetched, else its first frame. The file's thumbnail wins. */
  cover?: string | null;
}) {
  const [start] = useState(() => startedAt ?? Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const { thumbnail } = useVideoMeta(file);
  // The run's own start: the moment its id arrived (a card that mounts with an id counts from its
  // start). "taking longer" is about the run, so a slow upload before it does not count against it.
  const [runStart, setRunStart] = useState<number | null>(() => (analysisId ? start : null));
  if (analysisId && runStart === null) setRunStart(now);
  const runElapsedS = runStart === null ? 0 : (now - runStart) / 1000;
  const still = usePrefersReducedMotion();
  // Leaving for the page while a text test waits would drop it: no primary until the queue is idle.
  const busy = useTextSim()?.busy ?? false;
  const phase: DialPhase = !analysisId ? "uploading" : runElapsedS >= FACE_S ? "over" : "running";
  const lit = phase === "uploading" ? 0 : Math.min(DOTS, Math.floor((runElapsedS / FACE_S) * DOTS));

  return (
    <AnswerCard>
      <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-2.5 pt-2.5 md:grid-cols-[120px_auto_minmax(0,1fr)] md:gap-x-0">
        <div className="relative col-start-1 row-start-1 w-24 md:w-[120px]">
          <VideoThumb src={thumbnail ?? cover} className="w-full" />
          {!still && (
            // The card's own surface passing down the picture, as the loading shimmer does.
            <span aria-hidden="true" data-part="sweep" className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
              <span className={SWEEP} />
            </span>
          )}
        </div>
        {/* Desktop: the dial sits where the done card's gauge lands (the start of the right column),
            so the result does not jump sideways (Task 7 critic). Phone: centred, as drawn (P8). */}
        <div className="col-start-2 row-start-1 justify-self-center md:ml-7 md:justify-self-start">
          <RunDial clock={clockLabel((now - start) / 1000)} label={runLabel(!!analysisId, runElapsedS)} phase={phase} lit={lit} still={still} />
        </div>
        <div
          data-part="run-words"
          className="col-[1/3] row-start-2 mt-3 min-w-0 md:col-[3/4] md:row-start-1 md:ml-[22px] md:mt-0 md:self-center"
        >
          <p className="text-title font-[640] leading-[21px] tracking-[-0.016em] text-foreground md:text-subhead">
            Building your 1,000 viewers
          </p>
          <p className="mt-1 text-meta text-foreground-secondary">Each one watches until they would swipe away.</p>
        </div>
      </div>
      {analysisId && !busy && (
        <div className="mt-3 md:mt-5">
          <AnswerPrimary
            icon={<PlayIcon size={20} aria-hidden className="shrink-0" />}
            label="Watch it run"
            href={resultHref(analysisId)}
            trailingArrow
          />
        </div>
      )}
    </AnswerCard>
  );
}

"use client";

import { useId } from "react";
import { monotonePath } from "@/lib/result/monotone-path";

/**
 * The video card's still-watching line, small and still (spec §4.5; drawing
 * `.scratch/next-look/part3/answers/answers.html`, `axCurve`). Not the result page's `Curve`: no
 * playhead, no readout, nothing to drag. Drawn from the same stored line (`audience.line`: 100% at
 * 0:00, one point at the end of each scene, and with cohorts also 0:01 and 0:02).
 *
 * As drawn: a smooth line that never overshoots its points (monotone cubic, the drawing's `mono`),
 * 3 inside the top and bottom; the area under it on 4% of the ink; a base line and a short tick at
 * each scene border in the hairline colour; the line in ink, 2 wide. The scene the sentence names
 * gets the card's one coral: a band behind it in `--color-accent` at 13% (8% in dark), and the line
 * in coral (2.6 wide) inside the band. Without a named scene there is no coral at all.
 */

export interface CurveBand {
  /** Seconds. */
  t0: number;
  t1: number;
}

const f = (n: number) => n.toFixed(2);

/** The named scene's band is never thinner than this: a 3-second scene of a minute-long clip was a 5 px sliver. */
export const MIN_BAND = 12;

/** The band's edges: the scene's own, widened about its middle to `MIN_BAND` and kept inside the chart. */
export function bandSpan(x0: number, x1: number, width: number): { x0: number; x1: number } {
  if (x1 - x0 >= MIN_BAND || width <= MIN_BAND) return { x0, x1 };
  const mid = (x0 + x1) / 2;
  const start = Math.max(0, Math.min(width - MIN_BAND, mid - MIN_BAND / 2));
  return { x0: start, x1: start + MIN_BAND };
}

/**
 * Where a time and a share still watching stand on a line `width` × `height`: x along the clip, y 3 inside the top
 * (100%) and the bottom (0%). Shared with the landing's pair under the hero (marketing/attila/flop-to-viral-board.tsx).
 */
export function curveScale(clipS: number, width: number, height: number) {
  return {
    x: (t: number) => (Math.max(0, Math.min(clipS, t)) / clipS) * width,
    y: (pct: number) => 3 + (1 - Math.max(0, Math.min(100, pct)) / 100) * (height - 6),
  };
}

/** The line through `points` (`[seconds, percent still watching]`) as drawn: monotone, never past its points. */
export function curvePath(points: readonly (readonly [number, number])[], clipS: number, width: number, height: number): string {
  const { x, y } = curveScale(clipS, width, height);
  return monotonePath(
    points.map(([t]) => x(t)),
    points.map(([, pct]) => y(pct)),
  );
}

export function MiniCurve({
  points,
  clipS,
  band,
  width,
  height,
  ticks: tickTimes,
}: {
  /** `[seconds, percent still watching]`. */
  points: readonly (readonly [number, number])[];
  /** The clip's length in seconds. */
  clipS: number;
  /** The named scene, or null. */
  band: CurveBand | null;
  width: number;
  height: number;
  /** The scene borders, in seconds. Left out, every point but the first and the last is one. */
  ticks?: readonly number[];
}) {
  const clipId = useId();
  if (points.length < 2 || !(clipS > 0) || !(width > 0) || !(height > 6)) return null;

  const { x } = curveScale(clipS, width, height);
  const line = curvePath(points, clipS, width, height);
  const base = height - 1;
  // Scene borders: as given, or every point but the first (0:00) and the last (the end of the clip).
  const ticks = (tickTimes ?? points.slice(1, -1).map(([t]) => t)).map(x);
  const b = band && band.t1 > band.t0 ? bandSpan(x(band.t0), x(band.t1), width) : null;

  return (
    <svg
      data-part="curve"
      aria-hidden
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="block overflow-visible"
    >
      {b && (
        <defs>
          <clipPath id={clipId}>
            <rect x={f(b.x0)} y={-4} width={f(b.x1 - b.x0)} height={height + 8} />
          </clipPath>
        </defs>
      )}
      {b && (
        <rect
          data-part="band"
          x={f(b.x0)}
          y={0}
          width={f(b.x1 - b.x0)}
          height={base}
          fill="var(--color-accent)"
          className="opacity-[0.13] dark:opacity-[0.08]"
        />
      )}
      <path data-part="fill" d={`${line}L${f(width)} ${base}L0 ${base}Z`} className="fill-foreground/4" />
      <path d={`M0 ${height - 0.5}H${f(width)}`} stroke="var(--color-border)" />
      {ticks.map((tx, i) => (
        <path key={i} data-part="tick" d={`M${f(tx)} ${height - 6}V${base}`} stroke="var(--color-border)" strokeWidth={1.5} />
      ))}
      <path data-part="line" d={line} fill="none" stroke="var(--color-foreground)" strokeWidth={2} strokeLinecap="round" />
      {b && (
        <path
          data-part="loss"
          d={line}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={2.6}
          strokeLinecap="round"
          clipPath={`url(#${clipId})`}
        />
      )}
    </svg>
  );
}

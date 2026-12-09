"use client";

import { type RefObject, useEffect, useMemo, useRef, useState } from "react";

import { curvePath, curveScale } from "@/components/thread-next/mini-curve";

import type { VsEntry, VsRun } from "./flop-to-viral-data";
import v from "./flop-to-viral.module.css";
import { handleOf } from "./ledger-data";
import { usePaused } from "./pause";
import { count, SCALE } from "./scale";
import { useInView, usePrefersReducedMotion } from "./use-in-view";
import { WORDS } from "./words";

/** The line's height, and its width before the card is measured (the card's inside at 390 wide). */
export const LINE_H = 56;
export const LINE_W_FALLBACK = 150;
/** The scenes' strip: 30 tall, 3 between two tiles, never thinner than 5 (the app's SceneStrip, scene-strip.tsx). */
export const STRIP_H = 30;
const STRIP_GAP = 3;
const TILE_MIN = 5;
/** The scores' count and the lines' draw on first view. */
const COUNT_MS = 2000;
/** A part shows itself once it is this far into the screen (a fifth up from the bottom). */
const REVEAL_MARGIN = "0px 0px -20% 0px";
const REDUCE = "(prefers-reduced-motion: reduce)";
/** The simulated viewers a test plays to (scale.ts): the count's whole. */
const VIEWERS = SCALE.viewersPerTest;

const f2 = (n: number) => n.toFixed(2);

/* ── the geometry: the line as the app's MiniCurve draws it, the point on it, the scenes under it ── */

/** One cubic piece of a drawn line: x0 y0, its two controls, x3 y3. */
export type Seg = readonly [number, number, number, number, number, number, number, number];

/** The cubic pieces of a line written as `M x y C … C …` (monotonePath's output), as drawn: from its own numbers. */
export function segmentsOf(d: string): Seg[] {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const out: Seg[] = [];
  let x0 = n[0] ?? 0;
  let y0 = n[1] ?? 0;
  for (let i = 2; i + 5 < n.length; i += 6) {
    const [x1, y1, x2, y2, x3, y3] = n.slice(i, i + 6) as [number, number, number, number, number, number];
    out.push([x0, y0, x1, y1, x2, y2, x3, y3]);
    x0 = x3;
    y0 = y3;
  }
  return out;
}

const cubic = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

/**
 * The drawn line's y at `x`: the piece that holds x, then its t by halving (x only grows along a piece of a monotone
 * line), then that t's y. On the curve itself, not a straight line between its points.
 */
export function yOnLine(segs: readonly Seg[], x: number): number {
  if (segs.length === 0) return 0;
  const s = segs.find((p) => x <= p[6]) ?? segs[segs.length - 1]!;
  const [x0, y0, x1, y1, x2, y2, x3, y3] = s;
  const at = Math.max(x0, Math.min(x3, x));
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 32; k++) {
    const t = (lo + hi) / 2;
    if (cubic(x0, x1, x2, x3, t) < at) lo = t;
    else hi = t;
  }
  return cubic(y0, y1, y2, y3, (lo + hi) / 2);
}

/** The point for a clip `share` of the way through (currentTime ÷ duration): x along the line's width, y on the line. */
export function pointAt(share: number, width: number, segs: readonly Seg[]): { x: number; y: number } {
  const x = Math.max(0, Math.min(1, Number.isFinite(share) ? share : 0)) * width;
  return { x, y: yOnLine(segs, x) };
}

/**
 * The scenes' tiles, by the app's SceneStrip rules (scene-strip.tsx): each as wide as its time less the gap (none after
 * the last), never under 5; its frame repeated to fill it, as many copies as fit at about 0.62 of the height, at least 1.
 */
export function sceneTiles(scenes: readonly (readonly [number, number])[], clipS: number, width: number, height: number) {
  const x = (t: number) => (t / clipS) * width;
  const last = scenes.length - 1;
  return scenes.map(([t0, t1], k) => {
    const w = Math.max(TILE_MIN, x(t1) - x(t0) - (k < last ? STRIP_GAP : 0));
    return { t0, left: x(t0), width: w, copies: Math.max(1, Math.round(w / (height * 0.62))) };
  });
}

/** The label under the line's end: 15 under it, kept 3 inside the bottom (the sketch's 53 and 30 at 150 × 56). */
export const endLabelY = (yEnd: number, height: number) => Math.min(height - 3, yEnd + 15);

/**
 * How many of the 1,000 simulated viewers are still watching at a height on the line: curveScale's y read back to the
 * share it stands for (3 inside the top is 100%, 3 inside the bottom 0%), times the 1,000, rounded. Fed the point's y,
 * so the count is the drawn line's own value where the point stands (round(10 × its %)), between the points too.
 */
export function watchingAt(yPx: number, height: number, total: number = VIEWERS): number {
  const share = Math.max(0, Math.min(1, (height - 3 - yPx) / (height - 6)));
  return Math.round(share * total);
}

/* ── the reveal ── */

/**
 * A part that shows itself once, the first time `watch` comes on screen (use-in-view.ts): `data-phase` "pre" until
 * then, "run" from then. For the cards, `watch` is the first card's figures, not its clip. The server draws the part
 * finished, so it is true before any script; a part whose `watch` is already on screen as the page opens, and every part
 * under reduced motion, stays that way (no jump back to zero in front of the visitor).
 */
function useRevealOnce(
  ref: RefObject<HTMLElement | null>,
  watch: RefObject<HTMLElement | null>,
  pre: (el: HTMLElement) => void,
  run: (el: HTMLElement) => () => void,
) {
  const inView = useInView(watch, REVEAL_MARGIN);
  const armed = useRef(false);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    const el = ref.current;
    const seen = watch.current;
    if (!el || !seen || typeof IntersectionObserver === "undefined" || window.matchMedia(REDUCE).matches) return;
    const r = seen.getBoundingClientRect();
    if (r.top < window.innerHeight && r.bottom > 0) return;
    armed.current = true;
    el.dataset.phase = "pre";
    pre(el);
    return () => {
      stop.current?.();
      stop.current = null;
    };
  }, [ref, watch, pre]);

  useEffect(() => {
    const el = ref.current;
    if (!inView || !armed.current || !el) return;
    armed.current = false;
    el.dataset.phase = "run";
    stop.current = run(el);
  }, [inView, ref, run]);
}

/** Writes each `[data-score]` at `k` of its value. */
const scoresAt = (el: HTMLElement, k: number) => {
  for (const s of el.querySelectorAll<HTMLElement>("[data-score]")) s.textContent = String(Math.round(Number(s.dataset.score) * k));
};

/** The scores from 0 at the start, then counted up over 2 s, easing out (cubic); stopped early, they jump to the end. */
const zeroScores = (el: HTMLElement) => scoresAt(el, 0);
function countScoresUp(el: HTMLElement) {
  const t0 = performance.now();
  let raf = 0;
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / COUNT_MS);
    scoresAt(el, 1 - Math.pow(1 - k, 3));
    if (k < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => {
    cancelAnimationFrame(raf);
    scoresAt(el, 1);
  };
}

/* ── the parts ── */

/** One post: its clip, its score, the viewers still watching, its line with the point riding it, its scenes. */
function Card({
  run,
  entry,
  live,
  flop,
  bodyRef,
}: {
  run: VsRun;
  entry: VsEntry;
  live: boolean;
  flop: boolean;
  /** the card's figures, for the board's reveal (the first card's) */
  bodyRef?: RefObject<HTMLDivElement | null>;
}) {
  const w = WORDS.flop;
  const handle = handleOf(run);
  const { clipS, scenes } = entry;
  const lineBox = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const point = useRef<SVGGElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const watching = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(LINE_W_FALLBACK);

  // the line is as wide as the card's inside: measured, and again whenever it changes
  useEffect(() => {
    const el = lineBox.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const cw = entries[entries.length - 1]?.contentRect.width ?? 0;
      if (cw > 0) setWidth(Math.round(cw * 100) / 100);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { y } = curveScale(clipS, width, LINE_H);
  const line = useMemo(() => curvePath(run.points, clipS, width, LINE_H), [run.points, clipS, width]);
  const segs = useMemo(() => segmentsOf(line), [line]);
  const tiles = useMemo(() => sceneTiles(scenes, clipS, width, STRIP_H), [scenes, clipS, width]);
  const endPct = run.points[run.points.length - 1]![1];
  const yEnd = y(endPct);
  // where the point starts (the clip at 0:00; the same at any width): written once, then moved by the script below
  const y0 = y(run.points[0]![1]);
  // the count as the server writes it: the clip at 0:00, the whole 1,000 (the first frame writes the same, no mismatch)
  const atStart = watchingAt(y0, LINE_H);
  // for a reader, in the card's name: the line's end as a count (the live count itself is unsaid, it changes every frame)
  const stayed = Math.round((endPct / 100) * VIEWERS);

  // The point and the count follow the clip's own time, every frame while it plays on screen (written to the page, no
  // render per frame); the scenes it has not reached yet stay dim. Under the page's pause or reduced motion the clip
  // holds, and so do they, at the clip's own time.
  useEffect(() => {
    const clip = video.current;
    const dot = point.current;
    const box = strip.current;
    const num = watching.current;
    if (!clip || !dot || !box || !num) return;
    const tileEls = [...box.querySelectorAll<HTMLElement>("[data-scene]")];
    let last = -1;
    let shown = -1;
    const place = () => {
      const dur = Number.isFinite(clip.duration) && clip.duration > 0 ? clip.duration : clipS;
      const share = clip.currentTime / dur;
      const p = pointAt(share, width, segs);
      if (p.x === last) return;
      last = p.x;
      dot.setAttribute("transform", `translate(${f2(p.x)} ${f2(p.y)})`);
      const n = watchingAt(p.y, LINE_H);
      if (n !== shown) {
        shown = n;
        num.textContent = count(n);
      }
      const t = Math.max(0, Math.min(1, share)) * clipS;
      tileEls.forEach((el, k) => el.toggleAttribute("data-ahead", t < (scenes[k]?.[0] ?? 0)));
    };
    place();
    if (!live) return;
    let raf = 0;
    const tick = () => {
      place();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [live, width, segs, clipS, scenes]);

  return (
    <section className={v.card} aria-label={w.card(run.views, count(stayed), count(VIEWERS))} data-run={flop ? "flop" : "hit"}>
      <div className={v.clip}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the post's own still, lazy and low priority (the headline stays the largest paint) */}
        <img src={run.still} alt="" loading="lazy" decoding="async" fetchPriority="low" />
        {/* its clip over the still: given its source once the page has loaded, playing muted while on screen (strip-clips.tsx) */}
        <video ref={video} data-src={run.clip} muted playsInline loop preload="none" aria-label={w.video(handle, run.views)} />
        <p className={v.who}>{handle}</p>
      </div>
      <div ref={bodyRef} className={v.body}>
        <p className={v.score}>
          <b data-score={run.score}>{run.score}</b>
          <span>{w.outOf}</span>
        </p>
        {/* the viewers still watching at the clip's time (owner 2026-12-09: "/1000 viewers watching"), over the line it is
            read off (2026-12-09 review: it stood under the scenes, apart from its line, on the strip's heading) */}
        <p className={v.live} aria-hidden="true">
          <b ref={watching} data-watching="">
            {count(atStart)}
          </b>
          <span>{w.watching(count(VIEWERS))}</span>
        </p>
        <div ref={lineBox} className={v.line}>
          <svg width={width} height={LINE_H} viewBox={`0 0 ${f2(width)} ${LINE_H}`} aria-hidden="true">
            <path className={v.area} d={`${line}L${f2(width)} ${LINE_H - 1}L0 ${LINE_H - 1}Z`} />
            <path className={v.base} d={`M0 ${LINE_H - 0.5}H${f2(width)}`} />
            <path className={v.stroke} d={line} pathLength={1} data-line="" />
            <g ref={point} transform={`translate(0 ${f2(y0)})`} data-point="">
              <circle className={v.halo} r={7} />
              <circle className={v.dot} r={3.5} />
            </g>
            <text className={v.end} x={f2(width - 6)} y={f2(endLabelY(yEnd, LINE_H))} textAnchor="end">
              {w.stayed(endPct)}
            </text>
          </svg>
        </div>
        <div ref={strip} className={v.strip} style={{ width }} aria-hidden="true">
          {tiles.map((tile, k) => (
            <div
              key={k}
              className={v.tile}
              data-scene={k}
              data-ahead={tile.t0 > 0 ? "" : undefined}
              style={{ left: `${tile.left.toFixed(1)}px`, width: `${tile.width.toFixed(1)}px` }}
            >
              <div className={v.frames}>
                {Array.from({ length: tile.copies }, (_, i) => (
                  // eslint-disable-next-line @next/next/no-img-element -- a 96 px scene frame, lazy
                  <img key={i} src={run.frames[k]} alt="" draggable={false} loading="lazy" decoding="async" />
                ))}
              </div>
              {run.marked === k && <span className={v.mark} data-part="mark" />}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * The pair under the hero's button (owner 2026-12-09, the approved sketch): the header row (each post's views, the
 * word under it, one arrow), then the two cards; it ends there (owner 2026-12-09: no breakdown).
 *
 * Moves: the scores count up and the lines draw from the left once, the first time the cards come on screen. The point
 * and the count of viewers still watching run off each clip's real time while it plays. The clips themselves start,
 * hold and stay still as every landing clip does (strip-clips.tsx).
 */
export function VsBoard({ entry }: { entry: VsEntry }) {
  const w = WORDS.flop;
  const root = useRef<HTMLDivElement>(null);
  const cards = useRef<HTMLDivElement>(null);
  const figures = useRef<HTMLDivElement>(null);
  const paused = usePaused();
  const reduce = usePrefersReducedMotion();
  const near = useInView(root, "120px");
  useRevealOnce(cards, figures, zeroScores, countScoresUp);

  const live = near && !paused && !reduce;
  return (
    <div ref={root}>
      <div className={v.head} data-head="">
        <div>
          <p className={v.views}>{w.views(entry.flop.views)}</p>
          <p className={v.word}>{w.flopped}</p>
        </div>
        <div>
          <p className={v.views}>{w.views(entry.hit.views)}</p>
          <p className={v.word}>{w.viral}</p>
        </div>
        <svg className={v.arrow} viewBox="0 0 48 20" aria-hidden="true">
          <path d="M3 10H42M35 3.5 42 10 35 16.5" />
        </svg>
      </div>
      <div ref={cards} className={v.cards} data-reveal="cards">
        <Card run={entry.flop} entry={entry} live={live} flop bodyRef={figures} />
        <Card run={entry.hit} entry={entry} live={live} flop={false} />
      </div>
    </div>
  );
}

"use client";

import { type CSSProperties, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { segmentsOf, yOnLine } from "../line-geometry";
import { usePaused } from "../pause";
import { MockTag } from "../proof-parts";
import { useInView, usePrefersReducedMotion } from "../use-in-view";
import { WORDS } from "../words";
import { LINE_BOX, type LoopBeat, LOOP_MS, nextBeat, pctAt, tcode } from "./loop-script";
import s from "./loop.module.css";
import type { LoopPairView } from "./loop-view";

type State = { readonly beat: LoopBeat; readonly pair: number; readonly opening: boolean };

const stay = () => () => {};

/** The next state: the beat after this one; the pair after this one at the swap; the opening replay spent at its close. */
function advance(st: State, pairs: number): State {
  const { next } = nextBeat(st.beat, st.opening);
  if (st.beat === "closing" && st.opening) return { ...st, beat: next, opening: false };
  if (st.beat === "swap") return { ...st, beat: next, pair: (st.pair + 1) % pairs };
  return { ...st, beat: next };
}

/** One post's column: its views and word over it, its clip (the still under it until it plays), its figure under it. */
function Post({
  side,
  pair,
  index,
}: {
  side: "before" | "after";
  pair: LoopPairView;
  index: number;
}) {
  const w = WORDS.loop;
  const post = pair[side];
  const word = side === "before" ? (pair.ordered ? w.before : w.flopped) : pair.ordered ? w.after : w.viral;
  return (
    <div className={s.col} data-side={side}>
      <div className={s.head}>
        <p className={s.views}>{w.views(post.views)}</p>
        <p className={s.word}>{word}</p>
      </div>
      <div className={s.phone} data-empty={post.still || post.clip ? undefined : ""}>
        {post.still && (
          // eslint-disable-next-line @next/next/no-img-element -- the post's own still; the first pair's are hinted in the head (hero-loop.tsx)
          <img src={post.still} alt="" decoding="async" fetchPriority={index === 0 ? "high" : "low"} loading={index === 0 ? "eager" : "lazy"} />
        )}
        {post.clip ? (
          <video data-src={post.clip} data-pair={index} data-side={side} muted playsInline loop preload="none" />
        ) : (
          // an example pair has no clip yet (owner 2026-12-11): an empty phone, a quiet play mark in it
          <svg className={s.play} viewBox="0 0 28 28" aria-hidden="true">
            <path d="M10 8.5v11l9-5.5z" />
          </svg>
        )}
      </div>
      <p className={s.fig}>
        <b>{post.test.stayedText}</b> <span>{w.stayed("1,000")}</span>
      </p>
    </div>
  );
}

/**
 * The hero's loop (owner 2026-12-11; script: loop-script.ts, spec docs/superpowers/specs/2026-12-11-hero-before-after-loop-design.md).
 * The server draws the first frame (both posts side by side, the panels tucked away), so nothing moves under it and the
 * frame is true before any script. In the browser the beats step on timers, written to `data-beat`; the stylesheet does
 * every move (the columns' slide and spring, the panels' pop, the ring's groups going dark at their own time). One
 * clock writes what changes every frame during the test: how far the line has drawn, the dot at its head, the ring's
 * centre, the time.
 *
 * It loops only while near the screen and not under the page's pause or reduced motion: otherwise it holds the result,
 * the clips hold their stills (`data-still` stops every transition, so nothing slides into place either).
 */
export function LoopStage({ pairs }: { pairs: readonly LoopPairView[] }) {
  const w = WORDS.loop;
  const root = useRef<HTMLDivElement>(null);
  const clipRect = useRef<SVGRectElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const centre = useRef<HTMLSpanElement>(null);
  const centreWord = useRef<HTMLSpanElement>(null);
  const paused = usePaused();
  const reduce = usePrefersReducedMotion();
  const near = useInView(root, "120px");
  const live = near && !paused && !reduce;
  const [st, setSt] = useState<State>({ beat: "result", pair: 0, opening: true });
  // what shows: the loop's beat while it runs, the result while it holds (off screen, paused, reduced motion); on its
  // way back it goes on from the beat it held at
  const beat: LoopBeat = live ? st.beat : "result";
  // the panels are hidden at the first paint (the result), so the server leaves them out: the page's markup stays light
  // (the ring alone is about a hundred paths) and they come once the page runs (true in the browser after hydration)
  const ready = useSyncExternalStore(
    stay,
    () => true,
    () => false,
  );
  const pair = pairs[st.pair] ?? pairs[0]!;
  const test = pair.before.test;
  const segs = useMemo(() => segmentsOf(test.line), [test.line]);
  const mock = pairs.some((p) => p.mock);

  // the beats: each holds its time, then the next; off screen, paused or reduced, the loop holds
  useEffect(() => {
    if (!live) return;
    const id = window.setTimeout(() => setSt((cur) => advance(cur, pairs.length)), nextBeat(st.beat, st.opening).ms);
    return () => window.clearTimeout(id);
  }, [live, st.beat, st.opening, st.pair, pairs.length]);

  // the test's clock: k from 0 to 1 over the test; before it the line is undrawn, after it whole
  useEffect(() => {
    const W = LINE_BOX.w;
    const H = LINE_BOX.h;
    const draw = (k: number) => {
      const x = k * W;
      const pct = pctAt(test.points, k * test.seconds);
      clipRect.current?.setAttribute("width", (x + 2).toFixed(2));
      if (dot.current) {
        dot.current.style.left = `${(k * 100).toFixed(2)}%`;
        dot.current.style.top = `${((yOnLine(segs, x) / H) * 100).toFixed(2)}%`;
      }
      if (time.current) time.current.textContent = tcode(k * test.seconds);
      if (centre.current) centre.current.textContent = String(Math.round(pct));
      if (centreWord.current) centreWord.current.textContent = k >= 1 ? WORDS.loop.ringStayed : WORDS.loop.ringWatching;
    };
    if (beat !== "test") {
      draw(beat === "tested" || beat === "tuck" ? 1 : 0);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / LOOP_MS.test);
      draw(k);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    draw(0);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [beat, ready, test, segs]);

  // the clips: the shown pair's load first (as soon as the page runs: the first screen on a phone), the next pair's
  // while this one is tested; the before plays from 0:00 when it stands alone, the after from 0:00 as it slides out
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const next = (st.pair + 1) % pairs.length;
    for (const v of el.querySelectorAll<HTMLVideoElement>("video[data-src]")) {
      const p = Number(v.dataset.pair);
      const before = v.dataset.side === "before";
      const load = live && (p === st.pair || (p === next && (beat === "test" || beat === "tested")));
      if (load && !v.getAttribute("src")) {
        v.addEventListener("playing", () => v.setAttribute("data-on", ""), { once: true });
        v.preload = "auto";
        v.src = v.dataset.src!;
      }
      const shown = p === st.pair && (before ? beat !== "swap" : beat === "result" || beat === "closing");
      if (shown && live) {
        if ((before && beat === "solo") || (!before && beat === "result" && !st.opening)) v.currentTime = 0;
        v.play().catch(() => {});
      } else {
        v.pause();
      }
    }
  }, [beat, st.pair, st.opening, live, pairs.length]);

  return (
    <div
      ref={root}
      className={s.stage}
      data-beat={beat}
      data-still={live ? undefined : ""}
      data-loop=""
      data-mock={mock ? "" : undefined}
      role="group"
      aria-label={w.label}
    >
      <ul className={s.sr}>
        {pairs.map((p) => (
          <li key={p.key}>{w.pair(p.before.views, p.before.test.stayedText, p.after.views, p.after.test.stayedText, "1,000", p.before.test.sentence)}</li>
        ))}
      </ul>

      <div className={s.posts} aria-hidden="true">
        {pairs.map((p, i) => (
          <div key={p.key} className={s.pair} data-active={i === st.pair ? "" : undefined}>
            <Post side="after" pair={p} index={i} />
            <Post side="before" pair={p} index={i} />
          </div>
        ))}

        {/* the panels beside the lone before: the shown pair's test, the app's own pieces cut down */}
        {ready && (
        <div className={s.mid}>
          <div className={s.side} data-s="l">
            <div className={s.panel} data-p="ring">
              <div className={s.ring}>
                <svg viewBox={`0 0 ${test.ring.size} ${test.ring.size}`} fill="none" strokeLinecap="round" strokeWidth={test.ring.dot} strokeDasharray="0 1">
                  {test.ring.wedges.map((wg, k) => (
                    <g key={k} data-look={wg.look} style={wg.at == null ? undefined : ({ "--at": wg.at } as CSSProperties)}>
                      {wg.arcs.map((a, j) => (
                        <path key={j} d={a.d} pathLength={a.n - 0.5} />
                      ))}
                    </g>
                  ))}
                </svg>
                <p className={s.centre}>
                  <b>
                    <span ref={centre}>100</span>
                    <small>%</small>
                  </b>
                  <span ref={centreWord}>{w.ringWatching}</span>
                </p>
              </div>
            </div>

            <div className={s.panel} data-p="line">
              <p className={s.ph}>
                <span>{w.watching}</span>
                <span ref={time}>{tcode(0)}</span>
              </p>
              <div className={s.plot}>
                <svg viewBox={`0 0 ${LINE_BOX.w} ${LINE_BOX.h}`} preserveAspectRatio="none">
                  <defs>
                    <clipPath id={`lc-${pair.key}`}>
                      <rect ref={clipRect} x={-2} y={-4} width={0} height={LINE_BOX.h + 8} />
                    </clipPath>
                  </defs>
                  <path className={s.base} d={`M0 ${LINE_BOX.h - 0.5}H${LINE_BOX.w}`} />
                  <g clipPath={`url(#lc-${pair.key})`}>
                    <path className={s.area} d={test.area} />
                    <path className={s.stroke} d={test.line} vectorEffect="non-scaling-stroke" />
                  </g>
                </svg>
                <span ref={dot} className={s.dot} />
              </div>
            </div>
          </div>

          <div className={s.side} data-s="r">
            <div className={s.panel} data-p="rows">
              <p className={s.rh}>{w.left}</p>
              <ul className={s.rows}>
                {test.left.map((g) => (
                  <li key={g.name} data-look={g.look}>
                    <i />
                    <span>{g.name}</span>
                  </li>
                ))}
              </ul>
              <p className={s.rh}>{w.kept}</p>
              <ul className={s.rows}>
                {test.kept.map((g) => (
                  <li key={g.name} data-look="w">
                    <i />
                    <span>{g.name}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className={s.panel} data-p="moment">
              <p className={s.moment}>{test.sentence}</p>
            </div>
          </div>
        </div>
        )}
      </div>

      {/* the page's Example tag (proof-parts.tsx) on a loop of example pairs: their numbers are made up */}
      {mock && <MockTag className={s.tag} />}
    </div>
  );
}

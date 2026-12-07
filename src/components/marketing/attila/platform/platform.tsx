"use client";

import { type ComponentType, type CSSProperties, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import styles from "../landing.module.css";
import { usePaused } from "../pause";
import { PauseControl } from "../pause-control";
import { usePrefersReducedMotion } from "../use-in-view";
import { WORDS } from "../words";
import { WAIT as AUDIENCE_WAIT } from "./panels/audience-engine";
import { AudiencePanel } from "./panels/audience";
import { END as REMIX_END } from "./panels/remix-engine";
import { RemixPanel } from "./panels/remix";
import { DUR as SCROLL_DUR } from "./panels/scroll-engine";
import { ScrollPanel } from "./panels/scroll";
import { StrategistPanel } from "./panels/strategist";
import pf from "./platform.module.css";
import type { PanelProps } from "./use-panel-engine";

/*
 * The platform: one stage that plays its chapters in turn, as a story does. On every width the panels stand in the
 * same place and only the active one shows; its chapter moves on by itself once its panel has played (`dwell`), and
 * a progress line fills over that time. From 1200 px the titles stand on the left of a 680 x 640 stage, each the way
 * in to its chapter; below that a row of segments over the stage is the way in, and only the active title shows.
 * A chosen chapter stays: the story stops moving on after the visitor picks one. Nothing plays off screen, while the
 * page is paused (pause.ts; the story's one pause control, keyboard only) or with reduced motion, where every panel
 * holds its final frame and the story does not move on.
 *
 * The panels' words are the app's own screens for the example account; the page's words (titles, lines) come from
 * words.ts. Each panel is its own file in panels/, with its player beside it.
 */

type ChapterId = (typeof WORDS.platform.chapters)[number]["id"];
/** Each chapter's panel and how long it stands on stage before the next (ms): its panel's play, then a beat to read.
    A chapter without a panel does not compile. */
const PANELS: { readonly [K in ChapterId]: { cls: string; Panel: ComponentType<PanelProps>; dwell: number } } = {
  scroll: { cls: "pn-drop", Panel: ScrollPanel, dwell: SCROLL_DUR + 1200 },
  audience: { cls: "pn-aud", Panel: AudiencePanel, dwell: AUDIENCE_WAIT + 5000 },
  strategist: { cls: "pn-ask", Panel: StrategistPanel, dwell: 6000 },
  remix: { cls: "pn-chat", Panel: RemixPanel, dwell: REMIX_END + 1500 },
};
const CHAPTERS = WORDS.platform.chapters;
const N = CHAPTERS.length;
/** How long chapter `i` stands on stage before the story moves on (ms). */
export const dwellOf = (i: number) => PANELS[CHAPTERS[i]!.id].dwell;

/** The platform: the head, then the chapters (title, line, panel) on one stage that plays them in turn. */
export function Platform() {
  const reduced = usePrefersReducedMotion();
  const paused = usePaused();
  const storyRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);
  /* the story is on screen */
  const [onStage, setOnStage] = useState(false);
  /* the visitor picked a chapter: it stays */
  const [held, setHeld] = useState(false);

  useEffect(() => {
    const story = storyRef.current;
    if (!story || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOnStage(!!e?.isIntersecting), { threshold: 0.35 });
    io.observe(story);
    return () => io.disconnect();
  }, []);

  const playing = !reduced && !paused && onStage;
  const moving = playing && !held;

  /* the story moves on once the active chapter has stood its time; a pause keeps what is left of that time */
  const left = useRef(dwellOf(0));
  useEffect(() => {
    left.current = dwellOf(active);
  }, [active]);
  useEffect(() => {
    if (!moving) return;
    const start = performance.now();
    const t = window.setTimeout(() => setActive((a) => (a + 1) % N), left.current);
    return () => {
      window.clearTimeout(t);
      left.current = Math.max(0, left.current - (performance.now() - start));
    };
  }, [moving, active]);

  /* a title or a segment is the way in: it shows its chapter, and the story stops moving on */
  const go = (i: number) => {
    setHeld(true);
    setActive(i);
  };

  const progress = { "--dwell": `${dwellOf(active)}ms` } as CSSProperties;

  return (
    <section id="platform" className={styles.sec} aria-labelledby="attila-platform">
      <h2 id="attila-platform" className={cn(styles.h2, pf.title)}>
        {WORDS.platform.title} <span className={styles.dim}>{WORDS.platform.titleEnd}</span>
      </h2>
      <div
        ref={storyRef}
        className={pf.platform}
        data-active={active}
        data-auto={(!held && !reduced) || undefined}
        data-moving={moving || undefined}
        data-held={held || undefined}
        style={progress}
      >
        <div className="pf-pin">
          <PauseControl className={pf.pz} />
          <div className="pf-bars">
            {CHAPTERS.map((c, i) => (
              <button
                key={c.id}
                type="button"
                className={cn("pf-bar", i === active && "on", i < active && "done")}
                aria-label={c.title}
                aria-current={i === active ? "step" : undefined}
                onClick={() => go(i)}
              >
                <i key={i === active ? "on" : "off"} />
              </button>
            ))}
          </div>
          {CHAPTERS.map((c, i) => {
            const { cls, Panel } = PANELS[c.id];
            const on = i === active;
            const play = playing && on;
            return (
              <article key={c.id} className={cn("pf-ch", on && "on")} data-chapter={c.id}>
                <div className="pf-tx">
                  <h3>
                    <button type="button" aria-current={on ? "step" : undefined} onClick={() => go(i)}>
                      {c.title}
                    </button>
                  </h3>
                  <p>{c.line}</p>
                  {on && <i className="pf-prog" aria-hidden="true" />}
                </div>
                <div className={cn("pf-pn", cls)} data-playing={play || undefined}>
                  <Panel active={play} reduced={reduced} />
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

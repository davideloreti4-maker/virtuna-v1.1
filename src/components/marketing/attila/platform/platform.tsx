"use client";

import { type ComponentType, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

import styles from "../landing.module.css";
import { usePaused } from "../pause";
import { PauseControl } from "../pause-control";
import { usePrefersReducedMotion } from "../use-in-view";
import { WORDS } from "../words";
import { AudiencePanel } from "./panels/audience";
import { BrainPanel } from "./panels/brain";
import { DiscoverPanel } from "./panels/discover";
import { RemixPanel } from "./panels/remix";
import { ScrollPanel } from "./panels/scroll";
import { StrategistPanel } from "./panels/strategist";
import pf from "./platform.module.css";
import type { PanelProps } from "./use-panel-engine";

/*
 * The platform, the prototype's scroll story (s5.js "the controller", s5.css "1 · the platform"). From 1200 px wide: the
 * six titles on the left and one sticky 680 x 640 stage on the right that crossfades to the active chapter's panel;
 * the scroll through the runway (about a screen per chapter) picks the title, and a title is also a way in. Below
 * 1200 px the chapters stack and each panel plays while it is on screen. Only the active (desktop) or visible
 * (stacked) panel plays, and none while the page is paused (pause.ts; the story's one pause control, keyboard only, sits
 * at the stage's top-right corner); with reduced motion every panel holds its final frame.
 *
 * The panels' words are the app's own screens for the example account; the page's words (titles, lines, the brain's
 * caption) come from words.ts. Each panel is its own file in panels/, with its player beside it.
 */

type ChapterId = (typeof WORDS.platform.chapters)[number]["id"];
/** Each chapter's panel, keyed by its id: a chapter without a panel does not compile. */
const PANELS: { readonly [K in ChapterId]: { cls: string; Panel: ComponentType<PanelProps> } } = {
  audience: { cls: "pn-aud", Panel: AudiencePanel },
  scroll: { cls: "pn-drop", Panel: ScrollPanel },
  brain: { cls: "pn-brain", Panel: BrainPanel },
  discover: { cls: "pn-disc", Panel: DiscoverPanel },
  remix: { cls: "pn-chat", Panel: RemixPanel },
  strategist: { cls: "pn-ask", Panel: StrategistPanel },
};
const CHAPTERS = WORDS.platform.chapters;
const N = CHAPTERS.length;

/* the scroll story needs the titles beside the stage: 1200 px */
const DESK = "(min-width: 1200px)";
const subscribeDesk = (notify: () => void) => {
  const mq = window.matchMedia(DESK);
  mq.addEventListener("change", notify);
  return () => mq.removeEventListener("change", notify);
};
const useDesk = () =>
  useSyncExternalStore(
    subscribeDesk,
    () => window.matchMedia(DESK).matches,
    () => false,
  );

/** Where the runway stands: its box, the pin's sticky top, and how far it scrolls. */
function runway(story: HTMLElement, pin: HTMLElement) {
  const r = story.getBoundingClientRect();
  const top = parseFloat(getComputedStyle(pin).top) || 88;
  return { r, top, total: Math.max(1, r.height - pin.offsetHeight) };
}
const lowestBit = (mask: number) => 31 - Math.clz32(mask & -mask);

/** The platform: the head, then the six chapters (title, line, panel), as a scroll story from 1200 px. */
export function Platform() {
  const reduced = usePrefersReducedMotion();
  const paused = usePaused();
  const desk = useDesk();
  const storyRef = useRef<HTMLDivElement | null>(null);
  const pinRef = useRef<HTMLDivElement | null>(null);
  const panes = useRef<(HTMLDivElement | null)[]>([]);
  const [active, setActive] = useState(0);
  /* desktop: the story is on screen */
  const [onStage, setOnStage] = useState(false);
  /* stacked: bit i is set while chapter i's panel is on screen */
  const [seen, setSeen] = useState(0);

  /* desktop: the scroll through the runway picks the title; the progress line follows it */
  useEffect(() => {
    const story = storyRef.current;
    const pin = pinRef.current;
    if (!desk || !story || !pin) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const { r, top, total } = runway(story, pin);
      const p = Math.max(0, Math.min(1, (top - r.top) / total));
      pin.style.setProperty("--p", p.toFixed(4));
      setActive(Math.min(N - 1, Math.floor(p * N)));
      setOnStage(r.top < window.innerHeight && r.bottom > 0);
    };
    const ask = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    ask();
    return () => {
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
      if (raf) cancelAnimationFrame(raf);
      pin.style.removeProperty("--p");
    };
  }, [desk]);

  /* stacked: each panel plays while it is on screen; the current title stays while its panel is on screen, else it
     moves to the first one that is */
  useEffect(() => {
    const els = panes.current;
    if (typeof IntersectionObserver === "undefined") return;
    let mask = 0;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const i = els.indexOf(e.target as HTMLDivElement);
          if (i >= 0) mask = e.isIntersecting ? mask | (1 << i) : mask & ~(1 << i);
        }
        setSeen(mask);
        if (!desk && mask) setActive((a) => (mask & (1 << a) ? a : lowestBit(mask)));
      },
      { threshold: 0.25 },
    );
    els.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [desk]);

  /* a title is also a way in: on desktop it scrolls the runway to its step; stacked, it brings its panel into view */
  const go = useCallback(
    (i: number) => {
      const story = storyRef.current;
      const pin = pinRef.current;
      const behavior: ScrollBehavior = reduced ? "auto" : "smooth";
      if (desk && story && pin) {
        const { r, top, total } = runway(story, pin);
        window.scrollTo({ top: window.scrollY + r.top - top + ((i + 0.5) / N) * total, behavior });
        return;
      }
      setActive(i);
      panes.current[i]?.scrollIntoView?.({ block: "nearest", behavior });
    },
    [desk, reduced],
  );

  return (
    <section id="platform" className={styles.sec} aria-labelledby="attila-platform">
      <p className={styles.label}>{WORDS.labels.platform}</p>
      <h2 id="attila-platform" className={cn(styles.h2, pf.title)}>
        {WORDS.platform.title} <span className={styles.dim}>{WORDS.platform.titleEnd}</span>
      </h2>
      <div ref={storyRef} className={pf.platform} data-active={active}>
        <div ref={pinRef} className="pf-pin">
          <PauseControl className={pf.pz} />
          <i className="pf-rail" aria-hidden="true">
            <b />
          </i>
          {CHAPTERS.map((c, i) => {
            const { cls, Panel } = PANELS[c.id];
            const on = i === active;
            const play = !reduced && !paused && (desk ? onStage && on : (seen & (1 << i)) !== 0);
            return (
              <article key={c.id} className={cn("pf-ch", on && "on")} data-i={i} data-chapter={c.id}>
                <div className="pf-tx">
                  <h3>
                    <button type="button" aria-current={on ? "step" : undefined} onClick={() => go(i)}>
                      {c.title}
                    </button>
                  </h3>
                  <p>{c.line}</p>
                </div>
                <div
                  ref={(el) => {
                    panes.current[i] = el;
                  }}
                  className={cn("pf-pn", cls)}
                  data-playing={play || undefined}
                >
                  <Panel active={play} reduced={reduced} near={desk ? onStage && Math.abs(i - active) <= 1 : undefined} />
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

"use client";

import Image from "next/image";
import { type ComponentType, type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

import styles from "../landing.module.css";
import { SAMPLE } from "../sample";
import { usePrefersReducedMotion } from "../use-in-view";
import { WORDS } from "../words";
import { BY_SHARE, CLIP, END, NAME, tc } from "./panel-kit";
import { AudiencePanel } from "./panels/audience";
import { ScrollPanel } from "./panels/scroll";
import pf from "./platform.module.css";
import type { PanelProps } from "./use-panel-engine";

/*
 * The platform, the prototype's scroll story (s5.js "the controller", s5.css "1 · the platform"). From 1200 px wide: the
 * six titles on the left and one sticky 680 x 640 stage on the right that crossfades to the active chapter's panel;
 * the scroll through the runway (about a screen per chapter) picks the title, and a title is also a way in. Below
 * 1200 px the chapters stack and each panel plays while it is on screen. Only the active (desktop) or visible
 * (stacked) panel plays; with reduced motion every panel holds its final frame.
 *
 * The panels' words are the app's own screens for the example account; the page's words (titles, lines, the brain's
 * caption) come from words.ts. Panels 1 and 2 move (panels/); 3 to 6 are their final frames here until Task 7.
 */

/** Share still watching at second t (the curve, read between its whole seconds). */
const watching = (t: number) => {
  const k = Math.max(0, Math.min(CLIP, t));
  const i = Math.min(CLIP - 1, Math.floor(k));
  const a = SAMPLE.curve[i] ?? 0;
  const b = SAMPLE.curve[i + 1] ?? a;
  return a + (b - a) * (k - i);
};

const MARK_D =
  "M50.00 91.50 Q44.99 69.59 39.04 52.08 Q38.40 50.20 37.09 48.70 Q24.90 34.80 8.43 19.50 Q31.07 26.47 50.00 30.10 Q68.93 26.47 91.57 19.50 Q75.10 34.80 62.91 48.70 Q61.60 50.20 60.96 52.08 Q55.01 69.59 50.00 91.50 Z";

/** "Attila", as the app's chat signs an answer: the mark (coral) and the name. */
function Who() {
  return (
    <p className="ch-m">
      <svg className="amk" viewBox="8.43 19.5 83.14 72" aria-hidden="true">
        <path fill="currentColor" d={MARK_D} />
      </svg>
      <b>Attila</b>
    </p>
  );
}

const SIM_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 12h4l2.2-4.5 4.2 9 2.2-4.5H21" />
  </svg>
);
const SEND_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 19V5M6 11l6-6 6 6" />
  </svg>
);

/* ── 3 · what holds attention: four signals against rest, held at 0:07 (focus at its highest) ── */
const SIGNALS: readonly { name: string; what: string; keys: readonly (readonly [number, number])[] }[] = [
  { name: "Eyes", what: "what there is to look at", keys: [[0, 0.05], [2, 0], [3.5, 0.25], [5, 0.7], [7, 0.85], [10, 0.55], [16, 0.5], [20, 0.35], [23, 0.18], [26, 0.32], [29, 0.4]] },
  { name: "Focus", what: "how closely they follow", keys: [[0, 0], [2, -0.16], [3, -0.1], [5, 0.6], [7, 0.95], [10, 0.62], [15, 0.3], [19, 0], [23, -0.42], [26, -0.16], [29, 0]] },
  { name: "Feeling", what: "how much it moves them", keys: [[0, 0.1], [3, 0.04], [6, 0.3], [8, 0.42], [12, 0.55], [16, 0.45], [20, 0.25], [24, 0.14], [29, 0.3]] },
  { name: "Wandering", what: "how far the mind drifts", keys: [[0, 0.35], [2, 0.62], [3, 0.55], [5, 0], [7, -0.55], [11, -0.45], [16, -0.1], [20, 0.25], [23, 0.56], [26, 0.34], [29, 0.1]] },
];
const BRAIN_AT = 7;
/** A signal's value at second t: eased between its keys (s5.js `at`). */
function level(keys: readonly (readonly [number, number])[], t: number) {
  const first = keys[0]!;
  if (t <= first[0]) return first[1];
  for (let i = 1; i < keys.length; i++) {
    const [b, vb] = keys[i]!;
    if (t <= b) {
      const [a, va] = keys[i - 1]!;
      const s = (1 - Math.cos((Math.PI * (t - a)) / (b - a))) / 2;
      return va + (vb - va) * s;
    }
  }
  return keys.at(-1)![1];
}

function BrainPanel() {
  const X = (t: number) => 4 + (t / CLIP) * 124;
  const Y = (v: number) => 20 - v * 15;
  const x = X(BRAIN_AT).toFixed(2);
  return (
    <>
      <div
        className="br"
        role="img"
        aria-label={`${NAME}’s video playing beside a model of her viewers’ attention. In the first three seconds their minds drift and a third of them leave; at 0:07 focus is at its highest; at 0:23 at its lowest.`}
      >
        <div className="br-head">
          <div className="br-vid">
            <Image src="/landing/clip-f7.jpg" alt="" fill sizes="76px" />
            <Image src="/landing/creator.jpg" alt="" fill sizes="76px" />
          </div>
          <div className="br-now">
            <p className="br-at">
              At <b className="num">{tc(BRAIN_AT)}</b>
              <span className="br-key">
                calm
                <i />
                active
              </span>
            </p>
            <p className="br-read">Focus is at its highest.</p>
            <div className="br-bar">
              <i style={{ width: `${((BRAIN_AT / CLIP) * 100).toFixed(2)}%` }} />
            </div>
          </div>
        </div>
        <div className="br-gl">
          <div className="br-fb" aria-hidden="true">
            <Image src="/landing/brain-m-light-rest.png" alt="" fill sizes="(min-width: 1024px) 600px, 330px" />
            <Image className="lit" src="/landing/brain-m-light.png" alt="" fill sizes="(min-width: 1024px) 600px, 330px" />
          </div>
        </div>
        <div className="br-rows">
          {SIGNALS.map((s, k) => {
            let d = "";
            for (let t = 0; t <= CLIP + 0.001; t += 0.25) d += `${d ? "L" : "M"}${X(t).toFixed(2)} ${Y(level(s.keys, t)).toFixed(2)}`;
            const v = level(s.keys, BRAIN_AT);
            const id = `attila-brc${k}`;
            return (
              <div key={s.name} className="br-row">
                <p>
                  <b>{s.name}</b>
                  <span>{s.what}</span>
                </p>
                <svg viewBox="0 0 132 40" aria-hidden="true">
                  <defs>
                    <clipPath id={id}>
                      <rect x="-4" y="-12" width={(X(BRAIN_AT) + 4).toFixed(2)} height="64" />
                    </clipPath>
                  </defs>
                  <line className="rest" x1="4" x2="128" y1="20" y2="20" />
                  <path className="all" d={d} />
                  <path className="past" d={d} clipPath={`url(#${id})`} />
                  <line className="mk" x1={x} x2={x} y1="1" y2="39" />
                  <circle className="dot" r="3.3" cx={x} cy={Y(v).toFixed(2)} />
                </svg>
                <em>{v > 0.06 ? "above rest" : v < -0.06 ? "below rest" : "at rest"}</em>
              </div>
            );
          })}
        </div>
      </div>
      <p className="br-note">
        {WORDS.platform.chapters[2].caption} <span>Brain surface: “Brain” by dgallichan, CC BY 4.0.</span>
      </p>
    </>
  );
}

/* ── 4 · what's blowing up: proven videos in the niche, the app's Home row (two rows on desktop, drifting later) ── */
const PROVEN: readonly (readonly [string, number, string])[] = [
  ["c15", 10, "I fed four people for a week on $40."],
  ["c8", 27, "One pot of noodles, five lunches, $6 total."],
  ["c5", 16, "Date night at home for $12."],
  ["c2", 34, "POV: it’s the night before payday."],
  ["c4", 12, "Ranking every cereal I can afford."],
  ["c11", 21, "Cooking for one, with a very judgy cat."],
  ["c7", 9, "My $3 café breakfast, made at home."],
  ["c13", 14, "The grocery run I do before work."],
];
function Track({ list, back }: { list: typeof PROVEN; back?: boolean }) {
  // each row twice over, so its drift (Task 7) can loop without a seam; the second copy is hidden from readers
  const cards = [...list.map((c) => [c, false] as const), ...list.map((c) => [c, true] as const)];
  return (
    <div className={cn("dv-tr", back && "dv-back")} aria-hidden={back || undefined}>
      {cards.map(([[img, x, title], dup], i) => (
        <article key={i} className="dv-c" aria-hidden={dup || undefined}>
          <div className="dv-i">
            <Image src={`/landing/${img}.jpg`} alt="" fill sizes="(min-width: 1024px) 184px, 136px" />
          </div>
          <h3>{title}</h3>
          <div className="dv-f">
            <span>
              <b>
                <i>▲</i> {x}×
              </b>{" "}
              usual
            </span>
            <em>Remix</em>
          </div>
        </article>
      ))}
    </div>
  );
}
function DiscoverPanel() {
  return (
    <div className="dv" aria-label={`Proven videos in ${NAME}’s niche`} role="group">
      <Track list={PROVEN} />
      <Track list={[...PROVEN.slice(4), ...PROVEN.slice(0, 4)]} back />
    </div>
  );
}

/* ── 5 · make it yours: proven videos, the remix, the script, then five openings scored on her viewers ── */
const GAUGE_C = 2 * Math.PI * 16;
const GAUGE_A = (GAUGE_C * 300) / 360;
function Gauge({ score }: { score: number }) {
  return (
    <div className="ch-g">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle className="tr" cx="20" cy="20" r="16" style={{ strokeDasharray: `${GAUGE_A.toFixed(2)} ${GAUGE_C.toFixed(2)}` }} />
        <circle className="ar" cx="20" cy="20" r="16" style={{ strokeDasharray: `${((GAUGE_A * score) / 100).toFixed(2)} ${GAUGE_C.toFixed(2)}` }} />
      </svg>
      <b>{score}</b>
    </div>
  );
}
const On = ({ children }: { children: ReactNode }) => (
  <div className="ch-st on">
    <div>{children}</div>
  </div>
);
const SCRIPT: readonly (readonly [string, string])[] = [
  ["0:03", "My flatmates are nursing students. They think food is optional. I am not. So I went to the store with forty dollars in cash and a list that doesn’t include joy."],
  ["0:15", "Most people buy chicken. Chicken costs money. I bought lentils. Two kilos. And rice. And eggs. That is it. It is not exciting. It is fuel."],
  ["0:40", "We ate. We lived. The math works. You can do this if you stop buying snacks."],
  ["0:50", "Comment your weekly grocery budget. I will tell you if it is realistic."],
];
function RemixPanel() {
  const scores = SAMPLE.hooks.map((x) => x.score).join(", ");
  const source = "I fed four people for a week on $40. Here is every receipt.";
  return (
    <div
      className="ch"
      role="group"
      aria-label={`A chat with Attila: ${NAME} remixes a video that got ten times its creator’s average views. Attila gives the hook and its four beats, a timed script, then five openings scored on her viewers: ${scores}.`}
    >
      <div className="ch-th">
        <div className="ch-col">
          <div className="ch-in on">
            <div>
              <p className="ch-u">
                <span>Find proven meal prep videos</span>
              </p>
            </div>
          </div>
          <div className="ch-in on">
            <div>
              <Who />
              <div className="ch-pv">
                {PROVEN.slice(0, 3).map(([img, x, title], i) => (
                  <div key={img} className="ch-pc">
                    <Image src={`/landing/${img}.jpg`} alt="" width={240} height={300} sizes="(min-width: 1024px) 200px, 110px" />
                    <b>{title}</b>
                    <span>{["@lowbudget", "@ren.eats", "@two.plates"][i]}</span>
                    <em>
                      <i>▲</i> {x}× <s>usual</s>
                    </em>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="ch-in on">
            <div>
              <p className="ch-u">
                <span>Remix this for me: “{source}”</span>
              </p>
            </div>
          </div>
          <div className="ch-in on">
            <div>
              <Who />
              <div className="ch-card ch-rx">
                <div className="ch-src">
                  <Image src="/landing/c15.jpg" alt="" width={76} height={100} />
                  <p>
                    <b>@lowbudget</b>
                    <span>10× their average · 154K views</span>
                  </p>
                </div>
                <On>
                  <p className="ch-rq">“{source}”</p>
                </On>
                {["The receipt", "The $40 rule", "One shop", "Five dinners"].map((beat, i) => (
                  <On key={beat}>
                    <p className="ch-bt">
                      <i>{i + 1}</i>
                      {beat}
                    </p>
                  </On>
                ))}
                <On>
                  <span className="ch-go">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M7 3.5h7.5L19 8v11a1.5 1.5 0 0 1-1.5 1.5h-10.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z" />
                      <path d="M14.5 3.5V8H19" />
                      <path d="M9 12.5h6M9 16h4" />
                    </svg>
                    <b>Script it</b>
                  </span>
                </On>
              </div>
            </div>
          </div>
          <div className="ch-in on">
            <div>
              <p className="ch-u">
                <span>Script it</span>
              </p>
            </div>
          </div>
          <div className="ch-in on">
            <div>
              <Who />
              <div className="ch-card ch-sc">
                <div className="ch-sch">
                  <b>Script</b>
                  <span className="num">1:00</span>
                </div>
                <On>
                  <div className="ch-sl">
                    <span className="num">0:00</span>
                    <div>
                      <p>{SAMPLE.hooks[0]?.text}</p>
                      <span className="ch-sim">
                        {SIM_ICON}
                        Simulate the opening
                      </span>
                    </div>
                  </div>
                </On>
                {SCRIPT.map(([t, line]) => (
                  <On key={t}>
                    <div className="ch-sl">
                      <span className="num">{t}</span>
                      <div>
                        <p>{line}</p>
                      </div>
                    </div>
                  </On>
                ))}
              </div>
            </div>
          </div>
          <div className="ch-in on">
            <div>
              <p className="ch-u">
                <span>Give me 5 hooks for it</span>
              </p>
            </div>
          </div>
          <div className="ch-in on">
            <div>
              <Who />
              <div className="ch-card ch-hk">
                <div className="ch-hkh">
                  <span>Would stop to watch</span>
                  <span>of every 100 viewers</span>
                </div>
                {SAMPLE.hooks.map((hk) => (
                  <div key={hk.score} className="ch-st ch-hr on">
                    <div>
                      <Gauge score={hk.score} />
                      <p>{hk.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="ch-cmp">
        <div className="ch-f">
          <span className="ch-tx ch-empty">
            <span>Message Attila</span>
          </span>
          <i className="ch-send">{SEND_ICON}</i>
        </div>
        <div className="ch-sk">
          {["Simulate", "Hooks", "Script", "Remix", "More"].map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── 6 · your strategist: the result and the question at the top, the whole answer and the fix under them ── */
function StrategistPanel() {
  const X = (t: number) => (t / CLIP) * 290;
  const Y = (v: number) => 8 + (1 - v) * 150;
  const pts = (from: number, to: number) => {
    let d = "";
    for (let t = from; t <= to + 1e-6; t += 0.5) d += `${d ? " L" : "M"}${X(t).toFixed(1)} ${Y(watching(t)).toFixed(1)}`;
    return d;
  };
  const left3 = Math.round((1 - (SAMPLE.curve[3] ?? 1)) * 1000);
  const gone3 = BY_SHARE.filter((g) => g.goneBy === 3).map((g) => g.name);
  const best = SAMPLE.hooks[0]?.text ?? "";
  return (
    <div
      className="sg"
      role="group"
      aria-label={`${NAME} asks Attila why her viewers scrolled at 0:03 of her last video. Attila answers: a third left before anything was on screen, while she said hello, and four groups did not wait. It suggests opening on the receipt instead.`}
    >
      <div className="sg-th">
        <div className="sg-ctx">
          <Image src="/landing/clip-f2.jpg" alt="" width={72} height={96} />
          <p>
            <b>A third leave by 0:03.</b>
            <span>
              Your last video. {END} of 1,000 watched to the end.
            </span>
          </p>
        </div>
        <p className="ch-u sg-q">
          <span>Why did they scroll at 0:03?</span>
        </p>
        <div className="sg-in on">
          <div>
            <Who />
            <p className="sg-p">
              A third left before anything was on screen. You say hello first, and four groups don’t wait:{" "}
              {`${gone3.slice(0, -1).join(", ")} and ${gone3.at(-1)}`}.
            </p>
            <div className="sg-st on">
              <div>
                <div className="sg-curve" aria-hidden="true">
                  <svg viewBox="0 0 290 100" preserveAspectRatio="none" aria-hidden="true">
                    <rect className="band" x="0" y="0" width={X(3).toFixed(1)} height="100" />
                    <path className="area" d={`${pts(0, CLIP)} L290 100 L0 100 Z`} />
                    <path className="ln" d={pts(3, CLIP)} />
                    <path className="hot" d={pts(0, 3)} />
                  </svg>
                  <span style={{ left: 0 }}>0:00</span>
                  <span className="lb">0:03 · {left3} left</span>
                  <span style={{ right: 0 }}>{tc(CLIP)}</span>
                </div>
              </div>
            </div>
            <p className="sg-p sg-p2">Open on the receipt instead, and say hello later.</p>
            <div className="sg-st on">
              <div>
                <div className="sg-fix">
                  <p>“{best}”</p>
                  <span className="ch-sim">
                    {SIM_ICON}
                    Simulate the new opening
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="sg-cmp">
        <span>Message Attila</span>
        <i className="ch-send">{SEND_ICON}</i>
      </div>
    </div>
  );
}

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
      <h2 id="attila-platform" className={cn(styles.h2, pf.title)}>
        {WORDS.platform.title}
      </h2>
      <div ref={storyRef} className={pf.platform} data-active={active}>
        <div ref={pinRef} className="pf-pin">
          <i className="pf-rail" aria-hidden="true">
            <b />
          </i>
          {CHAPTERS.map((c, i) => {
            const { cls, Panel } = PANELS[c.id];
            const on = i === active;
            const play = !reduced && (desk ? onStage && on : (seen & (1 << i)) !== 0);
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

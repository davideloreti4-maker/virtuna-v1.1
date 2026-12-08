/**
 * Section 1's story, as a pure timeline: one loop of the app's own screens for the example account (owner page sketch,
 * round 2, 2026-12-08). Discover's Outliers (discover-next/discover-screen.tsx) scrolls to its second row; she taps the
 * $40 video; its page slides in (video-screen.tsx); "Remix this"; the sheet "What do you want to make from this?"
 * (remix-sheet.tsx) takes her brief; "Remix" opens a new chat with the video's link (video-next.tsx leaveRemixFrom);
 * the remix card lands (thread-next/remix-answer.tsx); she taps "Simulate the hook", it runs, and the gauge fills to 64
 * "would stop to watch" (sample.ts hooks[0]). The view then closes in on the card, so 64 reads on a phone.
 *
 * `stealAt(t)` is everything the window shows at `t` seconds into the loop; the engine (steal-engine.ts) writes it to
 * the screens. Reduced motion holds `FINAL`, the card with its number.
 */
import { SAMPLE } from "../sample";

/** One loop, in seconds. */
export const LOOP = 13;
/** The moment reduced motion holds, and where a loop ends before it fades: the card with 64, closed in on. */
export const HOLD = 11.8;
/** The brief she types into the sheet. */
export const BRIEF = "Student meal prep";
/** The number the hook gets: the first of her five hooks, simulated (the app's remix card shows it). */
export const SCORE = SAMPLE.hooks[0]!.score;

/** The parts of the remix card, landed one after another (the app's thread rise: 0.42 s each, 70 ms apart). */
const CARD_PARTS = 5;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** 0 before `a`, 1 after `b`, linear between. */
const ramp = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** in-out cubic, the app's page slides */
const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
/** out cubic, things that arrive */
const out = (u: number) => 1 - Math.pow(1 - u, 3);
/** a press: the control held down for a quarter second from `at` */
const pressed = (t: number, at: number) => t >= at && t < at + 0.25;

export type GaugeState = "empty" | "running" | "done";

export type StealState = {
  /** the whole window's opacity (it fades in at the start of a loop and out at its end) */
  all: number;
  /** Discover: the grid's scroll (0 → 1 = its second row up), the tapped card held down */
  gridScroll: number;
  cardPress: boolean;
  /** the video's page sliding in over Discover (0 → 1), its own scroll (0 → 1), "Remix this" held down */
  video: number;
  videoScroll: number;
  remixPress: boolean;
  /** the sheet (0 → 1 up), what is typed in it, its caret, "Remix" held down */
  sheet: number;
  typed: string;
  caret: boolean;
  goPress: boolean;
  /** the new chat sliding in (0 → 1), her link landing (0 → 1), the remix card in, the thread rising to make room for
      it (0 → 1), each of its parts landing (0 → 1) */
  chat: number;
  link: number;
  card: boolean;
  rise: number;
  parts: readonly number[];
  /** the chat's title coming in, once the run has named it */
  title: number;
  /** the hook's slot: held down, its gauge's state, the number its arc stands at, and its words */
  slotPress: boolean;
  gauge: GaugeState;
  value: number;
  /** the view closing in on the card (1 → 1.15) */
  zoom: number;
};

/** Everything the window shows `t` seconds into the loop (any `t`: it wraps). */
export function stealAt(time: number): StealState {
  const t = ((time % LOOP) + LOOP) % LOOP;
  const fill = out(ramp(t, 10.1, 10.7));
  return {
    all: t < 0.3 ? t / 0.3 : 1 - ramp(t, 12.4, 12.9),
    gridScroll: ease(ramp(t, 0.8, 1.8)),
    cardPress: pressed(t, 2.2),
    video: ease(ramp(t, 2.6, 3.0)),
    videoScroll: ease(ramp(t, 3.1, 3.5)),
    remixPress: pressed(t, 3.8),
    sheet: ease(ramp(t, 4.1, 4.5)),
    typed: BRIEF.slice(0, Math.round(BRIEF.length * ramp(t, 4.7, 5.3))),
    caret: t >= 4.5 && t < 5.7 && Math.floor(t * 2) % 2 === 0,
    goPress: pressed(t, 5.7),
    chat: ease(ramp(t, 6.0, 6.4)),
    link: out(ramp(t, 6.3, 6.7)),
    card: t >= 7.2,
    rise: ease(ramp(t, 7.2, 7.6)),
    parts: Array.from({ length: CARD_PARTS }, (_, k) => out(ramp(t, 7.25 + k * 0.07, 7.67 + k * 0.07))),
    title: ease(ramp(t, 7.6, 8.0)),
    slotPress: pressed(t, 8.4),
    gauge: t >= 10.1 ? "done" : t >= 8.65 ? "running" : "empty",
    value: Math.round(SCORE * fill),
    zoom: 1 + 0.15 * ease(ramp(t, 10.9, 11.5)),
  };
}

/** What reduced motion holds, and what a visitor who stops scrolling at the end sees: the card with 64, closed in. */
export const FINAL: StealState = { ...stealAt(HOLD), all: 1 };

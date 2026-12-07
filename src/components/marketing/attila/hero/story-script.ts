/**
 * The hero's window on phones, as data (spec 2026-12-08-hero-test-story-design.md): two real screens of the app for the
 * example account, in turn. The result page plays her video from 0:00 to 0:03 and holds there (670 of 1,000 still
 * watching: a third gone); Back takes her to the chat, where she asks why and the answer ends on the fix. No DOM here:
 * story-engine.ts writes these values to story.tsx's markup.
 */
import { ASK, P1, P2 } from "../platform/panels/strategist-words";
import { at, CLIP, fmt, tcode } from "./film-script";

/** The loop, in seconds. Spans are [from, to). */
export const STORY = {
  loop: 11.6,
  /** the clip plays from 0:00 and holds here: a third have left */
  hold: 3,
  back: [3.2, 3.55],
  slide: [3.5, 3.9],
  type: [4.1, 4.6],
  send: [4.6, 4.8],
  ask: 4.8,
  p1: [5.2, 6.1],
  p2: [6.2, 6.7],
  chips: 6.8,
  fadeOut: [11.0, 11.3],
} as const;

/** Everything the two screens show at one moment. */
export type StoryFrame = {
  /** the clip's playhead (s), and whether it runs */
  vt: number;
  playing: boolean;
  /** "N of 1,000 still watching": N, as the app writes it */
  count: string;
  /** the playhead's readout over the line, "70% · 0:03" (shown while the clip runs) */
  readout: string;
  /** the playhead across the line, 0..1 */
  x: number;
  /** the named scene (0:02–0:03) lit on the line; the moment row lit */
  bandLit: boolean;
  momentLit: boolean;
  backPressed: boolean;
  /** 0: the result page; 1: the chat */
  slide: number;
  /** her question in the field as typed so far ("": the field's placeholder) */
  typed: string;
  sendPressed: boolean;
  /** her question has landed in the thread */
  asked: boolean;
  /** the answer's two sentences as written so far */
  p1: string;
  p2: string;
  /** the next-step chips under the answer */
  chips: boolean;
  /** the whole window's opacity (the loop's fade) */
  fade: number;
};

const ramp = (t: number, [a, b]: readonly [number, number]) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const inOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

/** A sentence written a word at a time between two moments: never half a word. */
export function typedAt(s: string, t: number, [a, b]: readonly [number, number]): string {
  if (t <= a) return "";
  if (t >= b) return s;
  const cut = s.slice(0, Math.round((s.length * (t - a)) / (b - a)));
  const sp = cut.lastIndexOf(" ");
  return sp > 0 ? cut.slice(0, sp) : "";
}

/** The story at `clock` seconds (any number: the loop comes round). Its last 0.3 s draw the start fading back in. */
export function storyAt(clock: number): StoryFrame {
  const L = STORY.loop;
  /* one modulo, and L added only below 0: (c % L + L) % L would turn 6.8 into 6.7999… */
  let c = clock % L;
  if (c < 0) c += L;
  const back = c >= STORY.fadeOut[1];
  const t = back ? 0 : c;
  const vt = Math.min(STORY.hold, t);
  const share = at(vt);
  const typing = t >= STORY.type[0] && t < STORY.send[1];
  return {
    vt,
    playing: t < STORY.hold,
    count: fmt(share * 1000),
    readout: `${Math.round(share * 100)}% · ${tcode(vt)}`,
    x: vt / CLIP,
    bandLit: vt >= 1.9,
    momentLit: vt >= 2,
    backPressed: t >= STORY.back[0] && t < STORY.back[1],
    slide: inOut(ramp(t, STORY.slide)),
    typed: typing ? typedAt(ASK, t, STORY.type) : "",
    sendPressed: t >= STORY.send[0] && t < STORY.send[1],
    asked: t >= STORY.ask,
    p1: typedAt(P1, t, STORY.p1),
    p2: typedAt(P2, t, STORY.p2),
    chips: t >= STORY.chips,
    fade: back ? ramp(c, [STORY.fadeOut[1], L]) : 1 - ramp(c, STORY.fadeOut),
  };
}

/** The last frame, held for reduced motion: the chat, the fix written, the chips under it. */
export const STORY_END = storyAt(STORY.chips + 1);

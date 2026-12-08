/**
 * The hero's window on phones, as data (spec 2026-12-08-hero-test-story-design.md): two real screens of the app for the
 * example account, in turn. The result page plays her video from 0:01.5 to 0:03 and holds there (670 of 1,000 still
 * watching: a third gone); Back takes her to the chat, where she asks why and the answer ends on the fix. The server
 * draws the hold (`STORY_HOLD`), so the first glance, and a page without scripts, already show the drop. No DOM here:
 * story-engine.ts writes these values to story.tsx's markup.
 */
import { ASK, P1, P2 } from "../platform/panels/strategist-words";
import { at, CLIP, fmt, tcode } from "./film-script";

/**
 * The loop, in seconds. Spans are [from, to). Retimed (owner 2026-12-08: "add a second more to the retention start
 * screen … remove a second from the end where it's just still"): the result page holds on 670 for 1.4 s before Back
 * (was 0.2 s), and the finished chat stands 2.6 s before the fade (was 4.2 s). The loop is 11.2 s (was 11.6).
 */
export const STORY = {
  loop: 11.2,
  /** where the story starts each time it comes into view, and each loop: the clip at 0:01.5, just before the drop */
  start: 1.5,
  /** the clip plays and holds here: a third have left. The server draws this moment. */
  hold: 3,
  back: [4.4, 4.75],
  slide: [4.7, 5.1],
  type: [5.3, 5.8],
  send: [5.8, 6.0],
  ask: 6.0,
  p1: [6.4, 7.3],
  p2: [7.4, 7.9],
  chips: 8.0,
  fadeOut: [10.6, 10.9],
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

/**
 * The story's own time for a clock: a clock inside the loop is taken as it is; any other comes round into
 * [start, loop), because each loop starts again at `start`, not at 0:00.
 */
export function storyTime(clock: number): number {
  const { loop: L, start: S } = STORY;
  if (clock >= 0 && clock < L) return clock;
  /* one modulo, and the span added only below 0: (c % n + n) % n would turn 6.8 into 6.7999… */
  let c = (clock - S) % (L - S);
  if (c < 0) c += L - S;
  return S + c;
}

/** The story at `clock` seconds (any number: the loop comes round). Its last 0.3 s draw the start fading back in. */
export function storyAt(clock: number): StoryFrame {
  const L = STORY.loop;
  const c = storyTime(clock);
  const back = c >= STORY.fadeOut[1];
  const t = back ? STORY.start : c;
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

/** The hold: the result page at 0:03, 670 still watching, the named scene and the moment lit. The server's frame. */
export const STORY_HOLD = storyAt(STORY.hold);
/** The last frame, held for reduced motion: the chat, the fix written, the chips under it. */
export const STORY_END = storyAt(STORY.chips + 1);

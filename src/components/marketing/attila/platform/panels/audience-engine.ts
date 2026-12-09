/**
 * Section 2's window: the app's Audience page for her account, ring first (audience-next/audience-screen.tsx,
 * ring-card.tsx, source-card.tsx, groups-card.tsx; spec 2026-12-07-audience-ring-first). The page stands at rest, the
 * ring of her 1,000 viewers whole, then scrolls to "Who they are", four groups in their own words, and back. No
 * group's sheet opens (owner 2026-12-09: the Fast scrollers sheet is off the film).
 *
 * The player writes the page's scroll as a transform and the window's fade as its opacity.
 */
import { allGroups } from "@/lib/audience-next/audience-words";

import { atOnce, rafClock } from "../panel-kit";
import type { WindowEngine } from "../../steal/steal-engine";

/** The Audience page's own words (lib/audience-next/audience-words.ts). The example account has no written read, so
    the page draws no caption, no "Ideas for them" and no texts (the app's own rule for a page with no read). */
export const WORDS_APP = {
  ringTotal: "1,000",
  /** under the list's first four rows: the rest, in place (groups-card.tsx GROUPS_FIRST): the app's own words */
  all: allGroups,
  ringUnit: "viewers",
  yourAccount: "Your account",
  source: "TikTok · read 2 Dec · 12 videos",
  tryVideo: "Try a video on them",
  whoTheyAre: "Who they are",
  shareOf: "share of your viewers",
} as const;

/** How many rows "Who they are" shows before "All 10" (audience-next/groups-card.tsx `GROUPS_FIRST`). */
export const ROWS_FIRST = 4;

/** Section 2's loop, in seconds: the page at rest, the ring whole; the page scrolled to "Who they are", four groups in
    their own words; back up; the window fades and plays again. */
export const VIEWERS = { loop: 9, down: [2.4, 3.2], up: [6.8, 7.6], fade: [8.4, 8.9] } as const;

export type ViewersState = { all: number; scroll: number };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const rampOf = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a));
const easeIO = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

/** What section 2's window shows `t` seconds into its loop: its opacity and the scroll (0 → 1). */
export function viewersAt(time: number): ViewersState {
  const V = VIEWERS;
  const t = ((time % V.loop) + V.loop) % V.loop;
  return {
    all: t < 0.3 ? t / 0.3 : 1 - rampOf(t, V.fade),
    scroll: easeIO(rampOf(t, V.down)) * (1 - easeIO(rampOf(t, V.up))),
  };
}

/**
 * Section 2's player (app-window.tsx): `viewersAt` written as the window's opacity and the page's scroll (a transform).
 * Reduced motion holds the page at rest at the top, the ring whole.
 */
export function createViewers(win: HTMLElement): WindowEngine {
  const root = win.querySelector<HTMLElement>(".ax-aud");
  const page = root?.querySelector<HTMLElement>(".ax-pg");
  const groups = root?.querySelector<HTMLElement>(".ax-groups");
  if (!root || !page || !groups) return NOOP_WINDOW;
  /* how far the page scrolls: "Who they are" up under the window's top, never past the page's end */
  const by = Math.max(0, Math.min(groups.offsetTop - 12, page.scrollHeight - root.clientHeight + 16));
  const write = (v: ViewersState) => {
    root.style.opacity = v.all.toFixed(3);
    page.style.transform = v.scroll ? `translateY(${(-by * v.scroll).toFixed(1)}px)` : "";
  };
  const jump = (v: ViewersState) => atOnce(root, [root, page], () => write(v));
  let t = 0;
  const clock = rafClock((dt) => {
    t = (t + dt / 1000) % VIEWERS.loop;
    write(viewersAt(t));
  });
  const START: ViewersState = { all: 1, scroll: 0 };
  jump(START);
  return {
    play: () => clock.start(),
    pause: () => clock.stop(),
    restart() {
      t = 0.3;
      jump(START);
    },
    finalFrame() {
      clock.stop();
      jump(START);
    },
    destroy() {
      clock.stop();
      root.style.opacity = "";
      page.style.transform = "";
    },
  };
}

const NOOP_WINDOW: WindowEngine = { play() {}, pause() {}, restart() {}, finalFrame() {}, destroy() {} };

/**
 * Section 2's window: the app's Audience page for her account, ring first (audience-next/audience-screen.tsx,
 * ring-card.tsx, source-card.tsx, groups-card.tsx; spec 2026-12-07-audience-ring-first), and one group's sheet
 * (group-sheet.tsx). The page stands at rest, the ring of her 1,000 viewers whole; Fast scrollers, the group behind "a
 * third leave by 0:03", is opened as a tap on its wedge opens it in the app: the other nine wedges step back, the
 * ring's centre says the group's count over its name, and its sheet comes up. Then the sheet closes and the page
 * scrolls to "Who they are", four groups in their own words, and back.
 *
 * The sheet's slide and the wedges' fade are the app's own motion (app.module.css); the player only says when, and
 * writes the page's scroll as a transform.
 */
import { allGroups } from "@/lib/audience-next/audience-words";

import { atOnce, BY_SHARE, FIRST_GONE, fmt, rafClock } from "../panel-kit";
import type { WindowEngine } from "../../steal/steal-engine";

/** The group whose sheet opens: the first, by share, of the groups gone by 0:03 (Fast scrollers). */
export const OPEN = BY_SHARE.findIndex((g) => g.goneBy === FIRST_GONE);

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
  judge: "How they judge a video",
  seen: "Seen in your numbers",
} as const;

/** Everything group i's sheet shows (the server markup and the cost table's piece both draw from this). */
export function sheetOf(i: number) {
  const g = BY_SHARE[i] ?? BY_SHARE[OPEN]!;
  return { name: g.name, count: `${fmt(g.share * 10)} of 1,000 viewers`, quote: `“${g.quote}”`, judge: g.judge, seen: g.seen };
}

/** How many rows "Who they are" shows before "All 10" (audience-next/groups-card.tsx `GROUPS_FIRST`). */
export const ROWS_FIRST = 4;

/** Section 2's loop (owner page sketch round 2), in seconds: the page at rest, the ring whole; Fast scrollers opened
    (its wedge lit, its count in the ring, its sheet up); the sheet closed; the page scrolled to "Who they are", four
    groups in their own words; back up; the window fades and plays again. */
export const VIEWERS = { loop: 13, open: 1.4, close: 5.6, down: [6.4, 7.2], up: [10.8, 11.6], fade: [12.4, 12.9] } as const;

export type ViewersState = { all: number; open: boolean; scroll: number };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const rampOf = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a));
const easeIO = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

/** What section 2's window shows `t` seconds into its loop: its opacity, whether the sheet is up, the scroll (0 → 1). */
export function viewersAt(time: number): ViewersState {
  const V = VIEWERS;
  const t = ((time % V.loop) + V.loop) % V.loop;
  return {
    all: t < 0.3 ? t / 0.3 : 1 - rampOf(t, V.fade),
    open: t >= V.open && t < V.close,
    scroll: easeIO(rampOf(t, V.down)) * (1 - easeIO(rampOf(t, V.up))),
  };
}

/**
 * Section 2's player (app-window.tsx): the Audience page's own motion (the sheet's slide, the wedges' fade: app.module.css)
 * set off by `viewersAt`, and the page's scroll written as a transform. Reduced motion holds the sheet open at the top.
 */
export function createViewers(win: HTMLElement): WindowEngine {
  const root = win.querySelector<HTMLElement>(".ax-aud");
  const page = root?.querySelector<HTMLElement>(".ax-pg");
  const groups = root?.querySelector<HTMLElement>(".ax-groups");
  const wedges = root ? [...root.querySelectorAll<SVGElement>("[data-wedge]")] : [];
  if (!root || !page || !groups || wedges.length !== BY_SHARE.length) return NOOP_WINDOW;
  /* how far the page scrolls: "Who they are" up under the window's top, never past the page's end */
  const by = Math.max(0, Math.min(groups.offsetTop - 12, page.scrollHeight - root.clientHeight + 16));
  let shown: boolean | null = null;
  const write = (v: ViewersState) => {
    root.style.opacity = v.all.toFixed(3);
    page.style.transform = v.scroll ? `translateY(${(-by * v.scroll).toFixed(1)}px)` : "";
    if (v.open === shown) return;
    shown = v.open;
    root.setAttribute("data-sheet", v.open ? "open" : "closed");
    wedges.forEach((w, i) => w.classList.toggle("dim", v.open && i !== OPEN));
  };
  const moving = [root, page, ...wedges, ...root.querySelectorAll<HTMLElement>(".ax-sheet, .ax-scrim, .ax-swap > *")];
  const jump = (v: ViewersState) => atOnce(root, moving as HTMLElement[], () => write(v));
  let t = 0;
  const clock = rafClock((dt) => {
    t = (t + dt / 1000) % VIEWERS.loop;
    write(viewersAt(t));
  });
  const START: ViewersState = { all: 1, open: false, scroll: 0 };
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
      jump({ all: 1, open: true, scroll: 0 });
    },
    destroy() {
      clock.stop();
      root.style.opacity = "";
      page.style.transform = "";
    },
  };
}

const NOOP_WINDOW: WindowEngine = { play() {}, pause() {}, restart() {}, finalFrame() {}, destroy() {} };

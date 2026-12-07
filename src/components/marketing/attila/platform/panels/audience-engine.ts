/**
 * Your audience: the app's Audience page for Nia's account (audience-next/audience-screen.tsx), then one group's sheet
 * (group-sheet.tsx). The page stands at rest, the ring of her 1,000 viewers whole; then Fast scrollers, the group
 * behind "a third leave by 0:03", is opened as a tap on its wedge opens it in the app: the other nine wedges step
 * back, the ring's centre says the group's count over its name, and its sheet comes up (a bottom sheet on a phone, the
 * centred dialog on a wide window). It stays open: nothing here walks from group to group by itself.
 *
 * The motion is the app's own (the sheet's slide or fade, the wedges' fade), written in app.module.css; the player only
 * says when: a short wait, then `data-sheet="open"` on the screen.
 */
import { atOnce, BY_SHARE, FIRST_GONE, fmt, keep } from "../panel-kit";
import { NOOP_ENGINE, type PanelEngine } from "../use-panel-engine";

/** The group whose sheet opens: the first, by share, of the groups gone by 0:03 (Fast scrollers). */
export const OPEN = BY_SHARE.findIndex((g) => g.goneBy === FIRST_GONE);
/** How long the page stands at rest before the group is opened (ms). */
export const WAIT = 1400;

/** The Audience page's own words (lib/audience-next/audience-words.ts), and how many groups it lists before "All 10". */
export const WORDS_APP = {
  ringTotal: "1,000",
  ringUnit: "viewers",
  yourAccount: "Your account",
  source: "TikTok · read 2 Dec · 12 videos",
  simulate: "Simulate a video for them",
  groups: "Groups",
  shareOf: "share of your viewers",
  first: 4,
  all: (n: number) => `All ${n}`,
  judge: "How they judge a video",
  seen: "Seen in your numbers",
} as const;

/** Everything group i's sheet shows (the server markup and the cost table's piece both draw from this). */
export function sheetOf(i: number) {
  const g = BY_SHARE[i] ?? BY_SHARE[OPEN]!;
  return { name: g.name, count: `${fmt(g.share * 10)} of 1,000 viewers`, quote: `“${g.quote}”`, judge: g.judge, seen: g.seen };
}

export function createAudience(root: HTMLElement): PanelEngine {
  const wedges = [...root.querySelectorAll<SVGElement>("[data-wedge]")];
  const sheet = root.querySelector<HTMLElement>(".ax-sheet");
  const scrim = root.querySelector<HTMLElement>(".ax-scrim");
  const centre = [...root.querySelectorAll<HTMLElement>(".ax-swap > *")];
  if (wedges.length !== BY_SHARE.length || !sheet || !scrim || centre.length !== 2) return NOOP_ENGINE;
  const moving = [sheet, scrim, ...wedges, ...centre];
  const restore = keep([root, ...moving], ["class", "style", "data-sheet"]);
  let destroyed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const wait = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  /** The page with the group's sheet open, or at rest. */
  const show = (open: boolean) => {
    root.setAttribute("data-sheet", open ? "open" : "closed");
    wedges.forEach((wedge, i) => wedge.classList.toggle("dim", open && i !== OPEN));
  };
  /** Lands at once, without the sheet's own motion. */
  const jump = (open: boolean) => atOnce(root, moving, () => show(open));

  /* made, it waits at rest: the whole ring, no sheet */
  jump(false);

  return {
    play() {
      if (destroyed || timer !== null) return;
      jump(false);
      timer = setTimeout(() => {
        timer = null;
        show(true);
      }, WAIT);
    },
    pause() {
      /* a wait under way is dropped: the page stays as it is, and playing again starts at rest */
      wait();
    },
    finalFrame() {
      if (destroyed) return;
      wait();
      jump(true);
    },
    destroy() {
      if (destroyed) return;
      wait();
      destroyed = true;
      /* back to the server's markup: the sheet open */
      restore();
    },
  };
}

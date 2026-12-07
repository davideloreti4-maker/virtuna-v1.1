/**
 * Your audience: the app's Audience page for her account, ring first (audience-next/audience-screen.tsx, ring-card.tsx,
 * source-card.tsx, groups-card.tsx; spec 2026-12-07-audience-ring-first), then one group's sheet (group-sheet.tsx).
 * The page stands at rest, the ring of her 1,000 viewers whole; then Fast scrollers, the group behind "a third leave
 * by 0:03", is opened as a tap on its wedge or its row opens it in the app: the other nine wedges step back, the
 * ring's centre says the group's count over its name, its row under "Who they are" is tinted, and its sheet comes up
 * (a bottom sheet on a phone, a dialog on a wide window). It stays open: nothing here walks from group to group.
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

/** The Audience page's own words (lib/audience-next/audience-words.ts). The example account has no written read, so
    the page draws no caption, no "Ideas for them" and no texts (the app's own rule for a page with no read). */
export const WORDS_APP = {
  ringTotal: "1,000",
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

export function createAudience(root: HTMLElement): PanelEngine {
  const wedges = [...root.querySelectorAll<SVGElement>("[data-wedge]")];
  const sheet = root.querySelector<HTMLElement>(".ax-sheet");
  const scrim = root.querySelector<HTMLElement>(".ax-scrim");
  const centre = [...root.querySelectorAll<HTMLElement>(".ax-swap > *")];
  const row = root.querySelectorAll<HTMLElement>(".ax-gr")[OPEN];
  if (wedges.length !== BY_SHARE.length || !sheet || !scrim || centre.length !== 2 || !row) return NOOP_ENGINE;
  const moving = [sheet, scrim, row, ...wedges, ...centre];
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
    /* the group whose sheet is open is tinted in the list */
    row.classList.toggle("on", open);
  };
  /** Lands at once, without the sheet's own motion. */
  const jump = (open: boolean) => atOnce(root, moving, () => show(open));

  /* made, it waits at rest: the whole ring, no row tinted, no sheet */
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

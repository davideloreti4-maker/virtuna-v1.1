/**
 * A video's card (spec 3.2): the spoken line it shows, its badge,
 * its meta line, and its accessible name. Pure.
 */

import { spokenLine } from "@/lib/grounding/spoken-line";
import { isNicheBasis, timesLabel, viewsLabel } from "@/lib/multiple-words";

import type { CardVideo } from "./hub-data";

/**
 * The spoken line a card shows, or null for none: `spokenLine`, the one rule every reader of
 * `spoken_hook` shares (placeholders measured on the live library 2026-11-25 and 2026-12-04).
 */
export function cardLine(spokenHook: string | null | undefined): string | null {
  return spokenLine(spokenHook);
}

/**
 * The line a card shows: a spoken line by the placeholder rules (`cardLine`); a caption, the creator's own
 * words, as written (spaces collapsed): a caption with "[part 2]" or opening on "(no way)" is no note.
 */
export function lineOf(video: Pick<CardVideo, "spokenHook" | "captioned">): string | null {
  if (!video.captioned) return cardLine(video.spokenHook);
  const caption = (video.spokenHook ?? "").replace(/\s+/g, " ").trim();
  return caption || null;
}

/** A handle as stored, without "@" and blanks; null for none. */
export function handleOf(handle: string | null | undefined): string | null {
  const h = (handle ?? "").trim().replace(/^@+/, "").trim();
  return h || null;
}

/**
 * The badge at the card's top left: on a proven video ("100×+" past 100), and on a creator's own video that
 * beat their usual (`beat`), which the card draws without the ▲. None for a multiple against the niche
 * (`isNicheBasis`, owner 2026-12-04: views only); the card still shows its views.
 */
export function badgeOf(video: Pick<CardVideo, "proven" | "extreme" | "multiplier" | "beat" | "baselineLabel">): string | null {
  if (!video.proven && !video.beat) return null;
  if (isNicheBasis(video.baselineLabel)) return null;
  if (video.extreme) return "100×+";
  return video.multiplier !== null && Number.isFinite(video.multiplier) ? timesLabel(video.multiplier) : null;
}

/** Views the card may print: a count above zero (a row with none is stored as 0). */
export function shownViews(views: number): number | null {
  return Number.isFinite(views) && views > 0 ? views : null;
}

/** The meta's two parts, drawn apart so a long handle is the part a narrow card cuts, never the count. */
export function cardMetaParts(video: Pick<CardVideo, "handle" | "views">): { handle: string | null; views: string | null } {
  const handle = handleOf(video.handle);
  const views = shownViews(video.views);
  return { handle: handle ? `@${handle}` : null, views: views !== null ? viewsLabel(views) : null };
}

/** A card's accessible name: its line, else "Video by @handle", else "Video". */
export function cardName(video: Pick<CardVideo, "spokenHook" | "handle" | "captioned">): string {
  const line = lineOf(video);
  if (line) return line;
  const handle = handleOf(video.handle);
  return handle ? `Video by @${handle}` : "Video";
}

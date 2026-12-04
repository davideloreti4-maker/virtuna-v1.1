/**
 * outlier-picks.ts — Home's remix carousel, straight from the collection (owner 2026-11-26: "we can
 * just use videos from the … cache that we have from the collection").
 *
 * No model call, no cache, no spend: the day's six come out of the curated outliers already in
 * `outlier_teardowns`, the same six for everyone (owner: one daily set — outliers are a curated,
 * structural library; niche matters to adapting one, never to choosing it). Each card says the
 * source's own spoken hook, as it was said; the rewrite for the creator's niche happens when they
 * Remix it (the Remix skill, which charges for itself on send).
 *
 * Only rows Remix can take: the Remix route fetches the source with the TikTok scraper, so a card is
 * a TikTok video with a link (`remixOffered`). On top of the shelf's own bar (`isDropReady`: a durable
 * still, views, a >3× receipt, a handle), the hook must be the spoken one — a template ("[X] did Y")
 * is not a line a card can say.
 */

import type { SharedMatchRow } from "@/lib/grounding/corpus";
import { basisOf } from "@/lib/multiple-words";
import { remixOffered } from "@/lib/discover-next/remix";
import { isDropReady, selectDailyDrops } from "./drop-select";
import { compactViews } from "./live-cards";

/** Six a day, as the shelf had. */
export const PICK_COUNT = 6;

/** The columns a pick is chosen and drawn from (`selectStructuralExamples` reads the hook fields). */
export const PICK_COLUMNS =
  "id, platform, platform_video_id, video_url, cover_url, creator_handle, views, outlier_multiplier, baseline_label, spoken_hook, hook_template, hook_archetype";

/** One card, as the carousel draws it (`RemixDrop`'s shape) plus the handle for its receipt. */
export interface OutlierPick {
  contentId: string;
  hook: string;
  coverUrl: string;
  videoUrl: string;
  views: string;
  /** Its multiple, only when it is measured against the creator's usual views: the card says "N× usual",
   *  true of that basis alone (owner 2026-12-04). A follower or niche multiple, or one with no basis: absent,
   *  and the card prints no receipt (its views are on the still). */
  multiplier?: number;
  handle: string;
}

/**
 * Is this a line someone said? Two things are stored in `spoken_hook` that nobody said, and a card that
 * shows either reads as broken (both seen live on Home, 2026-12-04):
 * - the decode's note where nothing was spoken — "(None - inferred from visual text overlay)",
 *   "[no speech]", "None": it opens with a bracket or is a bare none-word;
 * - a template with its slots — "My [authority figure] thought [$ amount] was enough": a square-bracketed
 *   slot anywhere. Speech has no square brackets.
 * A real line can mention "none" or hold a parenthesis later on.
 */
export function isSpokenLine(hook: string | null | undefined): boolean {
  const line = hook?.trim() ?? "";
  if (line === "") return false;
  // A note opens with a bracket; a template holds a [slot] anywhere.
  if (/^[([]/.test(line) || /\[[^\]]*\]/.test(line)) return false;
  return !/^(none|n\/a|null|no speech|no spoken hook)\.?$/i.test(line);
}

/** Can the carousel show this row, and can its Remix run? */
export function isPickable(row: SharedMatchRow): boolean {
  return isDropReady(row) && isSpokenLine(row.spoken_hook) && remixOffered(row.platform, row.video_url);
}

/** Today's six, the same for everyone: the shelf's structural round-robin, rotated by the UTC day. */
export function dailyOutlierPicks(rows: SharedMatchRow[], dayIndex: number): OutlierPick[] {
  // A table read comes back in no set order, and the round-robin keeps its input's order among equals:
  // sort first, or two requests on the same day could draw different sixes.
  const pickable = rows.filter(isPickable).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return selectDailyDrops(pickable, PICK_COUNT, dayIndex).map((row) => ({
    contentId: row.id,
    hook: row.spoken_hook!.trim(),
    coverUrl: row.cover_url!,
    videoUrl: row.video_url!,
    views: compactViews(row.views ?? 0),
    ...(basisOf(row.baseline_label) === "their average" ? { multiplier: row.outlier_multiplier! } : {}),
    handle: row.creator_handle!.trim(),
  }));
}

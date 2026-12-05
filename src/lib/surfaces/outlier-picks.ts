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
 * still, views, a >3× receipt, a handle), the hook must be a spoken line by Discover's card rules
 * (`cardLine`): a template ("[X] did Y") or the extractor's note where a video has none
 * ("(None - inferred from caption)", "[Music Only]") is not a line a card can say. 49 of the 305
 * TikTok rows in the pool were one of those on 2026-12-04, and Home printed them as captions.
 *
 * Owner 2026-12-05 ("it doesn't show the outlier score"): a pick is drawn as Discover draws the same
 * video (`card`, through Discover's own `toCorpusVideo` → `toCardVideo`), so its score is Discover's
 * badge ("▲ 27×", "100×+"), shown for a multiple against the creator's average or their followers and
 * never for the niche's (ruled views only, 2026-12-04). Only a video with that badge is picked: under
 * "Proven videos" every card shows its proof. On 2026-12-05 that was 118 of the 154 pickable TikTok
 * rows (the 36 left were niche-measured), about 20 days of sixes; before, 4 of the day's 6 showed none.
 */

import type { SharedMatchRow } from "@/lib/grounding/corpus";
import { toCorpusVideo } from "@/lib/discover/corpus-reads";
import { badgeOf, cardLine } from "@/lib/discover-next/card";
import { toCardVideo, type CardVideo } from "@/lib/discover-next/hub-data";
import { remixOffered } from "@/lib/discover-next/remix";
import { isDropReady, selectDailyDrops } from "./drop-select";

/** Six a day, as the shelf had. */
export const PICK_COUNT = 6;

/** The columns a pick is chosen and drawn from (`selectStructuralExamples` reads the hook fields). */
export const PICK_COLUMNS =
  "id, platform, platform_video_id, video_url, cover_url, creator_handle, views, outlier_multiplier, baseline_label, spoken_hook, hook_template, hook_archetype, niche, posted_at, engagement_rate";

/** One card, as the carousel draws it (`RemixDrop`'s shape). */
export interface OutlierPick {
  contentId: string;
  /** The original post: Remix's input, and "Open on TikTok". */
  videoUrl: string;
  /** The video as Discover's card draws it: the cover, the spoken line, "@handle · views" and the
   *  multiple's badge. */
  card: CardVideo;
}

/** The pick as Discover would draw it. */
function cardOf(row: SharedMatchRow): CardVideo {
  return toCardVideo(toCorpusVideo(row));
}

/**
 * Is the line written in the Latin script, as Home is? (four letters in five, so a name or an emoji
 * in another script does not count against it). Home is English; an Urdu line led the day's row on
 * 2026-12-05. 1 of the 118 scored rows then; a Latin-script language other than English still shows:
 * which language a line is in is curation, not a script.
 */
export function isLatinLine(line: string): boolean {
  const letters = line.match(/\p{L}/gu)?.length ?? 0;
  const latin = line.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return letters > 0 && latin / letters >= 0.8;
}

/**
 * Profanity, sexual words and slurs, as whole words (so "class", "assessment", "Dickens", "cocktail"
 * and "Scunthorpe" pass). Owner 2026-12-05: Home is the first screen, and its row opened on an
 * explicit lyric. 3 of the 95 scored lines in the pool matched on 2026-12-05, all of them explicit,
 * and nothing else did. Discover, which is searched, still shows them.
 */
const EXPLICIT =
  /\b(?:f+u+c+k\w*|f\*+ck\w*|motherf\w*|sh[i1]t\w*|bullshit|bitch\w*|cunt\w*|dick(?:s|head\w*)?|cock(?:s|sucker\w*)?|puss(?:y|ies)|ass(?:hole\w*|es)?|slut\w*|whore\w*|nigg\w*|fag\w*|porn\w*|tit(?:s|ties)|bastard\w*)\b/i;

/** May Home's first screen say this line? (No explicit word, `EXPLICIT`.) */
export function isCleanLine(line: string): boolean {
  return !EXPLICIT.test(line);
}

/** Can the carousel show this row (a spoken line Home can read and may say, and a score it may
 *  print), and can its Remix run? */
export function isPickable(row: SharedMatchRow): boolean {
  const line = cardLine(row.spoken_hook);
  return (
    isDropReady(row) &&
    line !== null &&
    isLatinLine(line) &&
    isCleanLine(line) &&
    remixOffered(row.platform, row.video_url) &&
    badgeOf(cardOf(row)) !== null
  );
}

/** Today's six, the same for everyone: the shelf's structural round-robin, rotated by the UTC day. */
export function dailyOutlierPicks(rows: SharedMatchRow[], dayIndex: number): OutlierPick[] {
  // A table read comes back in no set order, and the round-robin keeps its input's order among equals:
  // sort first, or two requests on the same day could draw different sixes.
  const pickable = rows.filter(isPickable).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return selectDailyDrops(pickable, PICK_COUNT, dayIndex).map((row) => ({
    contentId: row.id,
    videoUrl: row.video_url!,
    card: cardOf(row),
  }));
}

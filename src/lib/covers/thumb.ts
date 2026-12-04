/**
 * A stored cover's small copy: where it lives and its address. Pure, safe in the browser.
 *
 * Every cover in the `covers` bucket is the platform's original (1080×1920; ~160 KB as JPEG, up to
 * 1.2 MB as PNG, measured 2026-12-04), and Discover's grid, its collections, the Watchlist and Home's
 * carousel drew it at 36-290px. The 804 covers stored by then averaged 194 KB; their copies average 34 KB.
 * Supabase's own resizing is not on this plan (its render endpoint answers 403), so the rehost stores a
 * second, small copy beside each cover (`src/lib/scraping/cover-thumb.ts`) and the cards ask for it by
 * this address, falling back to the original while one is missing (`useCoverSource`).
 *
 * The address is derived from the original's, so no table stores it: `covers/<key>.<ext>` has its copy
 * at `covers/thumbs/<key>.webp`.
 */

/** The copy's width. A card is drawn at most ~290px wide; this covers twice that, the phone's density. */
export const COVER_THUMB_WIDTH = 540;

/** Where the copies sit in the bucket. */
export const COVER_THUMB_PREFIX = "thumbs/";

/** The copy's object path for an original's: `corpus/tiktok/1.jpg` → `thumbs/corpus/tiktok/1.webp`. */
export function coverThumbPath(objectPath: string): string {
  return `${COVER_THUMB_PREFIX}${objectPath.replace(/\.[a-z0-9]+$/i, "")}.webp`;
}

/** A public address of an original in the covers bucket: its prefix, then its path (not a copy's). */
const STORED_COVER = /^(https:\/\/[^/]+\/storage\/v1\/object\/public\/covers\/)(?!thumbs\/)([^?#]+\.(?:jpe?g|png|webp))$/i;

/**
 * The small copy's address for a cover stored in our bucket; any other address (a copy already, an
 * avatar, a platform's own or a YouTube still) as it is; none as null.
 */
export function coverThumbUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = STORED_COVER.exec(url);
  return m ? `${m[1]}${coverThumbPath(m[2]!)}` : url;
}

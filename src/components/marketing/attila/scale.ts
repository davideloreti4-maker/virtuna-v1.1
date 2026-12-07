/**
 * The library's size, as the landing states it. Counted in the production database on `counted`:
 *   videos, creators, views  `select count(*), count(distinct coalesce(creator_handle, author)), sum(views) from scraped_videos`
 *   decoded                  `select count(*) from outlier_teardowns where status = 'extracted'`
 *
 * The one place these figures are written: the strip under the hero, the offer and the questions all read this file,
 * so the page cannot state two different counts. Recount before changing a figure, and change `counted` with it.
 * A figure from anywhere else (a vendor, a licensed set) goes here only with its source written beside it.
 */
export const SCALE = {
  counted: "Dec 6, 2026",
  /**
   * The owner's video dataset: videos collected and analysed over the years, held OUTSIDE this app's database, so it
   * cannot be recounted from here. The figure is the owner's, given on 2026-12-06 (10'283'914); they keep the record
   * that backs it. It is the hero's first line. Everything below is counted in this app's own database.
   */
  dataset: 10_283_914,
  /** the library inside the app (Discover) */
  videos: 7463,
  creators: 6067,
  views: 41_749_209_825,
  decoded: 670,
  /** not a count of the library: how many simulated viewers a test plays to (lib/audience/population.ts) */
  viewersPerTest: 1000,
} as const;

/** 7463 → "7,463" */
export const count = (n: number) => n.toLocaleString("en-US");

/** 41,749,209,825 → "41.7B"; 3,800,000 → "3.8M"; 80,200 → "80.2K". Rounded down, so the page never overstates. */
export function short(n: number): string {
  const cut = (v: number) => (Math.floor(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
  if (n >= 1e9) return `${cut(n / 1e9)}B`;
  if (n >= 1e6) return `${cut(n / 1e6)}M`;
  if (n >= 1e3) return `${cut(n / 1e3)}K`;
  return String(n);
}

/** 3,800,000 → "3.8 million", for a headline; smaller counts in full. */
export function spoken(n: number): string {
  const cut = (v: number) => (Math.floor(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
  if (n >= 1e9) return `${cut(n / 1e9)} billion`;
  if (n >= 1e6) return `${cut(n / 1e6)} million`;
  return count(n);
}

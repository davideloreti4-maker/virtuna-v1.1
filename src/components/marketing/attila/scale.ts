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
   * that backs it. It is the hero's first line.
   */
  dataset: 10_283_914,
  /** The day the owner gave `dataset` (2026-12-06): the live figure grows from here. */
  datasetSince: "2026-12-06T00:00:00Z",
  /**
   * How many videos the dataset adds a day: the owner's "10–20k" (2026-12-07), at its low end, so the live figure on
   * the page should not run ahead of the real one; `datasetMaxDays` bounds it if nobody recounts.
   */
  datasetPerDay: 10_000,
  /**
   * The live figure grows for at most this many days after `datasetSince`, then holds until someone recounts and
   * updates `dataset` and `datasetSince`, so the page can never run far ahead of the real dataset (owner 2026-12-07).
   */
  datasetMaxDays: 90,
  /* Everything below is counted in this app's own database. */
  /** the library inside the app (Discover) */
  videos: 7463,
  creators: 6067,
  views: 41_749_209_825,
  decoded: 670,
  /** not a count of the library: how many simulated viewers a test plays to (lib/audience/population.ts) */
  viewersPerTest: 1000,
} as const;

const DAY_MS = 86_400_000;

/**
 * The dataset's size at `ms` (epoch ms): the counted figure plus the days since it was counted at the low-end rate,
 * rounded down. Never under the counted figure, so a clock set back cannot shrink it, and never past
 * `datasetMaxDays` of growth, so a figure nobody recounts holds instead of climbing.
 */
export function datasetAt(ms: number): number {
  const days = Math.min(SCALE.datasetMaxDays, Math.max(0, (ms - Date.parse(SCALE.datasetSince)) / DAY_MS));
  return Math.floor(SCALE.dataset + SCALE.datasetPerDay * days);
}

/** Milliseconds between two of the dataset's videos at that rate (8,640 at 10,000 a day). */
export const DATASET_TICK_MS = DAY_MS / SCALE.datasetPerDay;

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

/** 10,283,914 → "10M+"; 41,749,209,825 → "41B+": whole units, rounded down, so the "+" is always true. */
export function atLeast(n: number): string {
  if (n >= 1e9) return `${Math.floor(n / 1e9)}B+`;
  if (n >= 1e6) return `${Math.floor(n / 1e6)}M+`;
  if (n >= 1e3) return `${Math.floor(n / 1e3)}K+`;
  return String(n);
}

/** 3,800,000 → "3.8 million", for a headline; smaller counts in full. */
export function spoken(n: number): string {
  const cut = (v: number) => (Math.floor(v * 10) / 10).toFixed(1).replace(/\.0$/, "");
  if (n >= 1e9) return `${cut(n / 1e9)} billion`;
  if (n >= 1e6) return `${cut(n / 1e6)} million`;
  return count(n);
}

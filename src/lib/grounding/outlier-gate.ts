/**
 * grounding/outlier-gate.ts — the outlier gate, split into a cheap SELECTION metric
 * and a durable per-account RECEIPT metric (§14 + spike finding #2).
 *
 * Pure arithmetic — NO Apify/Supabase imports (mirrors outlier-compute.ts). The
 * orchestrator does the network (the search, and a profile run for any survivor that came
 * without a follower count) and calls these.
 *
 * TWO metrics, two jobs (this is the finding-#2 fix):
 *  - SELECTION (cheap, free): views ÷ result-set-median (shipped rankOutliers "niche").
 *    Sample-jittery — the SAME video read 178×→208× across two pulls — but that's FINE
 *    here: it only picks WHICH survivors to tear down, never shown as proof.
 *  - RECEIPT (durable, per-account): views ÷ follower_count, "vs followers". Stable
 *    pull-to-pull (followers don't wobble with the scrape window) → the number we SHOW.
 *    The follower count rides INLINE on a search result (`VideoData.author.fans`, from
 *    clockworks `authorMeta.fans` — measured 20/20 on a live niche pull, 2026-08-11; see
 *    discover/author-baseline.ts), so it costs nothing. A per-survivor profile run is only
 *    the fallback for a row that came without one. (This header said the opposite — "not
 *    inline on a niche/search pull, and VideoData carries none" — until 2026-12-06, and the
 *    orchestrator paid for a profile run per survivor because of it.)
 *
 * The LOCKED gate (§12) — `views ÷ followers ≥ 3×` — is applied on the RECEIPT metric,
 * so it only bites once real followers are known. When followers are unavailable, the
 * caller falls back to the cheap metric with an honest sample-based label for THE CURRENT
 * RUN ONLY (never silently passing it off as the durable receipt) — such a row is not
 * written to the shared library: see `meetsLibraryBar`.
 */

import { rankOutliers, type RankedOutlier } from "@/lib/discover/outlier-compute";
import type { VideoData } from "@/lib/scraping/types";

/** §12 LOCKED: an outlier is `views ÷ followers ≥ 3×` (applied on the durable receipt). */
export const MIN_OUTLIER_MULTIPLIER = 3;

/**
 * The band's CEILING (owner ruling 2026-08-11). Above this a real ratio stops reading as a
 * signal — a thin baseline turns 20154× into arithmetic, not proof — so the printed number
 * clamps here instead of the row being dropped.
 *
 * Floor and ceiling live in ONE module on purpose. `discover/corpus-reads.ts` and
 * `tools/composed-card-receipt.ts` both import this; two literals that happen to agree is the
 * drift this constant exists to prevent.
 *
 * ⚠️ Clamping the DISPLAY does not make a thin baseline trustworthy. The honesty flag
 * (`CorpusVideo.extreme`, MultiplierChip's ⚠ + non-proven tone) is a separate decision and
 * stays as it is: the row is shown, flagged, and still never rendered in proven green.
 */
export const MAX_PRINTABLE_MULTIPLIER = 100;

/**
 * SELECTION ranking (cheap, jitter-OK): rank a niche pull by the shipped recency-decayed
 * result-set-median multiplier and take the top N candidates to profile-scrape + tear down.
 * This is NOT the receipt — see accountMultiplier for the durable number.
 */
export function selectCandidates(
  videos: VideoData[],
  topN: number,
  now: number = Date.now(),
): RankedOutlier[] {
  return rankOutliers(videos, "niche", now).slice(0, Math.max(0, topN));
}

/** The durable receipt metric. baselineLabel is stable + honest. */
export interface AccountMetric {
  multiplier: number;
  baselineLabel: "vs followers";
}

/**
 * Durable per-account receipt: views ÷ follower_count. Returns null when follower_count
 * is missing/zero (the survivor profile scrape failed or the account is brand-new) — the
 * caller then falls back to the cheap sample-based metric with an honest label.
 */
export function accountMultiplier(
  views: number,
  followerCount: number | null | undefined,
): AccountMetric | null {
  if (!followerCount || followerCount <= 0) return null;
  if (!Number.isFinite(views) || views < 0) return null;
  return { multiplier: views / followerCount, baselineLabel: "vs followers" };
}

/** §12 gate on the durable receipt: does this multiplier clear the ≥3× bar? */
export function passesOutlierGate(multiplier: number): boolean {
  return Number.isFinite(multiplier) && multiplier >= MIN_OUTLIER_MULTIPLIER;
}

/**
 * Fewest views a live-search row needs to enter the SHARED library.
 *
 * A ratio alone is not proof at small numbers: 600 views against 100 followers is 6× and says
 * nothing a creator should build on. The read side has no view number to borrow — what it calls
 * proof-grade for a scraped row (retrieve.ts `isProofGrade` / `isAdmissible`) is a named basis and
 * ≥3× only — so this takes the one view noise floor the codebase already states: 1,000, below
 * which the engine's own eval refuses to trust per-video rates
 * (engine/corpus/eval-config.ts `MIN_VIEWS_FOR_MAE_ENGAGEMENT`). Deliberately modest: it removes
 * noise, it is not a popularity bar.
 */
export const MIN_LIBRARY_VIEWS = 1_000;

/**
 * May a live-search row be WRITTEN to the shared library?
 *
 * Exactly what the read side requires before it will call a scraped row proven — a durable
 * "vs followers" receipt that clears ≥3× — plus the view floor. Unknown followers (`durable` null)
 * is a no: the only figure such a row has is the within-set one, which moves with how many
 * results the search returned, and the library is read long after that search is gone.
 *
 * This gates the WRITE only. The orchestrator still hands a row that fails it to the current run.
 */
export function meetsLibraryBar(views: number, durable: AccountMetric | null): boolean {
  return (
    durable !== null &&
    passesOutlierGate(durable.multiplier) &&
    Number.isFinite(views) &&
    views >= MIN_LIBRARY_VIEWS
  );
}

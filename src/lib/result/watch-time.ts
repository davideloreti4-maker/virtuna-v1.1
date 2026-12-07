import { avgWatchSeconds } from "./avg-watch";
import { VIEWERS } from "./count";
import { headlineOf } from "./headline";
import type { Audience, Viewer } from "./types";

/**
 * The watch-time numbers TikTok Studio shows for a post (owner 2026-12-07: "watch time, engagement
 * etc."), read off the simulated audience's line. Nothing here is asked of the model on its own: each
 * number is arithmetic on the line the page draws.
 */
export interface WatchTime {
  /** How long a view lasts on average, in seconds: the area under the line. */
  averageS: number;
  /** Watched the full video, whole percent: the page's headline (the line at its end). */
  fullPct: number;
  /** The watching of 1,000 views added up, in seconds. */
  totalPer1000S: number;
  /**
   * When most viewers stopped watching: the end of the stretch of the line that loses the most per
   * second (the earlier on a tie). Null when nobody leaves.
   */
  mostStoppedAt: number | null;
}

export function watchTimeOf(audience: Audience): WatchTime {
  const averageS = avgWatchSeconds(audience);
  let mostStoppedAt: number | null = null;
  let steepest = 0;
  const { line } = audience;
  for (let i = 1; i < line.length; i++) {
    const [t0, v0] = line[i - 1]!;
    const [t1, v1] = line[i]!;
    if (t1 <= t0) continue;
    const perSecond = (v0 - v1) / (t1 - t0);
    // Strictly steeper by more than rounding: the earlier stretch keeps a tie.
    if (perSecond > steepest + 1e-6) {
      steepest = perSecond;
      mostStoppedAt = t1;
    }
  }
  return { averageS, fullPct: headlineOf(audience).value, totalPer1000S: averageS * VIEWERS, mostStoppedAt };
}

/** What 1,000 views do, as whole counts, from each viewer's cohort of 100 (engine 3.29.0). */
export interface ActionCounts {
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  follows: number;
}

const ACTION_KEYS = ["likes", "comments", "shares", "saves", "follows"] as const;

/**
 * The cohorts' counts per 100 people, added up by weight and counted over 1,000 views. Null unless
 * every viewer answered them: a missing group would make the total smaller than it is.
 */
export function actionCountsOf(viewers: readonly Viewer[]): ActionCounts | null {
  if (viewers.length === 0 || !viewers.every((v) => v.actions)) return null;
  const per1000 = (key: (typeof ACTION_KEYS)[number]) =>
    Math.round(viewers.reduce((sum, v) => sum + (v.weight / 100) * v.actions![key], 0) * (VIEWERS / 100));
  return {
    likes: per1000("likes"),
    comments: per1000("comments"),
    shares: per1000("shares"),
    saves: per1000("saves"),
    follows: per1000("follows"),
  };
}

/** "7.4s": a watch in seconds, one decimal under a minute, `m:ss` from a minute. */
export function formatWatch(seconds: number): string {
  if (seconds >= 60) {
    const s = Math.round(seconds);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
  return `${(Math.round(seconds * 10) / 10).toFixed(1)}s`;
}

/** "2h 3m", "41m", "50s": a long stretch of watching, to the minute once it is a minute or more. */
export function formatPlayTime(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;
  const minutes = Math.round(total / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

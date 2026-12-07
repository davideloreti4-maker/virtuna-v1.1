/**
 * instagram.ts — every Instagram scrape: a creator's reels, their profile + reels as one bundle, and
 * one reel resolved to a downloadable file.
 *
 * Actor `apify/instagram-reel-scraper` (official, pay per event; free tier: $0.001 a start, $0.0026 a
 * reel). Probed 2026-12-07 — real items in docs/superpowers/specs/2026-12-07-instagram-parity-probe.json:
 *   - present: shortCode, type, caption, hashtags, videoPlayCount, likesCount, commentsCount,
 *     timestamp, videoDuration, isPinned, ownerUsername, videoUrl (signed CDN mp4, ~1.5 days),
 *     displayUrl;
 *   - ABSENT: shares, saves, subtitles, videoViewCount (shares stayed absent even with the paid
 *     `includeSharesCount` add-on). So an Instagram VideoData carries `shares: null, saves: null`, an
 *     honest gap, never a 0; and a bundle's `subCoverage` is "none".
 *   - order is NOT newest-first: pinned reels are mixed in (2 of 11, one from April).
 * No paid add-on is ever requested here.
 *
 * Every actor call has a hard deadline: `.call()` waits at most WAIT_SECS, and an outer timer rejects
 * a call that never comes back (the clockworks lesson: a run that hangs is reported, never awaited
 * forever). The deadline surfaces as `timed_out`, which a single-video pull reports as `scrape_failed`.
 */
import { ApifyClient } from "apify-client";
import { z } from "zod";

import { ApifyRunError, asApifyRunError, classifyApifyRun } from "./apify-errors";
import type { VideoData } from "./types";

export const IG_REEL_ACTOR = "apify/instagram-reel-scraper";

/** How long `.call()` waits for a run (the probe's runs took 48–59 s). */
export const WAIT_SECS = 150;
/** The outer deadline: `.call()` plus the dataset read. A call still open after this has hung. */
export const DEADLINE_MS = (WAIT_SECS + 30) * 1_000;

export type ApifyDeps = { client?: ApifyClient };

/** The fields the reel remap reads. Everything optional: a missing field is judged by the remap. */
const igReelSchema = z.object({
  type: z.string().nullish(),
  shortCode: z.string().nullish(),
  caption: z.string().nullish(),
  hashtags: z.array(z.string()).nullish(),
  videoPlayCount: z.number().nullish(),
  likesCount: z.number().nullish(),
  commentsCount: z.number().nullish(),
  timestamp: z.string().nullish(),
  videoDuration: z.number().nullish(),
  isPinned: z.boolean().nullish(),
  ownerUsername: z.string().nullish(),
  videoUrl: z.string().nullish(),
  displayUrl: z.string().nullish(),
});

export type InstagramReelItem = z.infer<typeof igReelSchema>;

/** Parse one raw actor item, or null when it is not an object of the expected field types. */
export function parseInstagramReelItem(item: unknown): InstagramReelItem | null {
  const parsed = igReelSchema.safeParse(item);
  return parsed.success ? parsed.data : null;
}

/** The one permalink form we store and hand back: `/reel/{code}/` (Instagram serves it for every video). */
export function instagramReelUrl(shortCode: string): string {
  return `https://www.instagram.com/reel/${shortCode}/`;
}

/** A count Instagram may hide (absent, or negative when hidden): 0 then, never negative. */
function countOf(n: number | null | undefined): number {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * One reel-scraper item onto VideoData, or null when it is not a usable reel:
 *   - `type !== "Video"` (a photo or a carousel);
 *   - no `shortCode`, or no parseable `timestamp` (a reel with no post time is dropped, never stamped
 *     with the scrape time, so "latest post" cannot be wrong);
 *   - `videoPlayCount` missing, not a number, or negative.
 * `shares` and `saves` are null: the actor does not return them. `author` carries the handle only;
 * its fans/heart/videoCount are 0 because a reel item holds no account counters, and every reader of
 * those fields treats 0 as "unknown" (followerBaseline, accountMultiplier, computeAuthorBaseline).
 */
export function remapInstagramReel(item: unknown): VideoData | null {
  const r = parseInstagramReelItem(item);
  if (!r || r.type !== "Video") return null;
  if (!r.shortCode || !r.timestamp) return null;
  if (typeof r.videoPlayCount !== "number" || !Number.isFinite(r.videoPlayCount) || r.videoPlayCount < 0) {
    return null;
  }
  const postedAt = new Date(r.timestamp);
  if (Number.isNaN(postedAt.getTime())) return null;

  return {
    platformVideoId: r.shortCode,
    videoUrl: instagramReelUrl(r.shortCode),
    caption: r.caption ?? "",
    views: r.videoPlayCount,
    likes: countOf(r.likesCount),
    comments: countOf(r.commentsCount),
    shares: null,
    saves: null,
    hashtags: r.hashtags ?? [],
    durationSeconds: r.videoDuration ?? 0,
    postedAt,
    isPinned: r.isPinned === true,
    ...(r.displayUrl ? { coverUrl: r.displayUrl } : {}),
    ...(r.videoUrl ? { mediaUrl: r.videoUrl } : {}),
    ...(r.ownerUsername
      ? { author: { handle: r.ownerUsername.toLowerCase(), fans: 0, heart: 0, videoCount: 0 } }
      : {}),
  };
}

/** The Apify client from the environment. Refuses to start with no token (an opaque 401 later). */
export function defaultApifyClient(): ApifyClient {
  const token = process.env.APIFY_TOKEN;
  if (!token) {
    throw new Error(
      "instagram.ts: no Apify token — set APIFY_TOKEN (refusing to start with an empty token, which would 401 opaquely).",
    );
  }
  return new ApifyClient({ token });
}

async function withDeadline<T>(work: Promise<T>, ms: number, ctx: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new ApifyRunError("timed_out", `Apify ${ctx}: no answer within ${Math.round(ms / 1_000)}s`)),
      ms,
    );
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export type ActorRead = { run: { status?: string; defaultDatasetId?: string }; items: unknown[] };

/**
 * Run one actor and read its dataset, under the hard deadline. A refused start (the usage cap) or a
 * failed dataset read throws a typed ApifyRunError; a run with no dataset throws `timed_out` or
 * `provider_unavailable` (never "not found": a run with no dataset says nothing about the account).
 */
export async function runInstagramActor(
  client: ApifyClient,
  actorId: string,
  input: Record<string, unknown>,
  ctx: string,
): Promise<ActorRead> {
  const work = (async (): Promise<ActorRead> => {
    let run: { status?: string; defaultDatasetId?: string };
    try {
      run = await client.actor(actorId).call(input, { waitSecs: WAIT_SECS });
    } catch (cause) {
      throw asApifyRunError(cause);
    }
    if (!run.defaultDatasetId) {
      throw new ApifyRunError(
        classifyApifyRun(run, 0) === "timed_out" ? "timed_out" : "provider_unavailable",
        `Apify ${ctx}: actor run returned no defaultDatasetId (the run likely failed or timed out).`,
      );
    }
    try {
      const { items } = await client.dataset(run.defaultDatasetId).listItems();
      return { run, items };
    } catch (cause) {
      throw asApifyRunError(cause);
    }
  })();
  return withDeadline(work, DEADLINE_MS, ctx);
}

/**
 * A creator's latest reels, newest first (the actor's own order mixes pinned reels in). Pinned reels
 * are asked away (`skipPinnedPosts`) but kept if the actor returns them anyway, flagged `isPinned`.
 * An empty list is a real answer only from a run that finished; a failed or unfinished run throws.
 */
export async function scrapeInstagramReels(
  handle: string,
  limit: number,
  deps: ApifyDeps = {},
): Promise<VideoData[]> {
  const clean = handle.replace(/^@/, "").trim().toLowerCase();
  const { run, items } = await runInstagramActor(
    deps.client ?? defaultApifyClient(),
    IG_REEL_ACTOR,
    { username: [clean], resultsLimit: limit, skipPinnedPosts: true },
    "instagram-reels",
  );
  const reels = items.map((item) => remapInstagramReel(item)).filter((v): v is VideoData => v !== null);
  const outcome = classifyApifyRun(run, reels.length);
  if (outcome !== "ok" && outcome !== "not_found_or_private") {
    throw new ApifyRunError(outcome, `Apify run status ${run.status}: nothing to read`);
  }
  return reels.sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime());
}

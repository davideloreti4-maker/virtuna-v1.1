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
 * Every actor call has a hard deadline: the wait lasts at most WAIT_SECS, and an outer timer rejects
 * a call that never comes back (the clockworks lesson: a run that hangs is reported, never awaited
 * forever). The deadline surfaces as `timed_out`, which a single-video pull reports as `scrape_failed`.
 * A run we stop waiting for is aborted (apify-run.ts), never left running and charging.
 */
import { ApifyClient } from "apify-client";
import { z } from "zod";

import { parseVideoLink, type VideoLink } from "@/lib/platform/video-link";
import { instagramProfileSchema } from "@/lib/schemas/competitor";
import {
  ApifyRunError,
  asApifyRunError,
  classifyApifyError,
  classifyApifyRun,
  emptyDatasetCause,
  nothingUsable,
} from "./apify-errors";
import { runActor, untilGivenUp } from "./apify-run";
import { isAllowedMp4Host } from "./media-hosts";
import { IngestError } from "./types";
import type { ProfileBundle, ProfileData, ResolvedVideo, ScrapePartial, VideoData } from "./types";

export const IG_REEL_ACTOR = "apify/instagram-reel-scraper";
/** Profile counters (followers, following, posts). Probe-verified plan-compatible 2026-07-07. */
export const IG_PROFILE_ACTOR = "apify/instagram-profile-scraper";
/**
 * Reels under one hashtag (official; $0.0026 a result on the free tier, which reads the first page only). Probed
 * 2026-12-10, `{ hashtags, resultsLimit: 20, resultsType: "reels" }`: 20 items in 26 s for $0.052; 14 were reels with a
 * play count and a shortcode (4 reels had no play count, 1 photo, 1 carousel); same fields as the reel actor, with
 * `ownerUsername` and no follower count; 6 of the 14 were posted in the last 90 days.
 */
export const IG_HASHTAG_ACTOR = "apify/instagram-hashtag-scraper";

/** How long the wait for a run lasts (the probe's runs took 48–59 s). */
export const WAIT_SECS = 150;
/** The outer deadline: the start, the wait and the dataset read. A call still open after this has hung. */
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
  audioUrl: z.string().nullish(),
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
    ...(r.audioUrl?.startsWith("https://") ? { audioUrl: r.audioUrl } : {}),
    ...(r.ownerUsername
      ? { author: { handle: r.ownerUsername.toLowerCase(), fans: 0, heart: 0, videoCount: 0 } }
      : {}),
  };
}

/**
 * Remap one apify/instagram-profile-scraper item onto ProfileData. IG exposes no
 * profile-level total-likes (heartCount:0 — honest, dropped by the analytics tiles, never
 * shown as "Likes: 0") and no profile view total (viewCount left undefined → no Views tile).
 */
export function remapInstagramProfile(item: unknown): ProfileData {
  const p = instagramProfileSchema.parse(item);
  return {
    handle: p.username,
    displayName: p.fullName || p.username,
    bio: p.biography,
    avatarUrl: p.profilePicUrlHD ?? p.profilePicUrl ?? "",
    verified: p.verified,
    followerCount: p.followersCount,
    followingCount: p.followsCount,
    heartCount: 0,
    videoCount: p.postsCount,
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

export type ActorRead = { run: { status?: string; defaultDatasetId?: string }; items: unknown[] };

/**
 * Run one actor and read its dataset, under the hard deadline. A refused start (the usage cap) or a
 * failed dataset read throws a typed ApifyRunError; a run with no dataset throws `timed_out` or
 * `provider_unavailable` (never "not found": a run with no dataset says nothing about the account).
 *
 * At the deadline, or when `signal` fires, the run is aborted (runActor) and the call rejects: with
 * `timed_out` at the deadline. Measured 2026-12-08: a run Apify migrated mid-scrape had not restarted
 * ~100 s after it was killed, so a run past the deadline is not waited for.
 */
export async function runInstagramActor(
  client: ApifyClient,
  actorId: string,
  input: Record<string, unknown>,
  ctx: string,
  signal?: AbortSignal,
): Promise<ActorRead> {
  const deadline = new AbortController();
  const timer = setTimeout(
    () =>
      deadline.abort(
        new ApifyRunError("timed_out", `Apify ${ctx}: no answer within ${Math.round(DEADLINE_MS / 1_000)}s`),
      ),
    DEADLINE_MS,
  );
  const giveUp = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;

  try {
    const run = await runActor(client, actorId, input, { waitSecs: WAIT_SECS, ctx, signal: giveUp });
    if (!run.defaultDatasetId) {
      throw new ApifyRunError(
        classifyApifyRun(run, 0) === "timed_out" ? "timed_out" : "provider_unavailable",
        `Apify ${ctx}: actor run returned no defaultDatasetId (the run likely failed or timed out).`,
      );
    }
    const { items } = await untilGivenUp(client.dataset(run.defaultDatasetId).listItems(), giveUp);
    return { run, items };
  } catch (cause) {
    throw asApifyRunError(cause);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A creator's latest reels, newest first (the actor's own order mixes pinned reels in). Pinned reels
 * are asked away (`skipPinnedPosts`) but kept if the actor returns them anyway, flagged `isPinned`.
 * An empty list is a real answer only from a run that finished; a failed or unfinished run throws.
 * `signal`: the caller gave up on this pull (the bundle's other run failed); its run is aborted.
 */
export async function scrapeInstagramReels(
  handle: string,
  limit: number,
  deps: ApifyDeps = {},
  signal?: AbortSignal,
): Promise<VideoData[]> {
  const clean = handle.replace(/^@/, "").trim().toLowerCase();
  const { run, items } = await runInstagramActor(
    deps.client ?? defaultApifyClient(),
    IG_REEL_ACTOR,
    { username: [clean], resultsLimit: limit, skipPinnedPosts: true },
    "instagram-reels",
    signal,
  );
  const reels = items.map((item) => remapInstagramReel(item)).filter((v): v is VideoData => v !== null);
  const outcome = classifyApifyRun(run, reels.length);
  if (outcome !== "ok" && outcome !== "not_found_or_private") {
    throw new ApifyRunError(outcome, `Apify run status ${run.status}: nothing to read`);
  }
  return reels.sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime());
}

/**
 * A subject as the one hashtag the actor searches: lower case, letters, digits and underscores only (the actor merges
 * the words of one entry into one tag and refuses punctuation). null when fewer than 2 characters are left.
 */
export function hashtagOf(query: string): string | null {
  const tag = query.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}_]/gu, "");
  return tag.length >= 2 ? tag : null;
}

/**
 * The reels under a subject's hashtag, in the actor's order (find_videos on Instagram). Photos, carousels and reels
 * with no play count are dropped (remapInstagramReel). An empty list is a real answer only from a run that finished;
 * a failed or unfinished run throws. A subject with no hashtag form starts no run.
 */
export async function searchInstagramReels(query: string, limit: number, deps: ApifyDeps = {}): Promise<VideoData[]> {
  const tag = hashtagOf(query);
  if (!tag) return [];
  const { run, items } = await runInstagramActor(
    deps.client ?? defaultApifyClient(),
    IG_HASHTAG_ACTOR,
    { hashtags: [tag], resultsLimit: limit, resultsType: "reels" },
    "instagram-hashtag",
  );
  const reels = items.map((item) => remapInstagramReel(item)).filter((v): v is VideoData => v !== null);
  const outcome = classifyApifyRun(run, reels.length);
  if (outcome !== "ok" && outcome !== "not_found_or_private") {
    throw new ApifyRunError(outcome, `Apify run status ${run.status}: nothing to read`);
  }
  return reels;
}

/**
 * One account's profile (its follower count), one profile run. Throws `not_found_or_private` for an empty finished run
 * or an error item, the run's own failure otherwise. `signal`: the caller gave up (its budget); the run is aborted.
 */
export async function readInstagramProfile(handle: string, deps: ApifyDeps = {}, signal?: AbortSignal): Promise<ProfileData> {
  const clean = handle.replace(/^@/, "").trim().toLowerCase();
  const { run, items } = await runInstagramActor(
    deps.client ?? defaultApifyClient(),
    IG_PROFILE_ACTOR,
    { usernames: [clean] },
    "instagram-profile",
    signal,
  );
  const first = items[0] as Record<string, unknown> | undefined;
  if (!first || first.error !== undefined) throw nothingUsable(run, `No profile data returned for handle: ${clean}`);
  return remapInstagramProfile(first);
}

/** A progressive nicety must never fail the build it decorates (same rule as runWithPartials). */
function emitSafely(onPartial: ScrapePartial | undefined, partial: Parameters<ScrapePartial>[0]): void {
  if (!onPartial) return;
  try {
    onPartial(partial);
  } catch {
    // Swallowed on purpose.
  }
}

/**
 * The Instagram counterpart of the TikTok profile bundle: the profile actor and the reel actor run in
 * parallel. `videos` = the reels newest first with pinned ones removed (the actor is asked to skip
 * them, and any it returns anyway are dropped here). `subCoverage` is "none": Instagram has no
 * subtitle track. `onPartial` fires with the profile when it lands, then with the reels.
 *
 * Throws ApifyRunError: `not_found_or_private` when the account is missing, or private with no reels
 * we can read; the run's own failure kind otherwise. A public account with few or no reels returns
 * them as they are (the caller's thin rule decides).
 *
 * `signal` (optional): the caller gave up (a Stop, its own deadline). Both runs are aborted and the
 * build rejects. Absent: exactly as before.
 */
export async function scrapeInstagramBundle(
  handle: string,
  limit = 12,
  onPartial?: ScrapePartial,
  deps: ApifyDeps = {},
  signal?: AbortSignal,
): Promise<ProfileBundle> {
  const client = deps.client ?? defaultApifyClient();
  const clean = handle.replace(/^@/, "").trim().toLowerCase();
  const capped = Math.min(Math.max(limit, 10), 20); // the TikTok bundle's 10–20 cap

  // One run failing ends the bundle, so the other run is stopped rather than left to finish (and
  // charge) for a result nobody reads. The caller giving up stops both.
  const giveUp = new AbortController();
  const stop = signal ? AbortSignal.any([signal, giveUp.signal]) : giveUp.signal;
  const failFast = <T>(read: Promise<T>): Promise<T> =>
    read.catch((err: unknown) => {
      giveUp.abort(err);
      throw err;
    });

  const profileRead = failFast(
    runInstagramActor(client, IG_PROFILE_ACTOR, { usernames: [clean] }, "instagram-profile", stop).then(
      ({ run, items }) => {
        const first = items[0] as Record<string, unknown> | undefined;
        if (!first || first.error !== undefined) {
          throw nothingUsable(run, `No profile data returned for handle: ${clean}`);
        }
        const profile = remapInstagramProfile(first);
        emitSafely(onPartial, { profile, videos: [] });
        return { profile, isPrivate: first.private === true };
      },
    ),
  );
  const reelsRead = failFast(scrapeInstagramReels(clean, capped, { client }, stop));

  const [{ profile, isPrivate }, reels] = await Promise.all([profileRead, reelsRead]).catch(async (err: unknown) => {
    // Report only once the other run is stopped: its abort is made before the build moves on.
    await Promise.allSettled([profileRead, reelsRead]);
    throw err;
  });
  const videos = reels.filter((v) => !v.isPinned);
  if (isPrivate && videos.length === 0) {
    throw new ApifyRunError("not_found_or_private", `No profile data returned for handle: ${clean} (private account)`);
  }
  emitSafely(onPartial, { profile, videos });
  return { profile, videos, subCoverage: "none" };
}

/** Run the reel actor on ONE reel link (already parsed). Shared by the resolver and the metrics read. */
async function readOneReel(url: string, deps: ApifyDeps, ctx: string): Promise<{ link: VideoLink; read: ActorRead }> {
  const link = parseVideoLink(url);
  if (!link || link.platform !== "instagram") throw new IngestError("ssrf_rejected", url);
  try {
    const read = await runInstagramActor(
      deps.client ?? defaultApifyClient(),
      IG_REEL_ACTOR,
      { username: [link.canonicalUrl], resultsLimit: 1 },
      ctx,
    );
    return { link, read };
  } catch (cause) {
    throw new IngestError(classifyApifyError(cause), url, cause);
  }
}

/**
 * Resolve ONE Instagram reel link to its downloadable mp4 (the reel's own signed CDN file, ~1.5 days;
 * download it right after). Throws IngestError (spec 2026-12-07 §4):
 *   - `not_found`      — the run finished with nothing, or an error item: a deleted or private reel;
 *   - `no_media_url`   — the post is a photo or a carousel, or carries no video file;
 *   - `ssrf_rejected`  — not an Instagram reel link, or the file is not on an allowed host;
 *   - `upstream_limit` — the usage cap; `scrape_failed` — any other refusal, a failed run, a hang.
 */
export async function resolveInstagramVideo(url: string, deps: ApifyDeps = {}): Promise<ResolvedVideo> {
  const { link, read } = await readOneReel(url, deps, "instagram-reel");
  const { run, items } = read;
  if (items.length === 0) {
    if (classifyApifyRun(run, 0) === "not_found_or_private") throw new IngestError("not_found", url);
    throw new IngestError("scrape_failed", url, emptyDatasetCause(run));
  }
  const raw = items[0] as Record<string, unknown>;
  if (raw.error !== undefined || raw.errorCode !== undefined) throw new IngestError("not_found", url);
  const r = parseInstagramReelItem(raw);
  if (!r || r.type !== "Video" || !r.videoUrl) throw new IngestError("no_media_url", url);
  if (!isAllowedMp4Host(r.videoUrl)) throw new IngestError("ssrf_rejected", url);

  return {
    mp4Url: r.videoUrl,
    durationSeconds: r.videoDuration ?? 0,
    ...(r.displayUrl ? { coverUrl: r.displayUrl } : {}),
    ...(r.ownerUsername ? { handle: r.ownerUsername.toLowerCase() } : {}),
    ...(typeof r.videoPlayCount === "number" && r.videoPlayCount > 0 ? { views: r.videoPlayCount } : {}),
    videoUrl: link.canonicalUrl,
    platform: "instagram",
  };
}

/**
 * Public numbers for ONE posted Instagram reel (the "Posted it?" read, PR4). null for a deleted or
 * private reel (the run finished with nothing, or an error item) and for a post that is not a usable
 * reel; throws IngestError when the run itself failed (same contract as the TikTok read).
 */
export async function scrapeInstagramPostMetrics(url: string, deps: ApifyDeps = {}): Promise<VideoData | null> {
  const { read } = await readOneReel(url, deps, "instagram-reel-metrics");
  const { run, items } = read;
  if (items.length === 0) {
    if (classifyApifyRun(run, 0) === "not_found_or_private") return null;
    throw new IngestError("empty_dataset", url, emptyDatasetCause(run));
  }
  const raw = items[0] as Record<string, unknown>;
  if (raw.error !== undefined || raw.errorCode !== undefined) return null;
  return remapInstagramReel(raw);
}

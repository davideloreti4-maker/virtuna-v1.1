import type { VideoPlatform } from "@/lib/platform/video-link";

export interface ProfileData {
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  verified: boolean;
  followerCount: number;
  followingCount: number;
  /**
   * Total likes across the account. TikTok-specific (authorMeta.heart). Instagram and
   * YouTube expose NO profile-level total-likes, so their remaps set this to 0 — an honest
   * absence the analytics layer drops (never rendered as a fake "Likes: 0" tile), NOT a
   * fabricated engagement number.
   */
  heartCount: number;
  videoCount: number;
  /**
   * Profile-level total views. Populated by YouTube (channelTotalViews — lifetime channel
   * views → the "Views" tile). TikTok and Instagram profiles expose no such total (TikTok's
   * Views tile is a windowed per-post SUM computed by the cron, not this field), so their
   * remaps leave it undefined → the Views tile is omitted honestly. Optional/additive.
   */
  viewCount?: number | null;
}

export interface VideoData {
  platformVideoId: string;
  videoUrl: string;
  caption: string;
  views: number;
  likes: number;
  comments: number;
  /** null when the platform does not expose it (Instagram): an honest gap, never a 0. */
  shares: number | null;
  /** null when the platform does not expose it (Instagram): an honest gap, never a 0. */
  saves: number | null;
  hashtags: string[];
  durationSeconds: number;
  postedAt: Date;
  /**
   * Free native-subtitle WEBVTT URL (§P.12 — `tiktokLink`, no auth). Present only on the
   * profile-bundle scrape (downloadSubtitlesOptions). Optional/additive — existing
   * Discover/Explore/single-post paths leave it undefined. Feeds creator-voice synthesis.
   */
  subtitleUrl?: string;
  /** True if the post is pinned (skews engagement ratios — excluded from the bundle). */
  isPinned?: boolean;
  /**
   * Downloadable mp4 URL (private Apify KV-store record) — populated on the profile-bundle
   * scrape when `shouldDownloadVideos:true`. The record is readable only with the Apify token,
   * and the token never goes on the URL: calibration downloads it server-side with the token in
   * a header and hands the watch a short-lived signed copy (`withWatchableUrl`,
   * audience/enrich-signature.ts). Still no per-video Apify rehost run. Optional — absent on
   * metadata-only Discover/Explore paths and on a bundle pulled with `downloadVideos: false`.
   */
  mediaUrl?: string;
  /**
   * The post's audio track (Instagram reels only, the actor's `audioUrl`). The input to speech-to-text when the
   * platform publishes no subtitles (spec 2026-12-07, Task 31). Signed CDN URL, short-lived.
   */
  audioUrl?: string;
  /**
   * Static cover-image URL for the post (clockworks `videoMeta.coverUrl`). A TikTok-CDN
   * signed image — ephemeral (expires), so it is DISPLAY-ONLY (Account Read cover strip,
   * Discover/Remix thumbnails) and never persisted as a stable reference. Optional —
   * absent on metadata-only paths that don't surface a thumbnail.
   */
  coverUrl?: string;
  /**
   * Author-level aggregates from clockworks `authorMeta`. The ONLY stable denominator available
   * without a second scrape — `heart / videoCount` is that creator's lifetime average likes per
   * post, which (unlike a result-set median) does not move with `resultsPerPage`.
   * Optional/additive: absent when the actor returns no authorMeta, and absent rather than
   * zero-filled when the aggregates are missing, so a baseline is never derived from nothing.
   */
  author?: {
    handle: string;
    fans: number;
    heart: number;
    videoCount: number;
  };
}

/**
 * One `tiktok-profile-scraper` run = profile + N videos + free subtitle links (§P.1
 * 1-scrape collapse). Replaces the old parallel `scrapeProfile` + `scrapeVideos` pair
 * for the calibration path.
 */
export interface ProfileBundle {
  profile: ProfileData;
  videos: VideoData[];
  /** Native-subtitle coverage, e.g. "6/8" — recorded in signature provenance. */
  subCoverage: string;
}

/**
 * Resolved video result returned by resolveVideoUrl.
 * mp4Url is a validated, SSRF-checked URL ready for downstream fetch (Plan 03).
 */
export interface ResolvedVideo {
  mp4Url: string;
  durationSeconds: number;
  /**
   * Static cover-image URL for the resolved post (clockworks `videoMeta.coverUrl`). An
   * ephemeral TikTok-CDN image — display-only (the Remix card's source thumbnail).
   * Optional — absent when the rehost item carried no cover.
   */
  coverUrl?: string;
  /**
   * Who made the post, and how it did. The actor already returns both on the SAME item we
   * parse for `mediaUrls` (`authorMeta.name`, `playCount`) — they were simply dropped, so a
   * Remix card could show the video's picture but not its author. Attribution is what makes
   * a source citable, so they come through now.
   *
   * Optional and honest: absent when the item carried no author block. NOTE these are the
   * only two facts we hold about a remix source — there is no follower baseline and so no
   * outlier multiplier, unlike a grounding `RetrievedExample`. Do not synthesize one.
   */
  handle?: string;
  views?: number;
  /** Canonical post permalink (`webVideoUrl`) — makes the receipt clickable back to source. */
  videoUrl?: string;
  /** Which platform the post is on. Set by the Instagram resolver; absent means TikTok. */
  platform?: VideoPlatform;
}

/**
 * Called with the profile and posts as a bundle scrape lands them (same run(s), no extra spend).
 * The same shape `scrapeProfileBundle`'s `onPartial` has always had (calibration.ts names it too).
 */
export type ScrapePartial = (partial: { profile: ProfileData | null; videos: VideoData[] }) => void;

/**
 * Typed failure discriminant for all non-success paths in resolveVideoUrl.
 *
 * - empty_dataset   : Apify returned 0 items (unexpected empty run)
 * - no_media_url    : Item present but no mediaUrls / empty array (carousel, photo post)
 * - not_found       : Item present but item.error set — deleted / private / 404 post
 * - ssrf_rejected   : Resolved mp4 host is not in the HTTPS TikTok/Apify-CDN allowlist
 * - scrape_failed   : Actor call threw (network, timeout, actor crash)
 * - upstream_limit  : Apify refused to run: the account's usage is spent (403 monthly hard limit,
 *                     402 pre-run reservation). Nothing ran, nothing was charged (spec 2026-12-07 §4)
 * - download_failed : The post was found but its video file would not download (logged with the
 *                     HTTP status)
 */
export type IngestErrorKind =
  | "empty_dataset"
  | "no_media_url"
  | "not_found"
  | "ssrf_rejected"
  | "scrape_failed"
  | "upstream_limit"
  | "download_failed";

/** Typed error for all resolveVideoUrl failure classes. Carries kind + originating URL. */
export class IngestError extends Error {
  readonly kind: IngestErrorKind;
  readonly url: string;

  constructor(kind: IngestErrorKind, url: string, cause?: unknown) {
    super(`IngestError[${kind}]: ${url}`);
    this.name = "IngestError";
    this.kind = kind;
    this.url = url;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

export interface ScrapingProvider {
  /** Scrape a single TikTok profile by handle. Throws if profile not found. */
  scrapeProfile(handle: string): Promise<ProfileData>;

  /**
   * Scrape a single Instagram profile by handle (light, profile-only — no media download).
   * Powers the multi-platform connect → analytics path. heartCount is 0 (IG has no
   * profile-level total-likes) and viewCount is undefined (no profile view total). Optional
   * so existing mock/TikTok-only providers stay valid. Throws if the profile isn't found.
   */
  scrapeInstagramProfile?(handle: string): Promise<ProfileData>;

  /**
   * Scrape a single YouTube channel by handle (light, channel-only). heartCount is 0 (no
   * channel-level total-likes), followingCount is 0 (no "following" concept), and viewCount
   * carries the lifetime channelTotalViews (→ the Views tile). Optional so existing
   * mock/TikTok-only providers stay valid. Throws if the channel isn't found.
   */
  scrapeYouTubeChannel?(handle: string): Promise<ProfileData>;

  /**
   * §P 1-scrape collapse: ONE `tiktok-profile-scraper` run returns the profile +
   * N latest videos (pinned excluded) + free native subtitle links. Replaces the
   * parallel scrapeProfile + scrapeVideos pair on the calibration path. Throws if
   * the handle returns no data. Optional so existing mock providers stay valid.
   *
   * `onPartial` is called with the profile and posts as the run writes them (same run, no extra
   * spend). `opts.downloadVideos: false` is for a caller that never watches the posts: the same
   * profile, posts, covers and subtitle links come back, with no `mediaUrl` and no mp4 downloaded.
   * Default true. `opts.platform` (default "tiktok"): "instagram" runs the Instagram profile + reel
   * actors instead (instagram.ts `scrapeInstagramBundle`); `downloadVideos` does not apply there.
   * `opts.signal`: the caller gave up, the run is aborted. `opts.waitSecs` (TikTok, default 240): the wait.
   */
  scrapeProfileBundle?(
    handle: string,
    limit?: number,
    onPartial?: ScrapePartial,
    opts?: { downloadVideos?: boolean; platform?: VideoPlatform; signal?: AbortSignal; waitSecs?: number },
  ): Promise<ProfileBundle>;

  /**
   * STAGE 1 of the two-stage pull (spec D12): find CREATORS in a niche, not videos whose caption
   * matches. `searchSection: "/user"` is what makes the difference — a keyword video-search
   * returned a 99-view post and an unrelated clip in the Phase 0 measurement. Returns bare handles
   * (no '@'), de-duplicated. Empty array when nobody matches — the caller degrades visibly.
   */
  searchCreators(query: string, limit?: number): Promise<string[]>;

  /**
   * Scrape a result set for Discover/Explore. `query` is a handle (profile mode) or a
   * niche/search phrase (search mode); `mode` selects the clockworks input field
   * (profiles vs searchQueries). Returns validated videos (invalid items skipped).
   */
  scrapeVideos(
    query: string,
    limit?: number,
    mode?: "profile" | "search",
  ): Promise<VideoData[]>;

  /**
   * Resolve ONE non-owned TikTok or Instagram video URL to a fetchable mp4 URL. Dispatches on
   * `parseVideoLink(url).platform`: Instagram → the reel actor (`platform: "instagram"` on the
   * result); anything else → the TikTok path, unchanged. Throws IngestError on any failure class.
   */
  resolveVideoUrl(url: string): Promise<ResolvedVideo>;

  /**
   * Scrape PUBLIC METRICS for ONE posted TikTok or Instagram URL (outcome capture, FLYWHEEL-01).
   * Instagram (by `parseVideoLink`) reads the reel actor: `shares`/`saves` come back null.
   *
   * Single-URL path → clockworks VIDEO_ACTOR (apidojo forbids single-post URLs,
   * Pitfall 2). Returns the metrics-only VideoData (views/likes/comments/shares/saves);
   * null when the post is deleted/private/404 (so callers degrade honestly, never zero-fill).
   * Throws IngestError on scrape failure / empty dataset / SSRF rejection.
   */
  scrapeSinglePostMetrics(url: string): Promise<VideoData | null>;
}

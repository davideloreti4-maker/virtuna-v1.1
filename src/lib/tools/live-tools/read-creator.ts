// src/lib/tools/live-tools/read-creator.ts
/**
 * read_creator (spec 2026-12-10-router-askback-tools §5): a creator's recent posts, read live, as their usual views and
 * their outliers.
 *
 * `check` (free, before the runner claims a cap slot): the handle must be one (`[A-Za-z0-9._]{2,30}` once an @ is
 * dropped) and the platform TikTok or Instagram (the creator's own when the call names none). While TikTok profiles
 * are known to be broken, a TikTok read is refused here.
 *
 * `run` (a claimed slot): the last 20 posts. Instagram: its profile + reels actors (`scrapeInstagramBundle`). TikTok:
 * the profile bundle without the mp4 downloads. TikTok's profile mode was measured broken upstream on 2026-08-14 (a
 * SUCCEEDED run with an empty dataset after 90 to 130 s of retries, for every handle) and working again on 2026-12-10
 * (20 posts in 22 s). A TikTok run that fits the break (empty after a minute or more, or hung past its wait) refuses
 * further TikTok reads in this process for six hours, so a broken platform stops spending slots. A fast empty run is
 * the account itself (missing, private, or a mistyped handle) and refuses nothing.
 *
 * The read has its own 120 s deadline inside the chat turn (the turn's soft deadline is 270 s): at it, or when the
 * creator presses Stop, the Apify runs are aborted (apify-run.ts) and the answer comes back at once. The deadline is a
 * hang (`timed_out`); a Stop is a Stop, never a failed read and never the TikTok refusal.
 *
 * The summary (`summarizeCreator`) is pure: posts read, the median views, and the posts at 3x the median or more. No
 * follower-based figure: views over followers is a different claim from "over their usual", and this tool makes only
 * the second.
 */
import { ApifyScrapingProvider } from "@/lib/scraping/apify-provider";
import { ApifyRunError, apifyFailureKind } from "@/lib/scraping/apify-errors";
import { untilGivenUp } from "@/lib/scraping/apify-run";
import { scrapeInstagramBundle } from "@/lib/scraping/instagram";
import type { ProfileBundle, VideoData } from "@/lib/scraping/types";
import { createLogger } from "@/lib/logger";
import type { LiveToolContext, LiveToolResult } from "@/lib/tools/live-tools";

const log = createLogger({ module: "tools.live-tools.read-creator" });

type CreatorPlatform = "tiktok" | "instagram";

/** Every I/O step and the clock, injectable for tests. Production uses the real ones. `signal`: give up, abort the run. */
export interface ReadCreatorDeps {
  scrapeTikTok?: (handle: string, limit: number, signal: AbortSignal) => Promise<ProfileBundle>;
  scrapeInstagram?: (handle: string, limit: number, signal: AbortSignal) => Promise<ProfileBundle>;
  now?: () => number;
}

const HANDLE = /^[A-Za-z0-9._]{2,30}$/;
const POSTS_TO_READ = 20;
const OUTLIER_MULTIPLE = 3;
const MAX_OUTLIERS = 5;
const MAX_CAPTION = 120;
/** How long one TikTok run that fits the break refuses TikTok reads in this process. */
export const TIKTOK_REFUSAL_MS = 6 * 60 * 60 * 1000;
/**
 * An empty TikTok run at least this long fits the break (90 to 130 s measured); a healthy read took 22 s. How fast a
 * missing account comes back was not measured: one slower than this refuses TikTok, as every empty run once did.
 */
const BROKEN_RUN_MIN_MS = 60_000;
/** The read's own deadline inside the chat turn. */
export const READ_DEADLINE_MS = 120_000;
/**
 * How long the TikTok run is waited for: inside the deadline, so a run its wait cut short still hands over what it wrote
 * (and Apify stops it by itself a minute later if this process cannot).
 */
export const TIKTOK_WAIT_SECS = 110;

/** Until when TikTok reads are refused (epoch ms); 0 = not refused. Per process, by design: a cold start tries again. */
let tiktokRefusedUntil = 0;

export function _resetTikTokRefusalForTest(): void {
  tiktokRefusedUntil = 0;
}

const DEFAULTS: Required<ReadCreatorDeps> = {
  scrapeTikTok: (handle, limit, signal) =>
    new ApifyScrapingProvider().scrapeProfileBundle(handle, limit, undefined, {
      downloadVideos: false,
      signal,
      waitSecs: TIKTOK_WAIT_SECS,
    }),
  scrapeInstagram: (handle, limit, signal) => scrapeInstagramBundle(handle, limit, undefined, {}, signal),
  now: Date.now,
};

const NO_HANDLE = { ok: false, error: "read_creator needs the account's handle in `handle`" } as const satisfies LiveToolResult;
const BAD_HANDLE = {
  ok: false,
  error: "not an account handle",
  tell_the_creator: "That doesn't look like an account handle. Send the name that comes after the @.",
} as const satisfies LiveToolResult;
const BAD_PLATFORM = {
  ok: false,
  error: "read_creator reads tiktok or instagram accounts",
  tell_the_creator: "I can read TikTok and Instagram accounts only.",
} as const satisfies LiveToolResult;
const TIKTOK_DOWN = {
  ok: false,
  error: "tiktok profiles unavailable",
  tell_the_creator: "I can't read TikTok profiles right now. Instagram works.",
} as const satisfies LiveToolResult;
const NOT_FOUND = {
  ok: false,
  error: "the account was not found or is private",
  tell_the_creator: "I couldn't find that account, or it is private.",
} as const satisfies LiveToolResult;
const READ_FAILED = {
  ok: false,
  error: "the account could not be read",
  tell_the_creator: "I couldn't read that account just now.",
} as const satisfies LiveToolResult;
const STOPPED = { ok: false, error: "stopped before the account was read" } as const satisfies LiveToolResult;

// ─── The summary (pure) ─────────────────────────────────────────────────────────

export interface CreatorOutlier {
  views: number;
  /** views over the median, one decimal. */
  multiple: number;
  caption: string | null;
  /** The post's day (YYYY-MM-DD), or null when the date could not be read. */
  posted: string | null;
}

export interface CreatorSummary {
  posts: number;
  /** The median views of the posts read; null when there were none. */
  usual_views: number | null;
  outliers: CreatorOutlier[];
}

function medianOf(sorted: readonly number[]): number {
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[m]! : (sorted[m - 1]! + sorted[m]!) / 2;
}

function clipCaption(text: string): string | null {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return null;
  return t.length > MAX_CAPTION ? `${t.slice(0, MAX_CAPTION - 1).trimEnd()}…` : t;
}

/**
 * Posts read (pinned posts and posts with no view count left out), their median views, and the posts at 3x the median
 * or more: at most 5, highest first. A median of 0 has no outliers: every post would be "3x" of nothing.
 */
export function summarizeCreator(videos: readonly VideoData[]): CreatorSummary {
  const read = videos.filter((v) => !v.isPinned && Number.isFinite(v.views) && v.views >= 0);
  if (read.length === 0) return { posts: 0, usual_views: null, outliers: [] };
  const median = medianOf(read.map((v) => v.views).sort((a, b) => a - b));
  const outliers =
    median > 0
      ? read
          .filter((v) => v.views >= OUTLIER_MULTIPLE * median)
          .sort((a, b) => b.views - a.views)
          .slice(0, MAX_OUTLIERS)
          .map((v) => ({
            views: v.views,
            multiple: Number((v.views / median).toFixed(1)),
            caption: clipCaption(v.caption ?? ""),
            posted: v.postedAt instanceof Date && Number.isFinite(v.postedAt.getTime()) ? v.postedAt.toISOString().slice(0, 10) : null,
          }))
      : [];
  return { posts: read.length, usual_views: Math.round(median), outliers };
}

// ─── The tool ───────────────────────────────────────────────────────────────────

interface Target {
  handle: string;
  platform: CreatorPlatform;
}

/** The account and platform in the args, or the refusal to answer instead. */
function targetOf(args: Record<string, unknown>, ctx: LiveToolContext): Target | LiveToolResult {
  const handle = typeof args.handle === "string" ? args.handle.trim().replace(/^@+/, "").trim() : "";
  if (!handle) return { ...NO_HANDLE };
  if (!HANDLE.test(handle)) return { ...BAD_HANDLE };
  const named = typeof args.platform === "string" ? args.platform.trim().toLowerCase() : "";
  const asked = named || ctx.platform;
  if (asked !== "tiktok" && asked !== "instagram") return { ...BAD_PLATFORM };
  return { handle, platform: asked };
}

const isTarget = (t: Target | LiveToolResult): t is Target => "handle" in t;
const tiktokRefused = (t: Target, now: number): boolean => t.platform === "tiktok" && now < tiktokRefusedUntil;

export function check(args: Record<string, unknown>, ctx: LiveToolContext, deps: ReadCreatorDeps = {}): LiveToolResult | null {
  if (ctx.signal?.aborted) return { ...STOPPED };
  const target = targetOf(args, ctx);
  if (!isTarget(target)) return target;
  return tiktokRefused(target, (deps.now ?? DEFAULTS.now)()) ? { ...TIKTOK_DOWN } : null;
}

/** The live read: one Apify profile pull (TikTok) or two actors (Instagram). */
export async function run(args: Record<string, unknown>, ctx: LiveToolContext, deps: ReadCreatorDeps = {}): Promise<LiveToolResult> {
  const d = { ...DEFAULTS, ...deps };
  const target = targetOf(args, ctx);
  if (!isTarget(target)) return target;
  if (tiktokRefused(target, d.now())) return { ...TIKTOK_DOWN };
  if (ctx.signal?.aborted) return { ...STOPPED };
  const { handle, platform } = target;

  // The deadline aborts with a typed `timed_out`, so it reads as the hang it is (instagram.ts runInstagramActor does the same).
  const deadline = new AbortController();
  const timer = setTimeout(
    () => deadline.abort(new ApifyRunError("timed_out", `read_creator: no answer within ${READ_DEADLINE_MS / 1_000}s`)),
    READ_DEADLINE_MS,
  );
  const signal = ctx.signal ? AbortSignal.any([ctx.signal, deadline.signal]) : deadline.signal;

  const started = d.now();
  let bundle: ProfileBundle;
  try {
    // untilGivenUp: the answer comes back at the deadline or the Stop even if a scraper is slow to let go.
    const read = platform === "instagram" ? d.scrapeInstagram(handle, POSTS_TO_READ, signal) : d.scrapeTikTok(handle, POSTS_TO_READ, signal);
    bundle = await untilGivenUp(read, signal);
  } catch (err) {
    if (ctx.signal?.aborted) return { ...STOPPED };
    const kind = apifyFailureKind(err);
    const tookMs = d.now() - started;
    // The measured upstream break, not this handle: empty after the actor's minute of retries, or hung past its wait.
    if (platform === "tiktok" && (kind === "timed_out" || (kind === "not_found_or_private" && tookMs >= BROKEN_RUN_MIN_MS))) {
      tiktokRefusedUntil = d.now() + TIKTOK_REFUSAL_MS;
      log.warn("tiktok_profiles_refused", { kind, seconds: Math.round(tookMs / 1000), hours: TIKTOK_REFUSAL_MS / 3_600_000 });
      return { ...TIKTOK_DOWN };
    }
    log.warn("read_failed", { platform, kind: kind ?? "unknown", error: err instanceof Error ? err.name : "unknown" });
    return kind === "not_found_or_private" ? { ...NOT_FOUND } : { ...READ_FAILED };
  } finally {
    clearTimeout(timer);
  }

  const summary = summarizeCreator(bundle.videos);
  return {
    ok: true,
    result: {
      handle,
      platform,
      ...summary,
      ...(summary.posts === 0 ? { note: "the account has no recent posts to read" } : {}),
    },
  };
}

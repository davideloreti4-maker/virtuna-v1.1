/**
 * read-creator.test.ts — read_creator (spec 2026-12-10-router-askback-tools §5): a creator's last 20 posts, read live
 * (TikTok profile bundle without the mp4 downloads, or the Instagram profile + reels actors), summarised as their usual
 * views (the median) and their outliers (3x the median or more, at most 5, highest first). No follower-based figure.
 * TikTok's profile mode was measured broken upstream (an empty finished run); one empty TikTok run refuses TikTok reads
 * for six hours, for free. Faked at the two scrapers, or (for Stop and the 120 s deadline) only at the Apify client
 * under the real provider and Instagram scraper; the summary, the latch and the runner are real. Every handle here is
 * invented.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

// The Apify client (the network boundary), for the Stop and deadline tests that run the real scrapers. Every run starts
// at once and its wait never answers unless a test says so; every start, wait and abort is recorded.
const apify = vi.hoisted(() => ({
  wait: "hang" as "hang" | { status: string },
  starts: [] as Array<{ actorId: string; input: Record<string, unknown>; options: unknown }>,
  waits: [] as Array<{ runId: string; waitSecs: unknown }>,
  aborts: [] as string[],
}));
vi.mock("apify-client", () => {
  class ApifyClient {
    actor(actorId: string) {
      return {
        start: async (input: Record<string, unknown>, options: unknown) => {
          apify.starts.push({ actorId, input, options });
          return { id: `run:${actorId}`, status: "READY", defaultDatasetId: `ds:${actorId}` };
        },
      };
    }
    run(runId: string) {
      return {
        waitForFinish: ({ waitSecs }: { waitSecs?: number } = {}) => {
          apify.waits.push({ runId, waitSecs });
          return apify.wait === "hang" ? new Promise(() => {}) : Promise.resolve({ id: runId, ...apify.wait });
        },
        get: async () => ({ id: runId, status: "RUNNING" }),
        abort: async () => {
          apify.aborts.push(runId);
          return { id: runId, status: "ABORTED" };
        },
        getStreamedLog: async () => undefined,
      };
    }
    dataset() {
      return { listItems: async () => ({ items: [] }) };
    }
  }
  return { ApifyClient };
});

import { createLiveToolRunner, type LiveToolContext } from "@/lib/tools/live-tools";
import {
  _resetTikTokRefusalForTest,
  check,
  READ_DEADLINE_MS,
  run,
  summarizeCreator,
  TIKTOK_REFUSAL_MS,
  TIKTOK_WAIT_SECS,
  type ReadCreatorDeps,
} from "@/lib/tools/live-tools/read-creator";
import { ApifyRunError } from "@/lib/scraping/apify-errors";
import type { ProfileBundle, VideoData } from "@/lib/scraping/types";

const ctx: LiveToolContext = { platform: "tiktok", niche: null };

function post(views: number, over: Partial<VideoData> = {}): VideoData {
  return {
    platformVideoId: `id-${views}`,
    videoUrl: `https://www.instagram.com/reel/${views}/`,
    caption: `Post with ${views} views`,
    views,
    likes: 10,
    comments: 1,
    shares: null,
    saves: null,
    hashtags: [],
    durationSeconds: 20,
    postedAt: new Date("2026-11-20T15:30:00Z"),
    ...over,
  };
}

function bundle(videos: VideoData[]): ProfileBundle {
  return {
    profile: {
      handle: "example_creator",
      displayName: "Example",
      bio: "",
      avatarUrl: "",
      verified: false,
      followerCount: 4_321_987,
      followingCount: 12,
      heartCount: 0,
      videoCount: videos.length,
    },
    videos,
    subCoverage: "none",
  };
}

const VIEWS = [900, 1000, 1100, 1000, 1000, 3000, 2999, 50_000, 8000, 1000, 4500];

afterEach(() => {
  _resetTikTokRefusalForTest();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  apify.wait = "hang";
  apify.starts.length = 0;
  apify.waits.length = 0;
  apify.aborts.length = 0;
});

describe("summarizeCreator", () => {
  it("usual views = the median; outliers = 3x the median or more, highest first, with the multiple", () => {
    // sorted: 900 1000 1000 1000 1000 1100 2999 3000 4500 8000 50000 → median 1100; 3x = 3300
    const s = summarizeCreator(VIEWS.map((v) => post(v)));
    expect(s.posts).toBe(11);
    expect(s.usual_views).toBe(1100);
    expect(s.outliers.map((o) => o.views)).toEqual([50_000, 8000, 4500]);
    expect(s.outliers[0]).toEqual({ views: 50_000, multiple: 45.5, caption: "Post with 50000 views", posted: "2026-11-20" });
  });

  it("the 3x line is inclusive, and an even count takes the middle two", () => {
    // sorted: 1000 1000 2000 3000 → median 1500; 3x = 4500
    expect(summarizeCreator([post(1000), post(3000), post(1000), post(2000)]).usual_views).toBe(1500);
    const t = summarizeCreator([1000, 1000, 1000, 1000, 1000, 3000, 2999].map((v) => post(v)));
    expect(t.usual_views).toBe(1000);
    expect(t.outliers.map((o) => o.views)).toEqual([3000]);
    expect(t.outliers[0]?.multiple).toBe(3);
  });

  it("at most 5 outliers, the highest kept", () => {
    const s = summarizeCreator([...Array(10).fill(100), 400, 500, 600, 700, 800, 900, 1000].map((v) => post(v)));
    expect(s.usual_views).toBe(100);
    expect(s.outliers.map((o) => o.views)).toEqual([1000, 900, 800, 700, 600]);
  });

  it("clips a caption to 120 characters and leaves an unreadable date out", () => {
    const [top] = summarizeCreator([post(10), post(10), post(10), post(10), post(90, { caption: "c".repeat(300), postedAt: new Date(Number.NaN) })]).outliers;
    expect(top?.views).toBe(90);
    expect(top?.caption?.length).toBeLessThanOrEqual(120);
    expect(top?.posted).toBeNull();
  });

  it("no posts, or a median of 0: no outliers and no invented figure", () => {
    expect(summarizeCreator([])).toEqual({ posts: 0, usual_views: null, outliers: [] });
    expect(summarizeCreator([post(0), post(0), post(0), post(50)])).toEqual({ posts: 4, usual_views: 0, outliers: [] });
  });

  it("skips a pinned post and a post with no view count", () => {
    const s = summarizeCreator([post(100), post(100), post(100), post(9000, { isPinned: true }), post(Number.NaN)]);
    expect(s).toEqual({ posts: 3, usual_views: 100, outliers: [] });
  });
});

describe("read_creator check (free, before a cap slot)", () => {
  it("passes a handle (an @ is dropped) on tiktok or instagram, defaulting to the creator's platform", () => {
    expect(check({ handle: "@example.creator_1", platform: "instagram" }, ctx)).toBeNull();
    expect(check({ handle: "example_creator" }, ctx)).toBeNull();
    expect(check({ handle: "example_creator" }, { ...ctx, platform: "instagram" })).toBeNull();
  });

  it("refuses a handle that is not one, naming the tool when it is missing", () => {
    expect(check({}, ctx)).toMatchObject({ ok: false, error: expect.stringContaining("read_creator") });
    for (const handle of ["a", "x".repeat(31), "has space", "bad/handle", "emoji🙂"]) {
      expect(check({ handle, platform: "tiktok" }, ctx)).toMatchObject({ ok: false, tell_the_creator: expect.any(String) });
    }
  });

  it("refuses another platform, or none on a YouTube creator's turn", () => {
    expect(check({ handle: "example_creator", platform: "youtube" }, ctx)).toMatchObject({ ok: false, tell_the_creator: expect.any(String) });
    expect(check({ handle: "example_creator" }, { ...ctx, platform: "youtube" })).toMatchObject({ ok: false });
  });
});

describe("read_creator run (a claimed slot)", () => {
  const deps = (over: Partial<ReadCreatorDeps> = {}): ReadCreatorDeps => ({
    scrapeTikTok: vi.fn(async () => bundle(VIEWS.map((v) => post(v)))),
    scrapeInstagram: vi.fn(async () => bundle(VIEWS.map((v) => post(v)))),
    ...over,
  });

  it("Instagram: reads 20 posts through the Instagram actors and reports the summary, no follower figure", async () => {
    const d = deps();
    const result = await run({ handle: "@example_creator", platform: "instagram" }, ctx, d);
    expect(d.scrapeInstagram).toHaveBeenCalledWith("example_creator", 20, expect.any(AbortSignal));
    expect(d.scrapeTikTok).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: true,
      result: {
        handle: "example_creator",
        platform: "instagram",
        posts: 11,
        usual_views: 1100,
        outliers: summarizeCreator(VIEWS.map((v) => post(v))).outliers,
      },
    });
    expect(JSON.stringify(result)).not.toContain("4321987");
  });

  it("TikTok: reads 20 posts through the TikTok profile bundle", async () => {
    const d = deps();
    const result = await run({ handle: "example_creator" }, ctx, d);
    expect(d.scrapeTikTok).toHaveBeenCalledWith("example_creator", 20, expect.any(AbortSignal));
    expect(result).toMatchObject({ ok: true, result: { platform: "tiktok", posts: 11, usual_views: 1100 } });
  });

  it("an account with no posts to read says so", async () => {
    const result = await run({ handle: "example_creator", platform: "instagram" }, ctx, deps({ scrapeInstagram: async () => bundle([]) }));
    expect(result).toEqual({
      ok: true,
      result: { handle: "example_creator", platform: "instagram", posts: 0, usual_views: null, outliers: [], note: expect.any(String) },
    });
  });

  it("an empty TikTok run after the break's minute of retries refuses TikTok reads for six hours, for free; Instagram still reads", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let now = 1_000_000;
    const empty = vi.fn(async () => {
      now += 95_000; // the measured break: an empty finished run after 90 to 130 s
      throw new ApifyRunError("not_found_or_private", "No profile data returned for handle: example_creator");
    });
    const d = deps({ scrapeTikTok: empty, now: () => now });
    const down = {
      ok: false,
      error: "tiktok profiles unavailable",
      tell_the_creator: "I can't read TikTok profiles right now. Instagram works.",
    };

    expect(await run({ handle: "example_creator", platform: "tiktok" }, ctx, d)).toEqual(down);
    // The refusal is in check: no slot, no run.
    now += TIKTOK_REFUSAL_MS - 1;
    expect(await check({ handle: "other_creator", platform: "tiktok" }, ctx, d)).toEqual(down);
    expect(await check({ handle: "other_creator", platform: "instagram" }, ctx, d)).toBeNull();
    expect(await run({ handle: "other_creator", platform: "tiktok" }, ctx, d)).toEqual(down);
    expect(empty).toHaveBeenCalledTimes(1);
    // Six hours on, TikTok is tried again.
    now += 1;
    expect(await check({ handle: "other_creator", platform: "tiktok" }, ctx, d)).toBeNull();
  });

  it("a fast empty TikTok run is a missing account, not the break: no refusal", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let now = 1_000_000;
    const d = deps({
      now: () => now,
      scrapeTikTok: async () => {
        now += 12_000;
        throw new ApifyRunError("not_found_or_private", "No profile data returned for handle: example_creator");
      },
    });
    expect(await run({ handle: "example_creator", platform: "tiktok" }, ctx, d)).toEqual({
      ok: false,
      error: "the account was not found or is private",
      tell_the_creator: "I couldn't find that account, or it is private.",
    });
    expect(await check({ handle: "other_creator", platform: "tiktok" }, ctx, d)).toBeNull();
  });

  it("a TikTok run that hangs past its wait refuses TikTok too", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const d = deps({ scrapeTikTok: async () => Promise.reject(new ApifyRunError("timed_out", "Apify run status TIMED-OUT: nothing to read")) });
    expect(await run({ handle: "example_creator", platform: "tiktok" }, ctx, d)).toMatchObject({ error: "tiktok profiles unavailable" });
    expect(await check({ handle: "example_creator", platform: "tiktok" }, ctx, d)).toMatchObject({ error: "tiktok profiles unavailable" });
  });

  it("any other failure answers as data with a line for the creator, and sets no refusal", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const failing = deps({
      scrapeTikTok: async () => Promise.reject(new ApifyRunError("provider_unavailable", "Apify run status FAILED: nothing to read")),
      scrapeInstagram: async () => Promise.reject(new ApifyRunError("not_found_or_private", "No profile data returned for handle: example_creator")),
    });
    expect(await run({ handle: "example_creator", platform: "tiktok" }, ctx, failing)).toEqual({
      ok: false,
      error: "the account could not be read",
      tell_the_creator: "I couldn't read that account just now.",
    });
    expect(await check({ handle: "example_creator", platform: "tiktok" }, ctx, failing)).toBeNull();
    expect(await run({ handle: "example_creator", platform: "instagram" }, ctx, failing)).toEqual({
      ok: false,
      error: "the account was not found or is private",
      tell_the_creator: "I couldn't find that account, or it is private.",
    });
  });

  it("a Stop before the read spends nothing", async () => {
    const stopped = new AbortController();
    stopped.abort();
    const d = deps();
    expect(await run({ handle: "example_creator", platform: "instagram" }, { ...ctx, signal: stopped.signal }, d)).toMatchObject({ ok: false });
    expect(d.scrapeInstagram).not.toHaveBeenCalled();
  });
});

describe("read_creator's own deadline and Stop reach Apify (real provider and Instagram scraper, Apify client faked)", () => {
  const TIKTOK_RUN = "run:clockworks/tiktok-profile-scraper";
  const IG_RUNS = ["run:apify/instagram-profile-scraper", "run:apify/instagram-reel-scraper"];
  const started = (n: number) => vi.waitFor(() => expect(apify.starts).toHaveLength(n));

  it("TikTok: one run, no mp4 downloads, waited for 110 s inside the 120 s deadline", async () => {
    vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
    const stop = new AbortController();
    const pending = run({ handle: "example_creator", platform: "tiktok" }, { ...ctx, signal: stop.signal });
    await started(1);
    expect(apify.starts[0]).toMatchObject({
      actorId: "clockworks/tiktok-profile-scraper",
      input: { profiles: ["example_creator"], resultsPerPage: 20, shouldDownloadVideos: false },
      options: { timeout: TIKTOK_WAIT_SECS + 60 },
    });
    await vi.waitFor(() => expect(apify.waits).toEqual([{ runId: TIKTOK_RUN, waitSecs: TIKTOK_WAIT_SECS }]));
    stop.abort();
    await pending;
  });

  it("a Stop mid-read aborts the TikTok run and answers STOPPED, with no TikTok refusal", async () => {
    vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
    const stop = new AbortController();
    const pending = run({ handle: "example_creator", platform: "tiktok" }, { ...ctx, signal: stop.signal });
    await started(1);
    stop.abort();
    expect(await pending).toEqual({ ok: false, error: "stopped before the account was read" });
    await vi.waitFor(() => expect(apify.aborts).toEqual([TIKTOK_RUN]));
    expect(check({ handle: "example_creator", platform: "tiktok" }, ctx)).toBeNull();
  });

  it("a Stop mid-read aborts both Instagram runs and answers STOPPED", async () => {
    vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
    const stop = new AbortController();
    const pending = run({ handle: "example_creator", platform: "instagram" }, { ...ctx, signal: stop.signal });
    await started(2);
    stop.abort();
    expect(await pending).toEqual({ ok: false, error: "stopped before the account was read" });
    await vi.waitFor(() => expect([...apify.aborts].sort()).toEqual(IG_RUNS));
  });

  it("a TikTok run still going at 120 s is aborted, answered as the hang it is, and refuses TikTok", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
    const pending = run({ handle: "example_creator", platform: "tiktok" }, ctx);
    await vi.advanceTimersByTimeAsync(READ_DEADLINE_MS - 1);
    expect(apify.aborts).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({
      ok: false,
      error: "tiktok profiles unavailable",
      tell_the_creator: "I can't read TikTok profiles right now. Instagram works.",
    });
    await vi.waitFor(() => expect(apify.aborts).toEqual([TIKTOK_RUN]));
    expect(check({ handle: "other_creator", platform: "tiktok" }, ctx)).toMatchObject({ error: "tiktok profiles unavailable" });
  });

  it("an Instagram read still going at 120 s is aborted and answered as a failed read (no refusal for Instagram)", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
    const pending = run({ handle: "example_creator", platform: "instagram" }, ctx);
    await vi.advanceTimersByTimeAsync(READ_DEADLINE_MS);
    expect(await pending).toEqual({ ok: false, error: "the account could not be read", tell_the_creator: "I couldn't read that account just now." });
    await vi.waitFor(() => expect([...apify.aborts].sort()).toEqual(IG_RUNS));
    expect(check({ handle: "example_creator", platform: "instagram" }, ctx)).toBeNull();
  });
});

describe("read_creator through the runner", () => {
  it("a bad handle claims no slot", async () => {
    const claim = vi.fn(async () => "ok" as const);
    const runner = createLiveToolRunner({ claim });
    expect(await runner("read_creator", { handle: "bad handle", platform: "tiktok" }, ctx)).toMatchObject({ ok: false });
    expect(claim).not.toHaveBeenCalled();
  });
});

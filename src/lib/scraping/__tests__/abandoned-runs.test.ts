/** @vitest-environment node */

/**
 * A run we stop waiting for is aborted, never left charging (2026-12-08: two Instagram runs Apify had
 * migrated sat RUNNING after the build gave up at 180 s, until aborted by hand).
 *
 * Real instagram.ts, real provider, real apify-run.ts; only the Apify client (the network boundary)
 * is stood in for. Each actor is scripted: how its start answers, what the wait returns (or that it
 * never returns), what a poll reads, what its dataset holds, and how an abort answers. Every start,
 * wait and abort is recorded.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import probe from "./fixtures/instagram-reels.json";

type Script = {
  /** The start is refused with this error (the usage cap, a bad token). */
  refuse?: unknown;
  /** The start answers only after this many ms (never, if Infinity). */
  startAfterMs?: number;
  /** What the wait returns, "hang" for a wait that never answers, or an Error it fails with. */
  wait?: { status: string } | "hang" | Error;
  /** The status a poll reads (the progressive pull). */
  polled?: string;
  items?: unknown[];
  /** How an abort answers. */
  abort?: "fails" | "hangs";
  /** The run's streamed log has gone quiet: stopping it waits for a line that never comes. */
  logStalls?: boolean;
};

const apify = vi.hoisted(() => ({
  scripts: {} as Record<string, Script>,
  starts: [] as Array<{ actorId: string; input: Record<string, unknown>; options: unknown }>,
  waits: [] as Array<{ runId: string; waitSecs: unknown }>,
  aborts: [] as string[],
}));

vi.mock("apify-client", () => {
  const actorOf = (runId: string) => runId.replace(/^run:/, "");
  const runOf = (actorId: string, status: string) => ({
    id: `run:${actorId}`,
    status,
    defaultDatasetId: `ds:${actorId}`,
  });
  class ApifyClient {
    actor(actorId: string) {
      return {
        start: (input: Record<string, unknown>, options: unknown) => {
          apify.starts.push({ actorId, input, options });
          const s = apify.scripts[actorId] ?? {};
          if (s.refuse) return Promise.reject(s.refuse);
          const started = runOf(actorId, "READY");
          if (s.startAfterMs === Infinity) return new Promise(() => {});
          if (s.startAfterMs) return new Promise((r) => setTimeout(() => r(started), s.startAfterMs));
          return Promise.resolve(started);
        },
      };
    }
    run(runId: string) {
      const actorId = actorOf(runId);
      const s = () => apify.scripts[actorId] ?? {};
      return {
        waitForFinish: ({ waitSecs }: { waitSecs?: number } = {}) => {
          apify.waits.push({ runId, waitSecs });
          const wait = s().wait ?? { status: "SUCCEEDED" };
          if (wait === "hang") return new Promise(() => {});
          if (wait instanceof Error) return Promise.reject(wait);
          return Promise.resolve(runOf(actorId, wait.status));
        },
        get: async () => runOf(actorId, s().polled ?? "RUNNING"),
        abort: () => {
          apify.aborts.push(runId);
          if (s().abort === "fails") return Promise.reject(new Error("Apify API 500"));
          if (s().abort === "hangs") return new Promise(() => {});
          return Promise.resolve(runOf(actorId, "ABORTED"));
        },
        getStreamedLog: async () =>
          s().logStalls ? { start: () => {}, stop: () => new Promise<void>(() => {}) } : undefined,
      };
    }
    dataset(datasetId: string) {
      const items = apify.scripts[datasetId.replace(/^ds:/, "")]?.items ?? [];
      return { listItems: async ({ offset = 0 }: { offset?: number } = {}) => ({ items: items.slice(offset) }) };
    }
  }
  return { ApifyClient };
});

import { ApifyClient } from "apify-client";

import { apifyFailureKind } from "../apify-errors";
import { ABORT_WAIT_MS, RUN_TIMEOUT_MARGIN_SECS } from "../apify-run";
import { ApifyScrapingProvider } from "../apify-provider";
import {
  DEADLINE_MS,
  IG_PROFILE_ACTOR,
  IG_REEL_ACTOR,
  WAIT_SECS,
  scrapeInstagramBundle,
  scrapeInstagramReels,
} from "../instagram";

const REELS: unknown[] = probe.run1_profile.items;
const PROFILE = {
  username: "garyvee",
  fullName: "Gary Vaynerchuk",
  biography: "",
  verified: true,
  private: false,
  followersCount: 10_000_000,
  followsCount: 1,
  postsCount: 10_000,
  profilePicUrl: "https://scontent.cdninstagram.com/pic.jpg",
};
const TIKTOK_ITEM = {
  id: "7386776370245815560",
  webVideoUrl: "https://www.tiktok.com/@zachking/video/7386776370245815560",
  text: "caption",
  createTime: 1_717_000_000,
  playCount: 50_000,
  diggCount: 1_000,
  shareCount: 100,
  commentCount: 200,
  collectCount: 300,
  hashtags: [],
  videoMeta: { duration: 20 },
  mediaUrls: ["https://api.apify.com/v2/key-value-stores/kv1/records/video-1.mp4"],
  authorMeta: { name: "zachking", nickName: "Zach King", signature: "", verified: true, fans: 1, following: 1, heart: 1, video: 1 },
};
const TIKTOK_PROFILE_ACTOR = "clockworks/tiktok-profile-scraper";

const IG_REEL_RUN = `run:${IG_REEL_ACTOR}`;
const IG_PROFILE_RUN = `run:${IG_PROFILE_ACTOR}`;
const TIKTOK_PROFILE_RUN = `run:${TIKTOK_PROFILE_ACTOR}`;

const client = () => new ApifyClient();
const provider = () => new ApifyScrapingProvider("apify_api_test_token");
const caught = (p: Promise<unknown>) => p.then(() => new Error("expected a failure"), (e: unknown) => e);
const quotaError = () =>
  Object.assign(new Error("Monthly usage hard limit exceeded"), {
    name: "ApifyApiError",
    statusCode: 403,
    type: "platform-feature-disabled",
  });

beforeEach(() => {
  apify.scripts = {};
  apify.starts.length = 0;
  apify.waits.length = 0;
  apify.aborts.length = 0;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("an Instagram pull that passes its deadline", () => {
  it("aborts the run whose wait never answered, then reports timed_out (the 2026-12-08 migration)", async () => {
    vi.useFakeTimers();
    apify.scripts[IG_REEL_ACTOR] = { wait: "hang" };
    const pending = caught(scrapeInstagramReels("garyvee", 12, { client: client() }));

    await vi.advanceTimersByTimeAsync(DEADLINE_MS - 1);
    expect(apify.aborts).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);
    expect(apifyFailureKind(await pending)).toBe("timed_out");
    expect(apify.aborts).toEqual([IG_REEL_RUN]);
  });

  it("a start that answers only after the deadline: timed_out at the deadline, the run aborted once it exists", async () => {
    vi.useFakeTimers();
    apify.scripts[IG_REEL_ACTOR] = { startAfterMs: DEADLINE_MS + 5_000 };
    const pending = caught(scrapeInstagramReels("garyvee", 12, { client: client() }));

    await vi.advanceTimersByTimeAsync(DEADLINE_MS);
    expect(apifyFailureKind(await pending)).toBe("timed_out");
    expect(apify.aborts).toEqual([]);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(apify.aborts).toEqual([IG_REEL_RUN]);
  });

  it("an abort that fails or never answers changes nothing about the answer, and holds it at most ABORT_WAIT_MS", async () => {
    vi.useFakeTimers();
    apify.scripts[IG_REEL_ACTOR] = { wait: "hang", abort: "fails" };
    const failed = caught(scrapeInstagramReels("garyvee", 12, { client: client() }));
    await vi.advanceTimersByTimeAsync(DEADLINE_MS);
    expect(apifyFailureKind(await failed)).toBe("timed_out");

    apify.scripts[IG_REEL_ACTOR] = { wait: "hang", abort: "hangs" };
    let settled = false;
    const slow = caught(scrapeInstagramReels("garyvee", 12, { client: client() })).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(DEADLINE_MS + ABORT_WAIT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(apifyFailureKind(await slow)).toBe("timed_out");
    expect(apify.aborts).toEqual([IG_REEL_RUN, IG_REEL_RUN]);
  });

  it("a run whose log went quiet (a migrated run) never holds the answer past the abort", async () => {
    vi.useFakeTimers();
    apify.scripts[IG_REEL_ACTOR] = { wait: "hang", abort: "hangs", logStalls: true };
    let settled = false;
    const pending = caught(scrapeInstagramReels("garyvee", 12, { client: client() })).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(DEADLINE_MS + ABORT_WAIT_MS);
    expect(settled).toBe(true);
    expect(apifyFailureKind(await pending)).toBe("timed_out");
  });
});

describe("an Instagram pull that ends on its own", () => {
  it("Apify's wait ran out with the run RUNNING: the run is aborted and what it wrote is still read", async () => {
    apify.scripts[IG_REEL_ACTOR] = { wait: { status: "RUNNING" }, items: REELS };
    const reels = await scrapeInstagramReels("garyvee", 12, { client: client() });
    expect(reels).toHaveLength(11);
    expect(apify.aborts).toEqual([IG_REEL_RUN]);
  });

  it.each(["SUCCEEDED", "FAILED", "TIMED-OUT", "ABORTED"])("a %s run is never aborted", async (status) => {
    apify.scripts[IG_REEL_ACTOR] = { wait: { status }, items: REELS };
    await scrapeInstagramReels("garyvee", 12, { client: client() });
    expect(apify.aborts).toEqual([]);
  });

  it("a wait that fails (the API errored) aborts the run it can no longer follow", async () => {
    apify.scripts[IG_REEL_ACTOR] = { wait: new Error("socket hang up") };
    const err = await caught(scrapeInstagramReels("garyvee", 12, { client: client() }));
    expect(apifyFailureKind(err)).toBe("provider_unavailable");
    expect(apify.aborts).toEqual([IG_REEL_RUN]);
  });

  it("a refused start (the usage cap) leaves nothing to abort", async () => {
    apify.scripts[IG_REEL_ACTOR] = { refuse: quotaError() };
    const err = await caught(scrapeInstagramReels("garyvee", 12, { client: client() }));
    expect(apifyFailureKind(err)).toBe("quota");
    expect(apify.aborts).toEqual([]);
  });

  it("asks Apify to stop the run by itself a minute after we stop waiting (the backstop if this process dies)", async () => {
    apify.scripts[IG_REEL_ACTOR] = { items: REELS };
    await scrapeInstagramReels("garyvee", 12, { client: client() });
    expect(apify.starts[0]?.options).toEqual({ timeout: WAIT_SECS + RUN_TIMEOUT_MARGIN_SECS });
    expect(apify.waits).toEqual([{ runId: IG_REEL_RUN, waitSecs: WAIT_SECS }]);
  });
});

describe("the Instagram bundle stops the other run when one fails", () => {
  it("no such account: the reel run still going is aborted before the build reports it", async () => {
    apify.scripts[IG_PROFILE_ACTOR] = { items: [] };
    apify.scripts[IG_REEL_ACTOR] = { wait: "hang" };
    const err = await caught(scrapeInstagramBundle("ghost", 12, undefined, { client: client() }));
    expect(apifyFailureKind(err)).toBe("not_found_or_private");
    expect(apify.aborts).toEqual([IG_REEL_RUN]);
  });

  it("the reel run is refused (the usage cap): the profile run still going is aborted", async () => {
    apify.scripts[IG_PROFILE_ACTOR] = { wait: "hang" };
    apify.scripts[IG_REEL_ACTOR] = { refuse: quotaError() };
    const err = await caught(scrapeInstagramBundle("garyvee", 12, undefined, { client: client() }));
    expect(apifyFailureKind(err)).toBe("quota");
    expect(apify.aborts).toEqual([IG_PROFILE_RUN]);
  });

  it("both runs migrated and never came back: both aborted at the deadline", async () => {
    vi.useFakeTimers();
    apify.scripts[IG_PROFILE_ACTOR] = { wait: "hang" };
    apify.scripts[IG_REEL_ACTOR] = { wait: "hang" };
    const pending = caught(scrapeInstagramBundle("garyvee", 12, undefined, { client: client() }));
    await vi.advanceTimersByTimeAsync(DEADLINE_MS);
    expect(apifyFailureKind(await pending)).toBe("timed_out");
    expect([...apify.aborts].sort()).toEqual([IG_PROFILE_RUN, IG_REEL_RUN].sort());
  });

  it("the caller gives up (a Stop, its own deadline): both runs are aborted and the build rejects with its reason", async () => {
    apify.scripts[IG_PROFILE_ACTOR] = { wait: "hang" };
    apify.scripts[IG_REEL_ACTOR] = { wait: "hang" };
    const stop = new AbortController();
    const pending = caught(scrapeInstagramBundle("garyvee", 12, undefined, { client: client() }, stop.signal));
    await vi.waitFor(() => expect(apify.waits).toHaveLength(2));
    const why = new Error("stopped");
    stop.abort(why);
    expect(apifyFailureKind(await pending)).toBe("provider_unavailable");
    expect([...apify.aborts].sort()).toEqual([IG_PROFILE_RUN, IG_REEL_RUN].sort());
  });

  it("a bundle that succeeds aborts nothing", async () => {
    apify.scripts[IG_PROFILE_ACTOR] = { items: [PROFILE] };
    apify.scripts[IG_REEL_ACTOR] = { items: REELS };
    const bundle = await scrapeInstagramBundle("garyvee", 12, undefined, { client: client() });
    expect(bundle.videos).toHaveLength(9);
    expect(apify.aborts).toEqual([]);
  });
});

describe("the TikTok provider", () => {
  it("a blocking pull whose wait ran out with the run RUNNING: aborted, its posts still read", async () => {
    apify.scripts[TIKTOK_PROFILE_ACTOR] = { wait: { status: "RUNNING" }, items: [TIKTOK_ITEM] };
    const bundle = await provider().scrapeProfileBundle("zachking");
    expect(bundle.videos).toHaveLength(1);
    expect(apify.aborts).toEqual([TIKTOK_PROFILE_RUN]);
    expect(apify.starts[0]?.options).toEqual({ timeout: 240 + RUN_TIMEOUT_MARGIN_SECS });
  });

  it("a blocking pull that finished is never aborted", async () => {
    apify.scripts[TIKTOK_PROFILE_ACTOR] = { items: [TIKTOK_ITEM] };
    await provider().scrapeProfileBundle("zachking");
    expect(apify.aborts).toEqual([]);
  });

  it("a caller that passes no signal and no wait: today's 240 s wait and run timeout", async () => {
    apify.scripts[TIKTOK_PROFILE_ACTOR] = { items: [TIKTOK_ITEM] };
    await provider().scrapeProfileBundle("zachking", 12, undefined, { downloadVideos: false });
    expect(apify.starts[0]?.options).toEqual({ timeout: 240 + RUN_TIMEOUT_MARGIN_SECS });
    expect(apify.waits).toEqual([{ runId: TIKTOK_PROFILE_RUN, waitSecs: 240 }]);
  });

  it("opts.waitSecs sets the wait and Apify's own timeout", async () => {
    apify.scripts[TIKTOK_PROFILE_ACTOR] = { items: [TIKTOK_ITEM] };
    await provider().scrapeProfileBundle("zachking", 12, undefined, { downloadVideos: false, waitSecs: 110 });
    expect(apify.starts[0]?.options).toEqual({ timeout: 110 + RUN_TIMEOUT_MARGIN_SECS });
    expect(apify.waits).toEqual([{ runId: TIKTOK_PROFILE_RUN, waitSecs: 110 }]);
  });

  it("a blocking pull whose caller gives up: the run is aborted and the call rejects with the caller's reason", async () => {
    apify.scripts[TIKTOK_PROFILE_ACTOR] = { wait: "hang" };
    const stop = new AbortController();
    const pending = caught(provider().scrapeProfileBundle("zachking", 12, undefined, { downloadVideos: false, signal: stop.signal }));
    await vi.waitFor(() => expect(apify.waits).toHaveLength(1));
    const why = new Error("stopped");
    stop.abort(why);
    expect(await pending).toBe(why);
    expect(apify.aborts).toEqual([TIKTOK_PROFILE_RUN]);
  });

  it("the progressive pull whose caller gives up between polls: the run is aborted and the call rejects with the reason", async () => {
    vi.useFakeTimers();
    apify.scripts[TIKTOK_PROFILE_ACTOR] = { polled: "RUNNING", items: [] };
    const stop = new AbortController();
    const pending = caught(provider().scrapeProfileBundle("zachking", 12, () => {}, { signal: stop.signal }));
    await vi.advanceTimersByTimeAsync(3_000);
    expect(apify.aborts).toEqual([]);
    const why = new Error("stopped");
    stop.abort(why);
    expect(await pending).toBe(why);
    expect(apify.aborts).toEqual([TIKTOK_PROFILE_RUN]);
  });

  it("the progressive pull (calibration) still RUNNING at its 240 s deadline: aborted, timed_out", async () => {
    vi.useFakeTimers();
    apify.scripts[TIKTOK_PROFILE_ACTOR] = { polled: "RUNNING", items: [] };
    const pending = caught(provider().scrapeProfileBundle("zachking", 12, () => {}));
    await vi.advanceTimersByTimeAsync(240_000 + 3_000);
    expect(apifyFailureKind(await pending)).toBe("timed_out");
    expect(apify.aborts).toEqual([TIKTOK_PROFILE_RUN]);
    expect(apify.starts[0]?.options).toEqual({ timeout: 240 + RUN_TIMEOUT_MARGIN_SECS });
  });

  it("the progressive pull that finished is never aborted", async () => {
    vi.useFakeTimers();
    apify.scripts[TIKTOK_PROFILE_ACTOR] = { polled: "SUCCEEDED", items: [TIKTOK_ITEM] };
    const pending = provider().scrapeProfileBundle("zachking", 12, () => {});
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(pending).resolves.toMatchObject({ videos: [expect.anything()] });
    expect(apify.aborts).toEqual([]);
  });
});

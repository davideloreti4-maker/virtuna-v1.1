/** @vitest-environment node */

/**
 * WHY a pull produced nothing — the provider used to have one answer for every cause.
 *
 * `.call()` returns after `waitSecs` whatever state the run is in, and the provider read the
 * dataset as-is: a monthly-cap refusal, a crashed actor, a run still going when the wait ended and
 * a genuinely private account all surfaced as "No profile data returned for handle" (or as an
 * empty list), which every route then printed as "Check the handle and try again". The shapes
 * below are the measured ones (memory: apify-free-plan-hard-limit — 403 platform-feature-disabled
 * "Monthly usage hard limit exceeded", 402 not-enough-usage-to-run-paid-actor).
 *
 * Real code under test: `ApifyScrapingProvider` and its classifier. Only the Apify client — the
 * network boundary — is faked.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  /** What `.call()` / the final `run.get()` resolves with. */
  run: { defaultDatasetId: "ds-1", status: "SUCCEEDED" } as unknown,
  /** When set, `.call()` and `.start()` reject with it (a refused or unreachable run). */
  clientError: null as unknown,
  items: [] as unknown[],
}));

vi.mock("apify-client", () => {
  class ApifyClient {
    actor() {
      return {
        start: async () => {
          if (fake.clientError) throw fake.clientError;
          return { id: "run-1", defaultDatasetId: "ds-1", status: "RUNNING" };
        },
      };
    }
    run() {
      // The blocking pull waits (`waitForFinish`), the progressive one polls (`get`): both see fake.run.
      return { get: async () => fake.run, waitForFinish: async () => fake.run, abort: async () => ({}) };
    }
    dataset() {
      return { listItems: async () => ({ items: fake.items }) };
    }
  }
  return { ApifyClient };
});

import {
  ApifyScrapingProvider,
  apifyClientErrorKind,
  apifyFailureKind,
  classifyApifyRun,
} from "../apify-provider";
import { IngestError } from "../types";
import { apifyProfileSchema } from "@/lib/schemas/competitor";

const TOKEN = "apify_api_SECRET_do_not_print";
const provider = () => new ApifyScrapingProvider(TOKEN);

// ─── Fixtures: the shapes Apify really answers with ──────────────────────────────

const profileItem = {
  authorMeta: {
    name: "realcreator",
    nickName: "Real Creator",
    signature: "bio",
    avatar: "https://cdn/a.jpg",
    verified: false,
    fans: 1200,
    following: 10,
    heart: 5000,
    video: 12,
  },
};

const videoItem = (i: number) => ({
  id: `vid_${i}`,
  webVideoUrl: `https://www.tiktok.com/@realcreator/video/${i}`,
  text: "caption",
  createTime: 1_717_000_000,
  playCount: 50_000,
  diggCount: 1_000,
  shareCount: 100,
  commentCount: 200,
  collectCount: 300,
  hashtags: [],
  videoMeta: { duration: 20 },
});

/** The client's own error class, as far as the provider can see it: a status code, a type, a message. */
const apiError = (statusCode: number, type: string, message: string) =>
  Object.assign(new Error(message), { name: "ApifyApiError", statusCode, type });

const HARD_LIMIT = () => apiError(403, "platform-feature-disabled", "Monthly usage hard limit exceeded");
const NOT_ENOUGH_USAGE = () =>
  apiError(
    402,
    "not-enough-usage-to-run-paid-actor",
    "Your remaining usage of $0.307117 this billing cycle isn't enough for this run.",
  );

const kindOf = async (run: Promise<unknown>) => {
  const err = await run.then(
    () => {
      throw new Error("expected the pull to fail, and it returned");
    },
    (e: unknown) => e,
  );
  return { err: err as Error, kind: apifyFailureKind(err) };
};

beforeEach(() => {
  fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
  fake.clientError = null;
  fake.items = [];
});

afterEach(() => {
  vi.useRealTimers();
});

// ─── The classifier, alone ───────────────────────────────────────────────────────

describe("classifyApifyRun — a finished `.call()` result", () => {
  it("is ok whenever something usable came back", () => {
    expect(classifyApifyRun({ status: "SUCCEEDED" }, 3)).toBe("ok");
    // A run cut short that still wrote rows keeps them: nothing is thrown away to make a point.
    expect(classifyApifyRun({ status: "TIMED-OUT" }, 3)).toBe("ok");
  });

  it("only a run that SUCCEEDED with nothing to show is about the creator's handle or link", () => {
    expect(classifyApifyRun({ status: "SUCCEEDED" }, 0)).toBe("not_found_or_private");
  });

  it("a run that failed or was aborted is the provider's failure", () => {
    expect(classifyApifyRun({ status: "FAILED" }, 0)).toBe("provider_unavailable");
    expect(classifyApifyRun({ status: "ABORTED" }, 0)).toBe("provider_unavailable");
    expect(classifyApifyRun({ status: "ABORTING" }, 0)).toBe("provider_unavailable");
  });

  it("a run still going when the wait ended, or timed out, is a timeout", () => {
    expect(classifyApifyRun({ status: "RUNNING" }, 0)).toBe("timed_out");
    expect(classifyApifyRun({ status: "READY" }, 0)).toBe("timed_out");
    expect(classifyApifyRun({ status: "TIMED-OUT" }, 0)).toBe("timed_out");
    expect(classifyApifyRun({ status: "TIMING-OUT" }, 0)).toBe("timed_out");
  });
});

describe("apifyClientErrorKind — a thrown client error", () => {
  it("names the usage cap, in both shapes Apify refuses with", () => {
    expect(apifyClientErrorKind(HARD_LIMIT())).toBe("quota");
    expect(apifyClientErrorKind(NOT_ENOUGH_USAGE())).toBe("quota");
    expect(apifyClientErrorKind(apiError(402, "whatever", "Payment required"))).toBe("quota");
  });

  it("calls everything else the provider being unavailable — never the creator's mistake", () => {
    expect(apifyClientErrorKind(apiError(500, "internal-server-error", "boom"))).toBe("provider_unavailable");
    expect(apifyClientErrorKind(apiError(401, "user-or-token-not-found", "bad token"))).toBe("provider_unavailable");
    expect(apifyClientErrorKind(new TypeError("fetch failed"))).toBe("provider_unavailable");
    expect(apifyClientErrorKind("not even an error")).toBe("provider_unavailable");
  });
});

// ─── Through the provider, one kind at a time ────────────────────────────────────

describe("a profile pull says which kind of nothing it got", () => {
  it("ok: a succeeded run with the profile returns it, exactly as before", async () => {
    fake.items = [profileItem];
    await expect(provider().scrapeProfile("realcreator")).resolves.toMatchObject({
      handle: "realcreator",
      followerCount: 1200,
    });
  });

  it("not_found_or_private: the run SUCCEEDED and returned nothing", async () => {
    const { err, kind } = await kindOf(provider().scrapeProfile("ghost"));
    expect(kind).toBe("not_found_or_private");
    // The sentence channels/ingest.ts and older callers key on is still there.
    expect(err.message).toMatch(/No profile data returned for handle: ghost/);
  });

  it("provider_unavailable: the run FAILED — this used to read 'No profile data returned'", async () => {
    fake.run = { defaultDatasetId: "ds-1", status: "FAILED" };
    const { err, kind } = await kindOf(provider().scrapeProfile("realcreator"));
    expect(kind).toBe("provider_unavailable");
    expect(err.message).not.toMatch(/No profile data returned/);
  });

  it("provider_unavailable: the run was ABORTED", async () => {
    fake.run = { defaultDatasetId: "ds-1", status: "ABORTED" };
    expect((await kindOf(provider().scrapeProfile("realcreator"))).kind).toBe("provider_unavailable");
  });

  it("provider_unavailable: the API answered 5xx, or the network dropped", async () => {
    fake.clientError = apiError(502, "bad-gateway", "Bad Gateway");
    expect((await kindOf(provider().scrapeProfile("realcreator"))).kind).toBe("provider_unavailable");
    fake.clientError = new TypeError("fetch failed");
    expect((await kindOf(provider().scrapeProfile("realcreator"))).kind).toBe("provider_unavailable");
  });

  it("provider_unavailable: a run with no dataset at all", async () => {
    fake.run = { status: "SUCCEEDED" };
    expect((await kindOf(provider().scrapeProfile("realcreator"))).kind).toBe("provider_unavailable");
  });

  it("timed_out: the run was still RUNNING when the wait ended", async () => {
    fake.run = { defaultDatasetId: "ds-1", status: "RUNNING" };
    const { err, kind } = await kindOf(provider().scrapeProfile("realcreator"));
    expect(kind).toBe("timed_out");
    expect(err.message).not.toMatch(/No profile data returned/);
  });

  it("timed_out: the platform timed the run out", async () => {
    fake.run = { defaultDatasetId: "ds-1", status: "TIMED-OUT" };
    expect((await kindOf(provider().scrapeProfile("realcreator"))).kind).toBe("timed_out");
  });

  it("quota: the monthly hard limit (403) and the pre-run reservation (402)", async () => {
    fake.clientError = HARD_LIMIT();
    expect((await kindOf(provider().scrapeProfile("realcreator"))).kind).toBe("quota");
    fake.clientError = NOT_ENOUGH_USAGE();
    expect((await kindOf(provider().scrapeProfile("realcreator"))).kind).toBe("quota");
  });

  it("a run that reports no status keeps the old meaning (nothing accuses the provider)", async () => {
    fake.run = { defaultDatasetId: "ds-1" };
    const { err, kind } = await kindOf(provider().scrapeProfile("ghost"));
    expect(kind).toBe("not_found_or_private");
    expect(err.message).toMatch(/No profile data returned for handle: ghost/);
  });

  it("the Instagram and YouTube profile pulls classify the same way", async () => {
    fake.clientError = HARD_LIMIT();
    expect((await kindOf(provider().scrapeInstagramProfile("x"))).kind).toBe("quota");
    expect((await kindOf(provider().scrapeYouTubeChannel("x"))).kind).toBe("quota");
    fake.clientError = null;
    fake.run = { defaultDatasetId: "ds-1", status: "FAILED" };
    expect((await kindOf(provider().scrapeInstagramProfile("x"))).kind).toBe("provider_unavailable");
    expect((await kindOf(provider().scrapeYouTubeChannel("x"))).kind).toBe("provider_unavailable");
    fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
    expect((await kindOf(provider().scrapeInstagramProfile("x"))).kind).toBe("not_found_or_private");
    expect((await kindOf(provider().scrapeYouTubeChannel("x"))).kind).toBe("not_found_or_private");
  });
});

describe("the kind survives a caller that keeps only the message", () => {
  // calibration.ts and account-read.ts both return `{ error: 'scrape_failed', message: err.message }`.
  it.each([
    ["quota", (): void => void (fake.clientError = HARD_LIMIT())],
    ["provider_unavailable", (): void => void (fake.run = { defaultDatasetId: "ds-1", status: "FAILED" })],
    ["timed_out", (): void => void (fake.run = { defaultDatasetId: "ds-1", status: "RUNNING" })],
    ["not_found_or_private", (): void => void (fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" })],
  ] as const)("%s", async (expected, arrange) => {
    arrange();
    const { err } = await kindOf(provider().scrapeProfile("realcreator"));
    expect(apifyFailureKind(err.message)).toBe(expected);
  });

  it("an error this provider never classified has no kind — a caller must not guess one", () => {
    expect(apifyFailureKind(new Error("signature synthesis validation failed"))).toBeNull();
    expect(apifyFailureKind("scrape failed")).toBeNull();
    expect(apifyFailureKind(undefined)).toBeNull();
  });

  it("never carries the token", async () => {
    fake.clientError = HARD_LIMIT();
    const { err } = await kindOf(provider().scrapeProfile("realcreator"));
    expect(`${err.message} ${String(err)} ${err.stack ?? ""}`).not.toContain(TOKEN);
  });
});

describe("the profile bundle (calibration, following a creator)", () => {
  it("classifies the blocking pull", async () => {
    fake.clientError = NOT_ENOUGH_USAGE();
    expect((await kindOf(provider().scrapeProfileBundle("realcreator"))).kind).toBe("quota");
    fake.clientError = null;
    fake.run = { defaultDatasetId: "ds-1", status: "FAILED" };
    expect((await kindOf(provider().scrapeProfileBundle("realcreator"))).kind).toBe("provider_unavailable");
    fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
    expect((await kindOf(provider().scrapeProfileBundle("ghost"))).kind).toBe("not_found_or_private");
  });

  it("classifies the progressive pull calibration uses: refused at the start", async () => {
    fake.clientError = HARD_LIMIT();
    const { kind } = await kindOf(provider().scrapeProfileBundle("realcreator", 12, () => {}));
    expect(kind).toBe("quota");
  });

  it("classifies the progressive pull calibration uses: the run ends FAILED", async () => {
    vi.useFakeTimers();
    fake.run = { defaultDatasetId: "ds-1", status: "FAILED" };
    const pending = kindOf(provider().scrapeProfileBundle("realcreator", 12, () => {}));
    await vi.advanceTimersByTimeAsync(3_100);
    expect((await pending).kind).toBe("provider_unavailable");
  });
});

// ─── A TikTok handle that does not exist (measured 2026-12-08) ──────────────────
//
// The profile actor does not return an empty dataset for a missing account: the run SUCCEEDS and
// writes ONE error item. Measured on run jWa65cznh3Hb6bRYz (clockworks/tiktok-profile-scraper,
// $0.0030). The bundle parsed that item as a profile, threw a ZodError with no kind, and the
// calibrate route told the creator "That's on our side, not your handle … Try again".

const MISSING_HANDLE = "attila.nohandle.0812";
const NOT_FOUND_ITEM = {
  error: "This profile/hashtag does not exist.",
  errorCode: "NOT_FOUND",
  url: "https://www.tiktok.com/@attila.nohandle.0812",
  input: "attila.nohandle.0812",
};

/** Shaped like a profile-scraper item: one video, the profile denormalized on it under `authorMeta`. */
const bundleItem = (i: number) => ({ ...videoItem(i), authorMeta: profileItem.authorMeta });

describe("a TikTok handle that does not exist: the actor's error item, measured 2026-12-08", () => {
  it("the blocking bundle reads it as not_found_or_private, from the error and from its message alone", async () => {
    fake.items = [NOT_FOUND_ITEM];
    const { err, kind } = await kindOf(provider().scrapeProfileBundle(MISSING_HANDLE));

    expect(kind).toBe("not_found_or_private");
    // calibration.ts keeps only `err.message`; the calibrate route reads the kind back from it.
    expect(apifyFailureKind(err.message)).toBe("not_found_or_private");
    expect(err.message).toMatch(/No profile data returned for handle: attila\.nohandle\.0812/);
  });

  it("the progressive bundle calibration uses: the listener gets nothing, the run reads as not found", async () => {
    vi.useFakeTimers();
    fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
    fake.items = [NOT_FOUND_ITEM];
    const onPartial = vi.fn();
    // A pass-through spy, not a stub: the real schema still runs. `runWithPartials` swallows every
    // poll error on purpose, so a ZodError thrown inside the poll would leave no other trace.
    const profileParse = vi.spyOn(apifyProfileSchema, "parse");

    try {
      const pending = kindOf(provider().scrapeProfileBundle(MISSING_HANDLE, 12, onPartial));
      await vi.advanceTimersByTimeAsync(3_100);
      const { err, kind } = await pending;

      expect(kind).toBe("not_found_or_private");
      expect(apifyFailureKind(err.message)).toBe("not_found_or_private");
      // The poll saw the error item; nothing built from it may reach the screen…
      expect(onPartial).not.toHaveBeenCalled();
      // …and it was never parsed as a profile, in the poll or after it.
      expect(profileParse).not.toHaveBeenCalled();
    } finally {
      profileParse.mockRestore();
    }
  });

  it("a real dataset still yields its profile and posts, unchanged (blocking and progressive)", async () => {
    fake.items = [bundleItem(1), bundleItem(2), bundleItem(3)];

    const blocking = await provider().scrapeProfileBundle("realcreator");
    expect(blocking.profile).toMatchObject({ handle: "realcreator", followerCount: 1200, videoCount: 12 });
    expect(blocking.videos.map((v) => v.platformVideoId)).toEqual(["vid_1", "vid_2", "vid_3"]);
    expect(blocking.subCoverage).toBe("0/3");

    vi.useFakeTimers();
    const onPartial = vi.fn();
    const pending = provider().scrapeProfileBundle("realcreator", 12, onPartial);
    await vi.advanceTimersByTimeAsync(3_100);
    const progressive = await pending;

    expect(progressive).toEqual(blocking);
    expect(onPartial).toHaveBeenCalledTimes(1);
    const [partial] = onPartial.mock.calls[0]!;
    expect(partial.profile).toEqual(blocking.profile);
    expect(partial.videos).toEqual(blocking.videos);
  });

  it("the profile-only pull (connect, account read, competitors) reads it the same way", async () => {
    fake.items = [NOT_FOUND_ITEM];
    const { err, kind } = await kindOf(provider().scrapeProfile(MISSING_HANDLE));

    expect(kind).toBe("not_found_or_private");
    expect(apifyFailureKind(err.message)).toBe("not_found_or_private");
    expect(err.message).toMatch(/No profile data returned for handle: attila\.nohandle\.0812/);
  });

  it("an error item from a run that did not succeed is still the run's failure, not the handle's", async () => {
    fake.run = { defaultDatasetId: "ds-1", status: "FAILED" };
    fake.items = [NOT_FOUND_ITEM];
    expect((await kindOf(provider().scrapeProfileBundle(MISSING_HANDLE))).kind).toBe("provider_unavailable");
    expect((await kindOf(provider().scrapeProfile(MISSING_HANDLE))).kind).toBe("provider_unavailable");
  });
});

describe("a video pull stops passing a failed run off as an empty result", () => {
  it("a succeeded run with no videos is still an empty list (success shape unchanged)", async () => {
    await expect(provider().scrapeVideos("ghost", 30, "profile")).resolves.toEqual([]);
  });

  it("a status-less run with no videos is still an empty list", async () => {
    fake.run = { defaultDatasetId: "ds-1" };
    await expect(provider().scrapeVideos("ghost", 30, "profile")).resolves.toEqual([]);
  });

  it("a FAILED run with nothing in it throws provider_unavailable instead of returning []", async () => {
    fake.run = { defaultDatasetId: "ds-1", status: "FAILED" };
    expect((await kindOf(provider().scrapeVideos("realcreator", 30, "profile"))).kind).toBe("provider_unavailable");
  });

  it("a run still RUNNING after the wait, with nothing in it, throws timed_out", async () => {
    fake.run = { defaultDatasetId: "ds-1", status: "RUNNING" };
    expect((await kindOf(provider().scrapeVideos("startup founder", 30, "search"))).kind).toBe("timed_out");
  });

  it("a run cut short that DID write videos returns them", async () => {
    fake.run = { defaultDatasetId: "ds-1", status: "TIMED-OUT" };
    fake.items = [videoItem(1), videoItem(2)];
    await expect(provider().scrapeVideos("realcreator", 30, "profile")).resolves.toHaveLength(2);
  });

  it("the usage cap is a quota failure", async () => {
    fake.clientError = HARD_LIMIT();
    expect((await kindOf(provider().scrapeVideos("realcreator", 30, "profile"))).kind).toBe("quota");
  });
});

describe("single-post pulls keep their IngestError kinds and gain the cause", () => {
  const POST = "https://www.tiktok.com/@realcreator/video/1";

  it("the usage cap is `upstream_limit` (spec 2026-12-07 §4), and still reads back as the quota", async () => {
    for (const refusal of [NOT_ENOUGH_USAGE, HARD_LIMIT]) {
      fake.clientError = refusal();
      for (const run of [provider().resolveVideoUrl(POST), provider().scrapeSinglePostMetrics(POST)]) {
        const { err, kind } = await kindOf(run);
        expect(err).toBeInstanceOf(IngestError);
        expect((err as IngestError).kind).toBe("upstream_limit");
        expect(kind).toBe("quota");
      }
    }
  });

  it("any other refused run is still `scrape_failed`, and ours", async () => {
    fake.clientError = apiError(502, "bad-gateway", "Bad Gateway");
    for (const run of [provider().resolveVideoUrl(POST), provider().scrapeSinglePostMetrics(POST)]) {
      const { err, kind } = await kindOf(run);
      expect((err as IngestError).kind).toBe("scrape_failed");
      expect(kind).toBe("provider_unavailable");
    }
  });

  it("an empty dataset from a FAILED run is still `empty_dataset`, and is the provider's failure", async () => {
    fake.run = { defaultDatasetId: "ds-1", status: "FAILED" };
    for (const run of [provider().resolveVideoUrl(POST), provider().scrapeSinglePostMetrics(POST)]) {
      const { err, kind } = await kindOf(run);
      expect((err as IngestError).kind).toBe("empty_dataset");
      expect(kind).toBe("provider_unavailable");
    }
  });

  it("an empty dataset from a run that SUCCEEDED is about the link", async () => {
    const { err, kind } = await kindOf(provider().scrapeSinglePostMetrics(POST));
    expect((err as IngestError).kind).toBe("empty_dataset");
    expect(kind).toBe("not_found_or_private");
  });

  it("a deleted or private post is about the link", async () => {
    fake.items = [{ error: "Post not found or private.", errorCode: "NOT_FOUND" }];
    const { err, kind } = await kindOf(provider().resolveVideoUrl(POST));
    expect((err as IngestError).kind).toBe("not_found");
    expect(kind).toBe("not_found_or_private");
  });

  it("a link that is not a TikTok post is about the link", async () => {
    const { err, kind } = await kindOf(provider().scrapeSinglePostMetrics("https://evil.example.com/x"));
    expect((err as IngestError).kind).toBe("ssrf_rejected");
    expect(kind).toBe("not_found_or_private");
  });
});

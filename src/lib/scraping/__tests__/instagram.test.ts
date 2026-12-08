/** @vitest-environment node */

/**
 * The Instagram scraper on the REAL items of the 2026-12-07 probe (fixtures/instagram-reels.json,
 * a copy of docs/superpowers/specs/2026-12-07-instagram-parity-probe.json). The Apify client is the
 * network boundary and is the only thing stood in for: `fakeApify` answers per actor and records
 * every call.
 */
import type { ApifyClient } from "apify-client";
import { afterEach, describe, expect, it, vi } from "vitest";

import probe from "./fixtures/instagram-reels.json";
import { apifyFailureKind, classifyApifyError } from "../apify-errors";
import {
  DEADLINE_MS,
  IG_PROFILE_ACTOR,
  IG_REEL_ACTOR,
  remapInstagramReel,
  resolveInstagramVideo,
  scrapeInstagramBundle,
  scrapeInstagramPostMetrics,
  scrapeInstagramReels,
} from "../instagram";
import { IngestError } from "../types";

const REELS: unknown[] = probe.run1_profile.items;
const ONE_REEL: unknown[] = probe.run2_single_reel.items;

type ActorAnswer = { items?: unknown[]; run?: Record<string, unknown>; error?: unknown; hang?: boolean };

/**
 * A stand-in Apify client: each actor answers as told; the run and dataset ids name the actor. A call
 * records the start's input and the wait it was given (`waitSecs`), as `.call()` once took them.
 */
function fakeApify(answers: Record<string, ActorAnswer>) {
  const calls: Array<{ actorId: string; input: Record<string, unknown>; options: unknown }> = [];
  const actorOf = (runId: string) => runId.replace(/^run:/, "");
  const client = {
    actor: (actorId: string) => ({
      start: (input: Record<string, unknown>) => {
        const a = answers[actorId] ?? {};
        if (a.error) return Promise.reject(a.error);
        calls.push({ actorId, input, options: undefined });
        return Promise.resolve({ id: `run:${actorId}`, status: "READY" });
      },
    }),
    run: (runId: string) => ({
      waitForFinish: (options: { waitSecs?: number }) => {
        const actorId = actorOf(runId);
        const call = calls.find((c) => c.actorId === actorId && c.options === undefined);
        if (call) call.options = options;
        const a = answers[actorId] ?? {};
        if (a.hang) return new Promise(() => {});
        return Promise.resolve(a.run ?? { defaultDatasetId: `ds:${actorId}`, status: "SUCCEEDED" });
      },
      abort: async () => ({ id: runId, status: "ABORTED" }),
      get: async () => ({ id: runId, usageTotalUsd: 0 }), // the cost read
    }),
    dataset: (id: string) => ({
      listItems: async () => ({ items: answers[id.replace(/^ds:/, "")]?.items ?? [] }),
    }),
  };
  return { client: client as unknown as ApifyClient, calls };
}

const apiError = (statusCode: number, type: string, message: string) =>
  Object.assign(new Error(message), { name: "ApifyApiError", statusCode, type });

const withChanges = (item: unknown, changes: Record<string, unknown>) => ({ ...(item as object), ...changes });
const without = (item: unknown, key: string) => {
  const copy = { ...(item as Record<string, unknown>) };
  delete copy[key];
  return copy;
};

afterEach(() => {
  vi.useRealTimers();
});

describe("remapInstagramReel — the probe's real items", () => {
  it("maps every field of a real reel; shares and saves are null, not 0", () => {
    expect(remapInstagramReel(ONE_REEL[0])).toEqual({
      platformVideoId: "DgkqUK1xkF0",
      videoUrl: "https://www.instagram.com/reel/DgkqUK1xkF0/",
      caption: "#behindthescenes of old Hollywood",
      views: 10628594,
      likes: 57238,
      comments: 64,
      shares: null,
      saves: null,
      hashtags: ["behindthescenes"],
      durationSeconds: 13.179847,
      postedAt: new Date("2026-12-05T16:02:17.000Z"),
      isPinned: false,
      coverUrl: "https://scontent-fra3-1.cdninstagram.com/v/t51/DgkqUK1xkF0.jpg",
      mediaUrl: "https://scontent-fra3-1.cdninstagram.com/v/t16/DgkqUK1xkF0.mp4?oe=6B18B1F4",
      author: { handle: "zachking", fans: 0, heart: 0, videoCount: 0 },
    });
  });

  it("keeps all 11 probe reels, pinned ones flagged", () => {
    const reels = REELS.map(remapInstagramReel);
    expect(reels.every((r) => r !== null && r.shares === null && r.saves === null)).toBe(true);
    expect(reels.filter((r) => r?.isPinned).map((r) => r?.platformVideoId)).toEqual(["DXYSzTsEhzM", "DgaOujUholS"]);
  });

  it("rejects a photo or a carousel", () => {
    expect(remapInstagramReel(withChanges(REELS[0], { type: "Image" }))).toBeNull();
    expect(remapInstagramReel(withChanges(REELS[0], { type: "Sidecar" }))).toBeNull();
  });

  it("rejects a reel with no post time rather than stamping the scrape time", () => {
    expect(remapInstagramReel(without(REELS[0], "timestamp"))).toBeNull();
    expect(remapInstagramReel(withChanges(REELS[0], { timestamp: "not a date" }))).toBeNull();
  });

  it("rejects a reel with no shortcode or no play count", () => {
    expect(remapInstagramReel(without(REELS[0], "shortCode"))).toBeNull();
    expect(remapInstagramReel(without(REELS[0], "videoPlayCount"))).toBeNull();
    expect(remapInstagramReel(withChanges(REELS[0], { videoPlayCount: "1709124" }))).toBeNull();
    expect(remapInstagramReel(withChanges(REELS[0], { videoPlayCount: -1 }))).toBeNull();
  });

  it("a hidden like count is 0, never negative", () => {
    expect(remapInstagramReel(withChanges(REELS[0], { likesCount: -1 }))?.likes).toBe(0);
  });

  it("rejects what is not an item at all", () => {
    expect(remapInstagramReel(null)).toBeNull();
    expect(remapInstagramReel("reel")).toBeNull();
  });
});

describe("scrapeInstagramReels", () => {
  it("asks the reel actor for the handle's latest reels, pinned ones skipped, under the 150 s wait", async () => {
    const { client, calls } = fakeApify({ [IG_REEL_ACTOR]: { items: REELS } });
    await scrapeInstagramReels("@ZachKing", 12, { client });
    expect(calls).toEqual([
      {
        actorId: IG_REEL_ACTOR,
        input: { username: ["zachking"], resultsLimit: 12, skipPinnedPosts: true },
        options: { waitSecs: 150 },
      },
    ]);
  });

  it("returns the reels newest first (the actor's own order is mixed)", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: REELS } });
    const reels = await scrapeInstagramReels("zachking", 12, { client });
    expect(reels.map((r) => r.platformVideoId)).toEqual([
      "DgkqUK1xkF0",
      "Dgibu5_vifM",
      "Dgh9rnOB1TS",
      "Dgh9RgKBJN2",
      "Dgcxpt0BzzT",
      "DgbyzARBWHX",
      "DgaOujUholS",
      "DgRkKApBhG_",
      "DgAng-EhZZ6",
      "DgAeVJVB1rC",
      "DXYSzTsEhzM",
    ]);
  });

  it("a finished run with no reels is an empty list (a public account with nothing posted)", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: [] } });
    await expect(scrapeInstagramReels("quiet", 12, { client })).resolves.toEqual([]);
  });

  it("a FAILED run with nothing in it is the provider's failure, not an empty account", async () => {
    const { client } = fakeApify({
      [IG_REEL_ACTOR]: { run: { defaultDatasetId: `ds:${IG_REEL_ACTOR}`, status: "FAILED" } },
    });
    const err = await scrapeInstagramReels("zachking", 12, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("provider_unavailable");
  });

  it("the usage cap is the quota, and upstream_limit to a single-video pull", async () => {
    const { client } = fakeApify({
      [IG_REEL_ACTOR]: { error: apiError(403, "platform-feature-disabled", "Monthly usage hard limit exceeded") },
    });
    const err = await scrapeInstagramReels("zachking", 12, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("quota");
    expect(classifyApifyError(err)).toBe("upstream_limit");
  });

  it("a call that never comes back is cut off at the deadline as timed_out", async () => {
    vi.useFakeTimers();
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { hang: true } });
    const pending = scrapeInstagramReels("zachking", 12, { client }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(DEADLINE_MS + 1);
    const err = await pending;
    expect(apifyFailureKind(err)).toBe("timed_out");
    expect(classifyApifyError(err)).toBe("scrape_failed");
  });
});

// The real @nasa item of the 2026-07-07 profile-actor probe (multiplatform-remap.test.ts). The bundle
// does not cross-check the reels' owner against the profile, so one real item per actor is enough.
const PROFILE = {
  id: "528817151",
  username: "nasa",
  fullName: "NASA",
  biography: "Making the seemingly impossible, possible. ✨",
  verified: true,
  private: false,
  followersCount: 104_352_987,
  followsCount: 91,
  postsCount: 4200,
  profilePicUrl: "https://scontent.cdninstagram.com/pic.jpg",
  profilePicUrlHD: "https://scontent.cdninstagram.com/pic_hd.jpg",
};
const REEL_LINK = "https://www.instagram.com/zachking/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==";
const CANONICAL = "https://www.instagram.com/reel/DgkqUK1xkF0/";

const kindOf = async (p: Promise<unknown>) => {
  const err = await p.then(
    () => {
      throw new Error("expected a failure");
    },
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(IngestError);
  return (err as IngestError).kind;
};

describe("scrapeInstagramBundle", () => {
  it("runs the profile actor and the reel actor, and returns 9 unpinned reels newest first", async () => {
    const { client, calls } = fakeApify({
      [IG_PROFILE_ACTOR]: { items: [PROFILE] },
      [IG_REEL_ACTOR]: { items: REELS },
    });
    const bundle = await scrapeInstagramBundle("@NASA", 12, undefined, { client });

    expect(calls.map((c) => [c.actorId, c.input])).toEqual([
      [IG_PROFILE_ACTOR, { usernames: ["nasa"] }],
      [IG_REEL_ACTOR, { username: ["nasa"], resultsLimit: 12, skipPinnedPosts: true }],
    ]);
    expect(bundle.profile).toMatchObject({ handle: "nasa", followerCount: 104_352_987, heartCount: 0 });
    expect(bundle.videos.map((v) => v.platformVideoId)).toEqual([
      "DgkqUK1xkF0",
      "Dgibu5_vifM",
      "Dgh9rnOB1TS",
      "Dgh9RgKBJN2",
      "Dgcxpt0BzzT",
      "DgbyzARBWHX",
      "DgRkKApBhG_",
      "DgAng-EhZZ6",
      "DgAeVJVB1rC",
    ]);
    expect(bundle.videos.every((v) => v.shares === null && v.saves === null && !v.isPinned)).toBe(true);
    expect(bundle.subCoverage).toBe("none");
  });

  it("keeps the TikTok bundle's 10–20 limit cap", async () => {
    const { client, calls } = fakeApify({ [IG_PROFILE_ACTOR]: { items: [PROFILE] } });
    await scrapeInstagramBundle("nasa", 50, undefined, { client });
    await scrapeInstagramBundle("nasa", 3, undefined, { client });
    expect(calls.filter((c) => c.actorId === IG_REEL_ACTOR).map((c) => c.input.resultsLimit)).toEqual([20, 10]);
  });

  it("onPartial: the profile first, then the reels; a throwing listener never fails the build", async () => {
    const { client } = fakeApify({ [IG_PROFILE_ACTOR]: { items: [PROFILE] }, [IG_REEL_ACTOR]: { items: REELS } });
    const seen: Array<[string | undefined, number]> = [];
    const bundle = await scrapeInstagramBundle(
      "nasa",
      12,
      ({ profile, videos }) => {
        seen.push([profile?.handle, videos.length]);
        throw new Error("listener bug");
      },
      { client },
    );
    expect(seen).toEqual([
      ["nasa", 0],
      ["nasa", 9],
    ]);
    expect(bundle.videos).toHaveLength(9);
  });

  it("a public account with no reels comes back empty (the caller's thin rule decides)", async () => {
    const { client } = fakeApify({ [IG_PROFILE_ACTOR]: { items: [PROFILE] }, [IG_REEL_ACTOR]: { items: [] } });
    await expect(scrapeInstagramBundle("nasa", 12, undefined, { client })).resolves.toMatchObject({ videos: [] });
  });

  // The calibrate route reads `[apify:not_found_or_private]` off the message (apifyFailureKind), the
  // same marker the TikTok bundle's empty account carries; channels/ingest.ts keys on the sentence.
  it.each([
    ["no profile item", []],
    ["an error item", [{ error: "not_found", username: "ghost" }]],
  ])("a missing account (%s) is not_found_or_private, with the TikTok bundle's marker", async (_name, items) => {
    const { client } = fakeApify({ [IG_PROFILE_ACTOR]: { items }, [IG_REEL_ACTOR]: { items: [] } });
    const err = await scrapeInstagramBundle("ghost", 12, undefined, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("not_found_or_private");
    expect((err as Error).message).toContain("[apify:not_found_or_private]");
    expect((err as Error).message).toMatch(/No profile data returned for handle: ghost/);
  });

  it("a private account with no readable reels is not_found_or_private, same marker", async () => {
    const { client } = fakeApify({
      [IG_PROFILE_ACTOR]: { items: [{ ...PROFILE, private: true }] },
      [IG_REEL_ACTOR]: { items: [] },
    });
    const err = await scrapeInstagramBundle("nasa", 12, undefined, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("not_found_or_private");
    expect((err as Error).message).toContain("[apify:not_found_or_private]");
  });

  it("a profile run that FAILED is ours, never 'check the account'", async () => {
    const { client } = fakeApify({
      [IG_PROFILE_ACTOR]: { run: { defaultDatasetId: `ds:${IG_PROFILE_ACTOR}`, status: "FAILED" } },
      [IG_REEL_ACTOR]: { items: REELS },
    });
    const err = await scrapeInstagramBundle("nasa", 12, undefined, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("provider_unavailable");
  });

  it("the usage cap on either actor is the quota", async () => {
    const { client } = fakeApify({
      [IG_PROFILE_ACTOR]: { items: [PROFILE] },
      [IG_REEL_ACTOR]: {
        error: apiError(402, "not-enough-usage-to-run-paid-actor", "Your remaining usage of $0.307117 this billing cycle isn't enough for this run."),
      },
    });
    const err = await scrapeInstagramBundle("nasa", 12, undefined, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("quota");
  });
});

describe("resolveInstagramVideo", () => {
  it("asks the reel actor for the canonical link and returns its CDN file and receipt", async () => {
    const { client, calls } = fakeApify({ [IG_REEL_ACTOR]: { items: ONE_REEL } });
    const resolved = await resolveInstagramVideo(REEL_LINK, { client });

    expect(calls).toEqual([
      { actorId: IG_REEL_ACTOR, input: { username: [CANONICAL], resultsLimit: 1 }, options: { waitSecs: 150 } },
    ]);
    expect(resolved).toEqual({
      mp4Url: "https://scontent-fra3-1.cdninstagram.com/v/t16/DgkqUK1xkF0.mp4?oe=6B18B1F4",
      durationSeconds: 13.179847,
      coverUrl: "https://scontent-fra3-1.cdninstagram.com/v/t51/DgkqUK1xkF0.jpg",
      handle: "zachking",
      views: 10628594,
      videoUrl: CANONICAL,
      platform: "instagram",
    });
  });

  it("a deleted or private reel (a finished run with nothing) is not_found", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: [] } });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client }))).toBe("not_found");
  });

  it("an error item is not_found", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: [{ error: "not_found", url: CANONICAL }] } });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client }))).toBe("not_found");
  });

  it("a photo or carousel post is no_media_url", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: [withChanges(ONE_REEL[0], { type: "Image" })] } });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client }))).toBe("no_media_url");
  });

  it("a file on a host off the allow-list is ssrf_rejected", async () => {
    const { client } = fakeApify({
      [IG_REEL_ACTOR]: { items: [withChanges(ONE_REEL[0], { videoUrl: "https://evil.example.com/x.mp4" })] },
    });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client }))).toBe("ssrf_rejected");
  });

  it("a link that is not an Instagram reel never reaches the actor", async () => {
    const { client, calls } = fakeApify({});
    expect(await kindOf(resolveInstagramVideo("https://www.instagram.com/zachking/", { client }))).toBe("ssrf_rejected");
    expect(await kindOf(resolveInstagramVideo("https://www.tiktok.com/@x/video/123456789", { client }))).toBe("ssrf_rejected");
    expect(calls).toEqual([]);
  });

  it("the usage cap is upstream_limit; any other refusal is scrape_failed", async () => {
    const capped = fakeApify({
      [IG_REEL_ACTOR]: { error: apiError(403, "platform-feature-disabled", "Monthly usage hard limit exceeded") },
    });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client: capped.client }))).toBe("upstream_limit");
    const down = fakeApify({ [IG_REEL_ACTOR]: { error: apiError(502, "bad-gateway", "Bad Gateway") } });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client: down.client }))).toBe("scrape_failed");
  });

  it("a FAILED run with nothing in it is scrape_failed, not the reel's fault", async () => {
    const { client } = fakeApify({
      [IG_REEL_ACTOR]: { run: { defaultDatasetId: `ds:${IG_REEL_ACTOR}`, status: "FAILED" } },
    });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client }))).toBe("scrape_failed");
  });

  it("a call that never comes back is scrape_failed at the deadline", async () => {
    vi.useFakeTimers();
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { hang: true } });
    const pending = kindOf(resolveInstagramVideo(REEL_LINK, { client }));
    await vi.advanceTimersByTimeAsync(DEADLINE_MS + 1);
    expect(await pending).toBe("scrape_failed");
  });
});

describe("scrapeInstagramPostMetrics", () => {
  it("returns the reel's public numbers with shares and saves null", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: ONE_REEL } });
    await expect(scrapeInstagramPostMetrics(REEL_LINK, { client })).resolves.toMatchObject({
      platformVideoId: "DgkqUK1xkF0",
      views: 10628594,
      likes: 57238,
      comments: 64,
      shares: null,
      saves: null,
    });
  });

  it("a deleted or private reel is null (never zero-filled)", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: [] } });
    await expect(scrapeInstagramPostMetrics(REEL_LINK, { client })).resolves.toBeNull();
  });

  it("a FAILED run is empty_dataset with the run's cause", async () => {
    const { client } = fakeApify({
      [IG_REEL_ACTOR]: { run: { defaultDatasetId: `ds:${IG_REEL_ACTOR}`, status: "FAILED" } },
    });
    const err = await scrapeInstagramPostMetrics(REEL_LINK, { client }).catch((e: unknown) => e);
    expect((err as IngestError).kind).toBe("empty_dataset");
    expect(apifyFailureKind(err)).toBe("provider_unavailable");
  });
});

describe("remapInstagramReel keeps the reel's audio track for transcription (Task 31)", () => {
  it("copies audioUrl when the item has one, and omits it when it does not", () => {
    const base = {
      type: "Video", shortCode: "DgkqUK1xkF0", timestamp: "2026-12-05T16:02:17.000Z", videoPlayCount: 10628594,
    };
    const withAudio = remapInstagramReel({ ...base, audioUrl: "https://scontent-fra3-1.cdninstagram.com/a.m4a" });
    expect(withAudio?.audioUrl).toBe("https://scontent-fra3-1.cdninstagram.com/a.m4a");
    expect(remapInstagramReel(base)).not.toHaveProperty("audioUrl");
    // Only an https URL is kept: it is handed to a third party (DashScope) to fetch.
    expect(remapInstagramReel({ ...base, audioUrl: "http://scontent-fra3-1.cdninstagram.com/a.m4a" })).not.toHaveProperty("audioUrl");
  });
});

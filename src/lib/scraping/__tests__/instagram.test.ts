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
import { DEADLINE_MS, IG_REEL_ACTOR, remapInstagramReel, scrapeInstagramReels } from "../instagram";

const REELS: unknown[] = probe.run1_profile.items;
const ONE_REEL: unknown[] = probe.run2_single_reel.items;

type ActorAnswer = { items?: unknown[]; run?: Record<string, unknown>; error?: unknown; hang?: boolean };

/** A stand-in Apify client: each actor answers as told; the dataset id names the actor. */
function fakeApify(answers: Record<string, ActorAnswer>) {
  const calls: Array<{ actorId: string; input: Record<string, unknown>; options: unknown }> = [];
  const client = {
    actor: (actorId: string) => ({
      call: (input: Record<string, unknown>, options: unknown) => {
        calls.push({ actorId, input, options });
        const a = answers[actorId] ?? {};
        if (a.hang) return new Promise(() => {});
        if (a.error) return Promise.reject(a.error);
        return Promise.resolve(a.run ?? { defaultDatasetId: `ds:${actorId}`, status: "SUCCEEDED" });
      },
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

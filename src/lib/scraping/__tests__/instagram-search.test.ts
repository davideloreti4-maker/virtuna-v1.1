/** @vitest-environment node */

/**
 * The Instagram search behind find_videos: a subject searched as one hashtag (apify/instagram-hashtag-scraper, reels).
 * The Apify client is the network boundary and the only thing stood in for: each actor answers as told, and every
 * start is recorded with its input. The item fields follow the 2026-12-10 probe's key list; every handle, code and
 * link here is invented.
 */
import type { ApifyClient } from "apify-client";
import { describe, expect, it } from "vitest";

import { apifyFailureKind } from "../apify-errors";
import { hashtagOf, IG_HASHTAG_ACTOR, IG_PROFILE_ACTOR, readInstagramProfile, searchInstagramReels } from "../instagram";

type ActorAnswer = { items?: unknown[]; run?: Record<string, unknown> };

function fakeApify(answers: Record<string, ActorAnswer>) {
  const starts: Array<{ actorId: string; input: Record<string, unknown> }> = [];
  const client = {
    actor: (actorId: string) => ({
      start: async (input: Record<string, unknown>) => {
        starts.push({ actorId, input });
        return { id: `run:${actorId}:${starts.length}`, status: "READY" };
      },
    }),
    run: (runId: string) => ({
      waitForFinish: async () => {
        const actorId = runId.split(":")[1]!;
        return answers[actorId]?.run ?? { id: runId, defaultDatasetId: `ds:${actorId}`, status: "SUCCEEDED" };
      },
      abort: async () => ({ id: runId, status: "ABORTED" }),
      get: async () => ({ id: runId, usageTotalUsd: 0 }),
    }),
    dataset: (id: string) => ({
      listItems: async () => ({ items: answers[id.replace(/^ds:/, "")]?.items ?? [] }),
    }),
  };
  return { client: client as unknown as ApifyClient, starts };
}

const recent = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();

/** One hashtag-scraper item, shaped as the probe's (type, productType, shortCode, videoPlayCount, ownerUsername…). */
function reel(code: string, owner: string, plays: number | undefined, over: Record<string, unknown> = {}) {
  return {
    id: `id-${code}`,
    type: "Video",
    productType: "clips",
    shortCode: code,
    url: `https://www.instagram.com/p/${code}/`,
    caption: `invented caption ${code}`,
    hashtags: ["inventedtag"],
    ...(plays !== undefined ? { videoPlayCount: plays, igPlayCount: plays } : {}),
    likesCount: 100,
    commentsCount: 5,
    timestamp: recent(3),
    videoDuration: 20,
    isPinned: false,
    ownerUsername: owner,
    ownerId: `owner-${owner}`,
    displayUrl: `https://scontent.cdninstagram.com/v/${code}.jpg`,
    videoUrl: `https://scontent.cdninstagram.com/v/${code}.mp4`,
    ...over,
  };
}

describe("hashtagOf: the subject as the one hashtag the actor searches", () => {
  it("drops spaces, punctuation and a leading #, lower case", () => {
    expect(hashtagOf("Fountain Pen")).toBe("fountainpen");
    expect(hashtagOf("#fountainpen")).toBe("fountainpen");
    expect(hashtagOf("fountain-pen restoration!")).toBe("fountainpenrestoration");
    expect(hashtagOf("  pen_care  ")).toBe("pen_care");
  });

  it("keeps letters outside ASCII", () => {
    expect(hashtagOf("Café Latte")).toBe("cafélatte");
  });

  it("is null when fewer than 2 characters are left", () => {
    expect(hashtagOf("!!")).toBeNull();
    expect(hashtagOf("a.")).toBeNull();
    expect(hashtagOf("")).toBeNull();
  });
});

describe("searchInstagramReels", () => {
  it("asks the hashtag actor for reels under the subject's hashtag, the limit as given", async () => {
    const { client, starts } = fakeApify({ [IG_HASHTAG_ACTOR]: { items: [reel("AAA1", "maker_one", 5_000)] } });
    await searchInstagramReels("Fountain Pen", 20, { client });
    expect(starts).toEqual([
      { actorId: IG_HASHTAG_ACTOR, input: { hashtags: ["fountainpen"], resultsLimit: 20, resultsType: "reels" } },
    ]);
  });

  it("keeps only reels with a shortcode and a play count; a photo, a carousel or a reel with no play count is dropped", async () => {
    const { client } = fakeApify({
      [IG_HASHTAG_ACTOR]: {
        items: [
          reel("AAA1", "maker_one", 5_000),
          reel("AAA2", "maker_two", undefined), // the probe had 4 such reels in 18
          reel("AAA3", "maker_three", 7_000, { type: "Image", productType: undefined }),
          reel("AAA4", "maker_four", 9_000, { type: "Sidecar", productType: "carousel_container" }),
          reel("AAA5", "Maker_Five", 12_000),
        ],
      },
    });
    const reels = await searchInstagramReels("fountain pen", 20, { client });
    expect(reels.map((r) => [r.platformVideoId, r.views, r.author?.handle, r.videoUrl])).toEqual([
      ["AAA1", 5_000, "maker_one", "https://www.instagram.com/reel/AAA1/"],
      ["AAA5", 12_000, "maker_five", "https://www.instagram.com/reel/AAA5/"],
    ]);
  });

  it("a finished run with nothing in it is an empty list (a hashtag nobody used)", async () => {
    const { client } = fakeApify({ [IG_HASHTAG_ACTOR]: { items: [] } });
    expect(await searchInstagramReels("fountain pen", 20, { client })).toEqual([]);
  });

  it("a FAILED run with nothing in it is the provider's failure, never an empty search", async () => {
    const { client } = fakeApify({
      [IG_HASHTAG_ACTOR]: { run: { id: "r", defaultDatasetId: `ds:${IG_HASHTAG_ACTOR}`, status: "FAILED" } },
    });
    const err = await searchInstagramReels("fountain pen", 20, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("provider_unavailable");
  });

  it("a subject with no hashtag form starts no run", async () => {
    const { client, starts } = fakeApify({});
    expect(await searchInstagramReels("!!", 20, { client })).toEqual([]);
    expect(starts).toEqual([]);
  });
});

describe("readInstagramProfile: one account, one profile run", () => {
  it("asks the profile actor for the one account and returns its follower count", async () => {
    const { client, starts } = fakeApify({ [IG_PROFILE_ACTOR]: { items: [{ username: "maker_one", followersCount: 20_000 }] } });
    const profile = await readInstagramProfile("@Maker_One", { client });
    expect(starts).toEqual([{ actorId: IG_PROFILE_ACTOR, input: { usernames: ["maker_one"] } }]);
    expect(profile.followerCount).toBe(20_000);
  });

  it("an empty finished run or an error item is not_found_or_private", async () => {
    for (const items of [[], [{ error: "not_found", errorDescription: "invented" }]]) {
      const { client } = fakeApify({ [IG_PROFILE_ACTOR]: { items } });
      const err = await readInstagramProfile("maker_gone", { client }).catch((e: unknown) => e);
      expect(apifyFailureKind(err)).toBe("not_found_or_private");
    }
  });
});

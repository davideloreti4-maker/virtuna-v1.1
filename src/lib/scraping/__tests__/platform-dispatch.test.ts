/** @vitest-environment node */

/**
 * ApifyScrapingProvider routes by platform at the boundary: an Instagram reel link or
 * `{ platform: "instagram" }` reaches the Instagram actors; every TikTok call goes where it went
 * before, with the same input. Real provider and real instagram.ts; only the Apify client (the
 * network boundary) is stood in for, answering per actor with the real probe items.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import probe from "./fixtures/instagram-reels.json";

const fake = vi.hoisted(() => ({
  items: {} as Record<string, unknown[]>,
  calls: [] as Array<{ actorId: string; input: Record<string, unknown> }>,
}));

vi.mock("apify-client", () => {
  class ApifyClient {
    actor(actorId: string) {
      return {
        start: async (input: Record<string, unknown>) => {
          fake.calls.push({ actorId, input });
          return { id: `run:${actorId}`, status: "READY" };
        },
      };
    }
    run(runId: string) {
      const actorId = runId.replace(/^run:/, "");
      return {
        waitForFinish: async () => ({ defaultDatasetId: `ds:${actorId}`, status: "SUCCEEDED" }),
        abort: async () => ({}),
        get: async () => ({ usageTotalUsd: 0 }), // the cost read
      };
    }
    dataset(id: string) {
      return { listItems: async () => ({ items: fake.items[id.replace(/^ds:/, "")] ?? [] }) };
    }
  }
  return { ApifyClient };
});

import { ApifyScrapingProvider } from "../apify-provider";
import { IG_PROFILE_ACTOR, IG_REEL_ACTOR } from "../instagram";

const TIKTOK_ACTOR = "clockworks/tiktok-scraper";
const TIKTOK_PROFILE_ACTOR = "clockworks/tiktok-profile-scraper";
const REEL_LINK = "https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==";
const CANONICAL = "https://www.instagram.com/reel/DgkqUK1xkF0/";
const PROFILE = {
  username: "nasa",
  fullName: "NASA",
  biography: "",
  verified: true,
  private: false,
  followersCount: 104_352_987,
  followsCount: 91,
  postsCount: 4200,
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

const provider = () => new ApifyScrapingProvider("apify_api_test_token");

beforeEach(() => {
  fake.calls.length = 0;
  fake.items = {
    [IG_REEL_ACTOR]: probe.run2_single_reel.items,
    [IG_PROFILE_ACTOR]: [PROFILE],
    [TIKTOK_ACTOR]: [TIKTOK_ITEM],
    [TIKTOK_PROFILE_ACTOR]: [TIKTOK_ITEM],
  };
});

describe("resolveVideoUrl", () => {
  it("an Instagram reel link goes to the reel actor, with the canonical link", async () => {
    const resolved = await provider().resolveVideoUrl(REEL_LINK);
    expect(fake.calls).toEqual([{ actorId: IG_REEL_ACTOR, input: { username: [CANONICAL], resultsLimit: 1 } }]);
    expect(resolved).toMatchObject({ platform: "instagram", videoUrl: CANONICAL, handle: "zachking" });
    expect(resolved.mp4Url).toMatch(/^https:\/\/scontent-fra3-1\.cdninstagram\.com\//);
  });

  it.each([
    "https://www.tiktok.com/@zachking/video/7386776370245815560",
    "https://vt.tiktok.com/ZSmadeup2/",
    "https://m.tiktok.com/v/7301444403323456789.html",
  ])("a TikTok link (%s) goes where it always went, with the same input", async (url) => {
    const resolved = await provider().resolveVideoUrl(url);
    expect(fake.calls).toEqual([
      { actorId: TIKTOK_ACTOR, input: { postURLs: [url], resultsPerPage: 1, shouldDownloadVideos: true } },
    ]);
    expect(resolved.platform).toBeUndefined();
  });
});

describe("scrapeProfileBundle", () => {
  it("platform instagram runs the Instagram profile and reel actors", async () => {
    fake.items[IG_REEL_ACTOR] = probe.run1_profile.items;
    const bundle = await provider().scrapeProfileBundle("nasa", 12, undefined, { platform: "instagram" });
    expect(fake.calls.map((c) => c.actorId)).toEqual([IG_PROFILE_ACTOR, IG_REEL_ACTOR]);
    expect(bundle.videos).toHaveLength(9);
    expect(bundle.subCoverage).toBe("none");
  });

  it("no platform is TikTok, exactly as before", async () => {
    await provider().scrapeProfileBundle("zachking");
    expect(fake.calls).toEqual([
      {
        actorId: TIKTOK_PROFILE_ACTOR,
        input: {
          profiles: ["zachking"],
          resultsPerPage: 12,
          profileSorting: "latest",
          excludePinnedPosts: true,
          shouldDownloadVideos: true,
          shouldDownloadCovers: false,
          downloadSubtitlesOptions: "DOWNLOAD_SUBTITLES",
        },
      },
    ]);
  });
});

describe("scrapeSinglePostMetrics", () => {
  it("an Instagram reel reads the reel actor: real numbers, shares and saves null", async () => {
    const video = await provider().scrapeSinglePostMetrics(REEL_LINK);
    expect(fake.calls.map((c) => c.actorId)).toEqual([IG_REEL_ACTOR]);
    expect(video).toMatchObject({ views: 10628594, likes: 57238, comments: 64, shares: null, saves: null });
  });

  it("a TikTok post still reads clockworks, numbers intact", async () => {
    const video = await provider().scrapeSinglePostMetrics("https://www.tiktok.com/@zachking/video/7386776370245815560");
    expect(fake.calls.map((c) => c.actorId)).toEqual([TIKTOK_ACTOR]);
    expect(video).toMatchObject({ views: 50_000, shares: 100, saves: 300 });
  });

  it("a look-alike host reaches no actor", async () => {
    await expect(provider().scrapeSinglePostMetrics("https://evil-instagram.com/reel/DgkqUK1xkF0/")).rejects.toMatchObject({
      kind: "ssrf_rejected",
    });
    expect(fake.calls).toEqual([]);
  });
});

/** @vitest-environment node */

/**
 * Following a creator must not download their videos.
 *
 * `ingestChannel` calls the profile-bundle pull, which sets `shouldDownloadVideos: true` so that
 * calibration can WATCH the posts. Ingest never watches anything: it stores counts, captions,
 * covers and subtitle links, and never reads `mediaUrl`. So every follow made Apify download
 * twelve mp4s into its key-value store for nobody.
 *
 * Real code under test: `ingestChannel` → the real `ApifyScrapingProvider`, and (for the other
 * half) the real `calibrateFromScrape`. Fake
 * boundaries only: the Apify client (network), the Supabase service client (database) and the
 * cover/avatar re-host (network + storage).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apify = vi.hoisted(() => ({
  /** Every actor input the provider built, in order. */
  inputs: [] as Array<Record<string, unknown>>,
  items: [] as unknown[],
}));

vi.mock("apify-client", () => {
  class ApifyClient {
    actor() {
      return {
        call: async (input: Record<string, unknown>) => {
          apify.inputs.push(input);
          return { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
        },
        start: async (input: Record<string, unknown>) => {
          apify.inputs.push(input);
          return { id: "run-1", defaultDatasetId: "ds-1", status: "RUNNING" };
        },
      };
    }
    run() {
      return { get: async () => ({ defaultDatasetId: "ds-1", status: "SUCCEEDED" }) };
    }
    dataset() {
      return { listItems: async () => ({ items: apify.items }) };
    }
  }
  return { ApifyClient };
});

const db = vi.hoisted(() => ({ upserts: [] as Array<{ table: string; rows: unknown }> }));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      upsert: async (rows: unknown) => {
        db.upserts.push({ table, rows });
        return { error: null };
      },
    }),
  }),
}));

// The provider factory lazy-`require`s "./apify-provider" — a bundler construct that vitest cannot
// resolve ("Cannot find module"), which is why the route test next door replaces the whole module.
// Here the factory keeps its one job and hands back the REAL provider.
vi.mock("@/lib/scraping", async () => {
  const { ApifyScrapingProvider } = await import("@/lib/scraping/apify-provider");
  return { createScrapingProvider: () => new ApifyScrapingProvider() };
});

vi.mock("@/lib/scraping/rehost-cover", () => ({
  rehostAvatar: async () => null,
  rehostCovers: async (_service: unknown, list: unknown[]) => list.map(() => null),
}));

import { ingestChannel } from "../ingest";
import { calibrateFromScrape } from "@/lib/audience/calibration";
import { ApifyScrapingProvider } from "@/lib/scraping/apify-provider";

/** One bundle item as clockworks returns it: a post with its author nested, cover and subtitles. */
const bundleItem = (i: number) => ({
  id: `vid_${i}`,
  webVideoUrl: `https://www.tiktok.com/@realcreator/video/${i}`,
  text: `caption ${i}`,
  createTime: 1_717_000_000 + i,
  playCount: 50_000 + i,
  diggCount: 1_000,
  shareCount: 100,
  commentCount: 200,
  collectCount: 300,
  hashtags: [],
  videoMeta: {
    duration: 20,
    coverUrl: `https://p16-sign.tiktokcdn-us.com/cover-${i}.jpg`,
    subtitleLinks: [{ language: "eng-US", tiktokLink: `https://www.tiktok.com/subs/${i}.vtt` }],
  },
  authorMeta: {
    name: "realcreator",
    nickName: "Real Creator",
    signature: "bio",
    avatar: "https://cdn/a.jpg",
    verified: false,
    fans: 250_000,
    following: 10,
    heart: 5_000_000,
    video: 120,
  },
});

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_test");
  apify.inputs.length = 0;
  apify.items = Array.from({ length: 12 }, (_, i) => bundleItem(i));
  db.upserts.length = 0;
});

afterEach(() => vi.unstubAllEnvs());

describe("following a creator", () => {
  it("asks Apify for the posts WITHOUT downloading their videos", async () => {
    const result = await ingestChannel("realcreator");

    expect(apify.inputs).toHaveLength(1);
    expect(apify.inputs[0]).toMatchObject({ profiles: ["realcreator"], shouldDownloadVideos: false });
    expect(result).toMatchObject({ status: "scraped", videosUpserted: 12 });
  });

  it("still gets everything it stores: the covers, the free subtitle links, the latest posts", async () => {
    await ingestChannel("realcreator");

    // The rest of the pull is exactly what it was.
    expect(apify.inputs[0]).toMatchObject({
      profileSorting: "latest",
      excludePinnedPosts: true,
      shouldDownloadCovers: false,
      downloadSubtitlesOptions: "DOWNLOAD_SUBTITLES",
    });
    const videos = db.upserts.find((u) => u.table === "scraped_videos")!.rows as Array<{
      metadata: { cover_url: string | null; subtitle_url: string | null };
    }>;
    expect(videos).toHaveLength(12);
    expect(videos[0]!.metadata.cover_url).toBe("https://p16-sign.tiktokcdn-us.com/cover-0.jpg");
    expect(videos[0]!.metadata.subtitle_url).toBe("https://www.tiktok.com/subs/0.vtt");
  });
});

describe("calibration still downloads the videos it is about to watch", () => {
  it("the calibration pull asks for the downloads", async () => {
    await calibrateFromScrape(
      { handle: "realcreator", type: "personal", platform: "tiktok", goalIntent: "grow", name: "@realcreator" },
      // The enrichment (watch + synthesis) is not under test; the PULL runs for real.
      {
        enrich: async () => {
          throw new Error("stop after the pull");
        },
      },
    );

    expect(apify.inputs).toHaveLength(1);
    expect(apify.inputs[0]).toMatchObject({ profiles: ["realcreator"], shouldDownloadVideos: true });
  });

  it("the bundle pull downloads unless a caller says otherwise (every other caller is unchanged)", async () => {
    const provider = new ApifyScrapingProvider("apify_api_test");

    await provider.scrapeProfileBundle("realcreator");
    await provider.scrapeProfileBundle("realcreator", 12);
    await provider.scrapeProfileBundle("realcreator", 12, undefined, {});
    await provider.scrapeProfileBundle("realcreator", 12, undefined, { downloadVideos: false });

    expect(apify.inputs.map((i) => i.shouldDownloadVideos)).toEqual([true, true, true, false]);
  });
});

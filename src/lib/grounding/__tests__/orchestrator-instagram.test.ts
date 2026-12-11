/** @vitest-environment node */

/**
 * orchestrator-instagram.test.ts — the gather pipeline on Instagram (find_videos, platform "instagram").
 *
 * The same steps as TikTok, with Instagram's own search and follower lookup: the subject searched as one hashtag
 * (reels), the cheap select on the result set's median, each survivor's follower count from a profile run of its own
 * (an Instagram reel carries no account counters, and its link names no account; one run for all measured 53 s for 5
 * accounts, past the follower deadline, against 5 to 15 s for one), the ≥3× gate on views ÷ followers, one
 * extraction call, and the rows that meet the library bar written through the one writer, `upsertOutlierTeardown`,
 * with `platform: "instagram"`.
 *
 * Fake boundaries only: the Apify client (the network), the Supabase table (fake-teardown-table.ts, real ON CONFLICT
 * semantics), the model client (extraction + embedding) and the cover re-host. The Instagram provider, the remap, the
 * gate and the writer are real. Every handle, code and link here is invented.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const model = vi.hoisted(() => ({ chat: vi.fn(), embed: vi.fn() }));
vi.mock("@/lib/engine/qwen/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
  getQwenClient: () => ({
    chat: { completions: { create: model.chat } },
    embeddings: { create: model.embed },
  }),
}));
vi.mock("@/lib/scraping/rehost-cover", () => ({ rehostCover: async () => null }));

// The Apify client: each actor answers from `apify.items` (the profile actor with the accounts its run asked for);
// every start is recorded with its input, every abort with its run. An actor in `apify.hang` never finishes its wait.
const apify = vi.hoisted(() => ({
  items: {} as Record<string, unknown[]>,
  starts: [] as Array<{ actorId: string; input: Record<string, unknown> }>,
  hang: new Set<string>(),
  aborts: [] as string[],
}));
vi.mock("apify-client", () => {
  const answer = (n: number) => {
    const { actorId, input } = apify.starts[n]!;
    const items = apify.items[actorId] ?? [];
    const asked = input.usernames as string[] | undefined;
    return asked ? items.filter((i) => asked.includes((i as { username: string }).username)) : items;
  };
  class ApifyClient {
    actor(actorId: string) {
      return {
        start: async (input: Record<string, unknown>) => {
          apify.starts.push({ actorId, input });
          return { id: `run|${apify.starts.length - 1}`, status: "READY" };
        },
      };
    }
    run(runId: string) {
      const n = runId.split("|")[1]!;
      return {
        waitForFinish: () =>
          apify.hang.has(apify.starts[Number(n)]!.actorId)
            ? new Promise(() => {})
            : Promise.resolve({ id: runId, status: "SUCCEEDED", defaultDatasetId: `ds|${n}` }),
        get: async () => ({ id: runId, status: "SUCCEEDED", usageTotalUsd: 0 }),
        abort: async () => {
          apify.aborts.push(runId);
          return { id: runId, status: "ABORTED" };
        },
        getStreamedLog: async () => undefined,
      };
    }
    dataset(id: string) {
      return { listItems: async () => ({ items: answer(Number(id.split("|")[1])) }) };
    }
  }
  return { ApifyClient };
});

import { gatherAndExtract } from "../orchestrator";
import { fakeTeardownTable } from "./fake-teardown-table";
import { IG_HASHTAG_ACTOR, IG_PROFILE_ACTOR } from "@/lib/scraping/instagram";
import type { ScrapingProvider, VideoData } from "@/lib/scraping/types";

function reel(code: string, owner: string, plays: number, over: Record<string, unknown> = {}) {
  return {
    type: "Video",
    productType: "clips",
    shortCode: code,
    caption: `invented caption ${code}`,
    hashtags: ["inventedtag"],
    videoPlayCount: plays,
    likesCount: 100,
    commentsCount: 5,
    timestamp: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    videoDuration: 20,
    isPinned: false,
    ownerUsername: owner,
    displayUrl: `https://scontent.cdninstagram.com/v/${code}.jpg`,
    ...over,
  };
}

const usableTeardown = (i: number) => ({
  hookArchetype: "Contrarian",
  format: "Problem Solution",
  visualHook: null,
  editingStyle: null,
  signatureSeries: null,
  spokenHook: `Invented opening line ${i}.`,
  hookTemplate: "Stop buying [product category].",
  idea: { seed: "s", angle: "a", belief: "b", reality: "r", evidence: "e" },
  template: { name: "Myth-swap", slots: [], skeleton: ["myth", "swap"], guidance: "g" },
  whyItWorks: "pattern interrupt",
});

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
  apify.starts.length = 0;
  apify.aborts.length = 0;
  apify.hang.clear();
  apify.items = {};
  model.chat.mockReset();
  model.embed.mockReset();
  model.chat.mockImplementation(async () => ({
    choices: [{ message: { content: JSON.stringify({ teardowns: Array.from({ length: 12 }, (_, i) => usableTeardown(i)) }) } }],
  }));
  model.embed.mockImplementation(async ({ input }: { input: string[] }) => ({
    data: input.map((_, index) => ({ index, embedding: Array.from({ length: 768 }, () => 0.01) })),
  }));
});

describe("gatherAndExtract on Instagram", () => {
  it("searches the hashtag, reads each survivor's followers in a run of its own, gates at 3x and writes the proven row as an Instagram row", async () => {
    apify.items[IG_HASHTAG_ACTOR] = [
      reel("IGPROVEN", "maker_proven", 900_000), // 45x its 20k followers
      reel("IGORDINARY", "maker_ordinary", 400_000), // 0.4x its 1M followers: dropped by the gate
      reel("IGUNKNOWN", "maker_unknown", 800_000), // the profile run returns no account: kept for this run, not written
      reel("IGPHOTO", "maker_photo", 700_000, { type: "Image" }), // not a reel
    ];
    apify.items[IG_PROFILE_ACTOR] = [
      { username: "maker_proven", followersCount: 20_000 },
      { username: "maker_ordinary", followersCount: 1_000_000 },
    ];
    const { supabase, upserts } = fakeTeardownTable();

    const { examples, stats } = await gatherAndExtract(
      { query: "Fountain Pen", platform: "instagram", niche: null, topN: 6, scrapeCount: 20 },
      { supabase },
    );

    // The hashtag search, then one profile run per survivor (three, one account each). No TikTok actor.
    expect(apify.starts.map((s) => s.actorId)).toEqual([IG_HASHTAG_ACTOR, IG_PROFILE_ACTOR, IG_PROFILE_ACTOR, IG_PROFILE_ACTOR]);
    expect(apify.starts[0]!.input).toEqual({ hashtags: ["fountainpen"], resultsLimit: 20, resultsType: "reels" });
    expect(apify.starts.slice(1).map((s) => s.input.usernames).sort()).toEqual([["maker_ordinary"], ["maker_proven"], ["maker_unknown"]]);

    expect(stats).toEqual({ scraped: 3, selected: 3, withFollowers: 1, gated: 2, usable: 2 });
    // The handle comes from the reel's owner: an Instagram reel link names no account.
    expect(examples.map((e) => [e.handle, e.platform, e.baselineLabel]).sort()).toEqual([
      ["maker_proven", "instagram", "vs followers"],
      ["maker_unknown", "instagram", "vs niche"],
    ]);
    const proven = examples.find((e) => e.handle === "maker_proven")!;
    expect(proven.multiplier).toBe(45);
    expect(proven.videoUrl).toBe("https://www.instagram.com/reel/IGPROVEN/");

    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toMatchObject({
      platform: "instagram",
      platform_video_id: "IGPROVEN",
      video_url: "https://www.instagram.com/reel/IGPROVEN/",
      creator_handle: "maker_proven",
      follower_count: 20_000,
      outlier_multiplier: 45,
      baseline_label: "vs followers",
      source_pool: "scraped",
      niche: null,
    });
    expect(proven.teardownId).not.toBe(examples.find((e) => e.handle === "maker_unknown")!.teardownId);
  });

  it("a hashtag with no reels ends before any profile run or model call", async () => {
    apify.items[IG_HASHTAG_ACTOR] = [];
    const { supabase, upserts } = fakeTeardownTable();

    const { examples, stats } = await gatherAndExtract({ query: "fountain pen", platform: "instagram", niche: null }, { supabase });

    expect(examples).toEqual([]);
    expect(stats.scraped).toBe(0);
    expect(apify.starts.map((s) => s.actorId)).toEqual([IG_HASHTAG_ACTOR]);
    expect(model.chat).not.toHaveBeenCalled();
    expect(upserts).toEqual([]);
  });
});

describe("the follower budget reaches the Instagram profile runs", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a profile run still going at 25 s is aborted, and the row goes on without a follower count (not written)", async () => {
    vi.useFakeTimers();
    apify.items[IG_HASHTAG_ACTOR] = [reel("IGSLOW", "maker_slow", 900_000)];
    apify.hang.add(IG_PROFILE_ACTOR);
    const { supabase, upserts } = fakeTeardownTable();

    const gathering = gatherAndExtract({ query: "fountain pen", platform: "instagram", niche: null }, { supabase });
    await vi.advanceTimersByTimeAsync(24_999);
    expect(apify.starts.map((s) => s.actorId)).toEqual([IG_HASHTAG_ACTOR, IG_PROFILE_ACTOR]);
    expect(apify.aborts).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);
    const { examples, stats } = await gathering;

    expect(apify.aborts).toEqual(["run|1"]); // the profile run, not left running to its own 150 s wait
    expect(stats.withFollowers).toBe(0);
    expect(examples.map((e) => [e.handle, e.baselineLabel])).toEqual([["maker_slow", "vs niche"]]);
    expect(upserts).toEqual([]);
  });
});

describe("the author handle", () => {
  /** A search result as a provider hands it over, with the author the item carries. */
  const item = (url: string, handle: string): VideoData => ({
    platformVideoId: `id-${handle}`,
    videoUrl: url,
    caption: "invented caption",
    views: 900_000,
    likes: 100,
    comments: 5,
    shares: null,
    saves: null,
    hashtags: [],
    durationSeconds: 20,
    postedAt: new Date(),
    author: { handle, fans: 0, heart: 0, videoCount: 0 },
  });
  const providerOf = (videos: VideoData[]) => {
    const scrapeProfile = vi.fn(async (handle: string) => ({ handle, followerCount: 20_000 }) as never);
    return { provider: { scrapeVideos: async () => videos, scrapeProfile } as unknown as ScrapingProvider, scrapeProfile };
  };

  it("on Instagram comes from the item's owner, lower-cased (a reel link names no account)", async () => {
    const { provider, scrapeProfile } = providerOf([item("https://www.instagram.com/reel/IGUPPER/", "Maker_Upper")]);
    const { supabase, upserts } = fakeTeardownTable();

    const { examples } = await gatherAndExtract({ query: "q", platform: "instagram", niche: null }, { provider, supabase });

    expect(scrapeProfile).toHaveBeenCalledWith("maker_upper");
    expect(examples.map((e) => e.handle)).toEqual(["maker_upper"]);
    expect(upserts[0]).toMatchObject({ creator_handle: "maker_upper", follower_count: 20_000 });
  });

  it("on TikTok comes from the link only, as before: an item author is never borrowed", async () => {
    const { provider, scrapeProfile } = providerOf([item("https://www.tiktok.com/video/1", "someone_else")]);
    const { supabase } = fakeTeardownTable();

    const { examples } = await gatherAndExtract({ query: "q", platform: "tiktok", niche: null }, { provider, supabase });

    expect(scrapeProfile).not.toHaveBeenCalled();
    expect(examples.map((e) => e.handle)).toEqual([null]);
  });
});

describe("the default search, by platform", () => {
  it("TikTok (named, or no platform at all) runs the TikTok search, never the Instagram one", async () => {
    const { supabase } = fakeTeardownTable();
    for (const platform of ["tiktok", undefined]) {
      apify.starts.length = 0;
      const { stats } = await gatherAndExtract({ query: "fountain pen", platform, niche: null }, { supabase });
      expect(stats.scraped).toBe(0);
      expect(apify.starts).toEqual([
        { actorId: "clockworks/tiktok-scraper", input: { searchQueries: ["fountain pen"], resultsPerPage: 30 } },
      ]);
    }
  });
});

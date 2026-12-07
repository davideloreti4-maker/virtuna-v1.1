/**
 * orchestrator-library-admission.test.ts — what a live search may write into the SHARED library.
 *
 * Three defects, one loop (gatherAndExtract steps 3–6):
 *
 *  1. Rows entered the shared library on the WITHIN-SET multiplier alone. A row whose follower
 *     count was unknown skipped the ≥3× gate entirely (`!g.durable`) and was stored with a
 *     "vs niche" figure that depends on how many results the search returned.
 *  2. There was no view floor: 600 views against 100 followers is 6×, and was stored as proven.
 *  3. Follower counts were fetched with one paid profile run per survivor, although a search
 *     result already carries its author's follower count (`VideoData.author.fans`).
 *
 * The CURRENT RUN is deliberately unchanged: a row that does not qualify for the library is still
 * handed to generation exactly as before. Only the write is gated.
 *
 * Fake boundaries only: the search provider (Apify), the Supabase table (real ON CONFLICT
 * semantics — fake-teardown-table.ts), the model client (extraction + embedding) and the cover
 * re-host (network + storage).
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const model = vi.hoisted(() => ({ chat: vi.fn(), embed: vi.fn() }));

vi.mock("@/lib/engine/qwen/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
  getQwenClient: () => ({
    chat: { completions: { create: model.chat } },
    embeddings: { create: model.embed },
  }),
}));

vi.mock("@/lib/scraping/rehost-cover", () => ({ rehostCover: async () => null }));

import { gatherAndExtract } from "../orchestrator";
import { MIN_LIBRARY_VIEWS, MIN_OUTLIER_MULTIPLIER } from "../outlier-gate";
import { fakeTeardownTable, type TeardownRow } from "./fake-teardown-table";
import type { ScrapingProvider, VideoData } from "@/lib/scraping/types";

// ─── Fixtures ────────────────────────────────────────────────────────────────────

/** One search result. `fans` is the follower count the result carries inline, when it has one. */
function result(handle: string, views: number, fans?: number): VideoData {
  return {
    platformVideoId: `id-${handle}`,
    videoUrl: `https://www.tiktok.com/@${handle}/video/1`,
    coverUrl: `https://p16-sign.tiktokcdn-us.com/${handle}.jpg`,
    caption: `high protein breakfast by ${handle}`,
    views,
    likes: Math.round(views * 0.05),
    comments: 10,
    shares: 5,
    saves: 20,
    hashtags: ["highprotein"],
    durationSeconds: 20,
    postedAt: new Date(),
    ...(fans !== undefined ? { author: { handle, fans, heart: 1_000_000, videoCount: 200 } } : {}),
  };
}

/** The search provider. `followers` is what a per-account profile run would answer, by handle. */
function provider(videos: VideoData[], followers: Record<string, number> = {}) {
  const scrapeProfile = vi.fn(async (handle: string) => {
    if (!(handle in followers)) throw new Error(`no profile for ${handle}`);
    return { handle, followerCount: followers[handle]! } as never;
  });
  return {
    provider: { scrapeVideos: async () => videos, scrapeProfile } as unknown as ScrapingProvider,
    scrapeProfile,
  };
}

const usableTeardown = (i: number) => ({
  hookArchetype: "Contrarian",
  format: "Problem Solution",
  visualHook: null,
  editingStyle: null,
  signatureSeries: null,
  spokenHook: `Stop buying protein bars, number ${i}.`,
  hookTemplate: "Stop buying [product category].",
  idea: { seed: "cheap protein", angle: "whole foods win", belief: "b", reality: "r", evidence: "e" },
  template: { name: "Myth-swap", slots: [], skeleton: ["myth", "swap"], guidance: "g" },
  whyItWorks: "pattern interrupt",
});

beforeEach(() => {
  model.chat.mockReset();
  model.embed.mockReset();
  // One usable teardown per video in the batch, in order (the extractor maps by position).
  model.chat.mockImplementation(async () => ({
    choices: [{ message: { content: JSON.stringify({ teardowns: Array.from({ length: 12 }, (_, i) => usableTeardown(i)) }) } }],
  }));
  model.embed.mockImplementation(async ({ input }: { input: string[] }) => ({
    data: input.map((_, index) => ({ index, embedding: Array.from({ length: 768 }, () => 0.01) })),
  }));
});

const handlesOf = (examples: Array<{ handle: string | null }>) => examples.map((e) => e.handle).sort();
const writtenIds = (upserts: Array<Record<string, unknown>>) => upserts.map((u) => u.platform_video_id).sort();

// ─── Tests ───────────────────────────────────────────────────────────────────────

describe("the follower count a search result already carries is the one that is used", () => {
  it("gates on the inline count and spends no profile run on that row", async () => {
    const { provider: p, scrapeProfile } = provider([
      result("proven", 900_000, 20_000), // 45× vs followers
      result("alsoproven", 300_000, 50_000), // 6×
    ]);
    const { supabase, upserts } = fakeTeardownTable();

    const { examples, stats } = await gatherAndExtract({ query: "high protein breakfast" }, { provider: p, supabase });

    expect(scrapeProfile).not.toHaveBeenCalled();
    expect(stats.withFollowers).toBe(2);
    expect(handlesOf(examples)).toEqual(["alsoproven", "proven"]);
    const proven = upserts.find((u) => u.platform_video_id === "id-proven")!;
    expect(proven).toMatchObject({
      follower_count: 20_000,
      outlier_multiplier: 45,
      baseline_label: "vs followers",
      source_pool: "scraped",
    });
  });

  it("a row at or under 3× its inline followers is dropped, as it was when the count came from a profile run", async () => {
    const { provider: p } = provider([
      result("proven", 900_000, 20_000),
      result("ordinary", 400_000, 1_000_000), // 0.4×: fewer views than followers
    ]);
    const { supabase, upserts } = fakeTeardownTable();

    const { examples } = await gatherAndExtract({ query: "q" }, { provider: p, supabase });

    expect(handlesOf(examples)).toEqual(["proven"]);
    expect(writtenIds(upserts)).toEqual(["id-proven"]);
  });

  it("falls back to the profile run only for a row that came without a count", async () => {
    const { provider: p, scrapeProfile } = provider(
      [result("inline", 900_000, 20_000), result("bare", 600_000)],
      { bare: 10_000 }, // 60×
    );
    const { supabase, upserts } = fakeTeardownTable();

    await gatherAndExtract({ query: "q" }, { provider: p, supabase });

    expect(scrapeProfile.mock.calls.map((c) => c[0])).toEqual(["bare"]);
    expect(upserts.find((u) => u.platform_video_id === "id-bare")).toMatchObject({
      follower_count: 10_000,
      outlier_multiplier: 60,
      baseline_label: "vs followers",
    });
  });

  it("treats an inline 0 as unknown, not as a count (the provider zero-fills a missing one)", async () => {
    const { provider: p, scrapeProfile } = provider([result("zeroed", 600_000, 0)], { zeroed: 10_000 });
    const { supabase } = fakeTeardownTable();

    await gatherAndExtract({ query: "q" }, { provider: p, supabase });

    expect(scrapeProfile).toHaveBeenCalledWith("zeroed");
  });
});

describe("a row the library has no proof for is used for this run and NOT written", () => {
  it("unknown followers: still an example, never upserted", async () => {
    const { provider: p } = provider([
      result("proven", 900_000, 20_000),
      result("unknown", 800_000), // no inline count, and the profile run fails
    ]);
    const { supabase, rows, upserts } = fakeTeardownTable();

    const { examples } = await gatherAndExtract({ query: "q" }, { provider: p, supabase });

    expect(handlesOf(examples)).toEqual(["proven", "unknown"]); // the run still gets both
    expect(writtenIds(upserts)).toEqual(["id-proven"]);
    expect(rows.map((r) => r.platform_video_id)).toEqual(["id-proven"]);
  });

  it("under the view floor: still an example, never upserted", async () => {
    const tiny = MIN_LIBRARY_VIEWS - 1;
    const { provider: p } = provider([
      result("proven", 900_000, 20_000),
      result("tiny", tiny, 100), // ~10× its followers, on under a thousand views
    ]);
    const { supabase, upserts } = fakeTeardownTable();

    const { examples } = await gatherAndExtract({ query: "q" }, { provider: p, supabase });

    expect(tiny / 100).toBeGreaterThan(MIN_OUTLIER_MULTIPLIER); // it does clear the ratio…
    expect(handlesOf(examples)).toEqual(["proven", "tiny"]);
    expect(writtenIds(upserts)).toEqual(["id-proven"]); // …and still is not library material
  });

  it("exactly at the floor is written", async () => {
    const { provider: p } = provider([result("atfloor", MIN_LIBRARY_VIEWS, 100)]);
    const { supabase, upserts } = fakeTeardownTable();

    await gatherAndExtract({ query: "q" }, { provider: p, supabase });

    expect(writtenIds(upserts)).toEqual(["id-atfloor"]);
  });

  it("an unwritten example has an id of its own that names no row", async () => {
    const { provider: p } = provider([result("proven", 900_000, 20_000), result("unknown", 800_000)]);
    const { supabase, rows } = fakeTeardownTable();

    const { examples } = await gatherAndExtract({ query: "q" }, { provider: p, supabase });

    const unknown = examples.find((e) => e.handle === "unknown")!;
    const proven = examples.find((e) => e.handle === "proven")!;
    expect(proven.teardownId).toBe(rows[0]!.id);
    // A uuid, because readers filter `id in (…)` on a uuid column: a made-up word would fail that
    // whole read; a uuid simply matches nothing.
    expect(unknown.teardownId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(rows.some((r) => r.id === unknown.teardownId)).toBe(false);
  });

  it("when nothing qualifies, nothing is written and the run still has its examples", async () => {
    const { provider: p } = provider([result("unknown1", 800_000), result("unknown2", 500_000)]);
    const { supabase, upserts } = fakeTeardownTable();

    const { examples } = await gatherAndExtract({ query: "q" }, { provider: p, supabase });

    expect(examples).toHaveLength(2);
    expect(upserts).toHaveLength(0);
  });
});

describe("a live result that is already in the curated library", () => {
  it("leaves the curated row as it is and cites it", async () => {
    const curated: TeardownRow = {
      id: "curated-1",
      platform: "tiktok",
      platform_video_id: "id-proven",
      source_pool: "curated",
      trust_weight: 1,
      outlier_multiplier: 44,
      baseline_label: "vs their usual views",
      spoken_hook: "The curated hook, picked by a person.",
      teardown: { narrative_structure: { structure_sections: [] } },
    };
    const { provider: p } = provider([result("proven", 900_000, 20_000)]);
    const { supabase, rows } = fakeTeardownTable([curated]);

    const { examples } = await gatherAndExtract({ query: "q" }, { provider: p, supabase });

    expect(rows).toEqual([curated]);
    expect(examples[0]!.teardownId).toBe("curated-1");
  });
});

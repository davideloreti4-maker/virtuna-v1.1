/**
 * corpus-curated-protection.test.ts — a live-search write never replaces a curated row.
 *
 * `upsertOutlierTeardown` upserts on (platform, platform_video_id) and used to do so with no regard
 * for what was already there. The curated library is hand-picked and carries its own teardown, its
 * own basis ("vs their usual views") and full trust; a live search that happened to return the same
 * video overwrote all of it — teardown, pool and trust weight — with a caption-level extraction at
 * 0.6. Nothing complained: the upsert succeeded.
 *
 * Fake boundary only: the Supabase table (with real ON CONFLICT semantics — see
 * fake-teardown-table.ts) and the cover re-host (network + storage).
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const rehostCover = vi.fn();
vi.mock("@/lib/scraping/rehost-cover", () => ({
  rehostCover: (...args: unknown[]) => rehostCover(...args),
}));

const { upsertOutlierTeardown } = await import("../corpus");
import { fakeTeardownTable, type RowLookup, type TeardownRow } from "./fake-teardown-table";

const CURATED: TeardownRow = {
  id: "curated-1",
  platform: "tiktok",
  platform_video_id: "7300000000000000001",
  source_pool: "curated",
  trust_weight: 1,
  cover_url: "https://project.supabase.co/storage/v1/object/public/covers/corpus/tiktok/7300000000000000001.jpg",
  outlier_multiplier: 44,
  baseline_label: "vs their usual views",
  follower_count: null,
  spoken_hook: "The curated hook, picked by a person.",
  teardown: { narrative_structure: { structure_sections: [{ transcript_sentences: ["Curated line."] }] } },
  niche: "business-finance",
};

/** What a live search writes for the same video. */
const LIVE_WRITE = {
  platform: "tiktok",
  platformVideoId: "7300000000000000001",
  sourcePool: "scraped" as const,
  trustWeight: 0.6,
  coverUrl: "https://p16-sign.tiktokcdn-us.com/live-cover.jpg?x-expires=1",
  views: 900_000,
  followerCount: 20_000,
  outlierMultiplier: 45,
  baselineLabel: "vs followers",
  spokenHook: "A caption-level guess at the hook.",
  teardown: { from: "live extraction" },
};

beforeEach(() => {
  rehostCover.mockReset();
  rehostCover.mockResolvedValue("https://project.supabase.co/storage/v1/object/public/covers/rehosted.jpg");
});

describe("a write that is not curated leaves a curated row alone", () => {
  it("returns the curated row's id and changes none of its fields", async () => {
    const { supabase, rows, upserts } = fakeTeardownTable([CURATED]);

    const id = await upsertOutlierTeardown(supabase, LIVE_WRITE);

    expect(id).toBe("curated-1");
    expect(rows).toEqual([CURATED]); // every field, including the teardown, pool and trust weight
    expect(upserts).toHaveLength(0);
  });

  it("does not re-host a cover over the curated row's stored one", async () => {
    // The cover key is stable per video (`corpus/<platform>/<id>`), so a re-host here would replace
    // the curated row's image in storage even though its row was never written.
    const { supabase } = fakeTeardownTable([CURATED]);
    await upsertOutlierTeardown(supabase, LIVE_WRITE);
    expect(rehostCover).not.toHaveBeenCalled();
  });

  it.each(["scraped", "competitor"] as const)("holds for the %s pool", async (sourcePool) => {
    const { supabase, rows } = fakeTeardownTable([CURATED]);
    expect(await upsertOutlierTeardown(supabase, { ...LIVE_WRITE, sourcePool })).toBe("curated-1");
    expect(rows).toEqual([CURATED]);
  });
});

describe("every other write still lands", () => {
  it("a live write for a video the library has never seen is inserted", async () => {
    const { supabase, rows } = fakeTeardownTable([CURATED]);
    const id = await upsertOutlierTeardown(supabase, { ...LIVE_WRITE, platformVideoId: "7300000000000000002" });

    expect(id).not.toBe("curated-1");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ source_pool: "scraped", trust_weight: 0.6, platform_video_id: "7300000000000000002" });
    expect(rows[0]).toEqual(CURATED);
  });

  it("a later live write still refreshes an earlier LIVE row (extract once, deepen later)", async () => {
    const earlier: TeardownRow = { ...CURATED, id: "scraped-1", source_pool: "scraped", trust_weight: 0.6 };
    const { supabase, rows } = fakeTeardownTable([earlier]);

    expect(await upsertOutlierTeardown(supabase, LIVE_WRITE)).toBe("scraped-1");
    expect(rows[0]).toMatchObject({ spoken_hook: "A caption-level guess at the hook.", outlier_multiplier: 45 });
  });

  it("a curated write still updates a curated row (the import can be re-run)", async () => {
    const { supabase, rows } = fakeTeardownTable([CURATED]);
    const id = await upsertOutlierTeardown(supabase, {
      ...LIVE_WRITE,
      sourcePool: "curated",
      trustWeight: 1,
      spokenHook: "The curated hook, corrected.",
    });

    expect(id).toBe("curated-1");
    expect(rows[0]).toMatchObject({ source_pool: "curated", spoken_hook: "The curated hook, corrected." });
  });

  it("the same video on another platform is a different row", async () => {
    const { supabase, rows } = fakeTeardownTable([CURATED]);
    await upsertOutlierTeardown(supabase, { ...LIVE_WRITE, platform: "instagram" });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(CURATED);
  });
});

describe("a failed look-up protects the curated row rather than risking it", () => {
  it("throws instead of writing blind", async () => {
    const { supabase, upserts } = fakeTeardownTable([CURATED]);
    const broken = {
      from: (table: string) => ({
        ...(supabase.from(table) as unknown as Record<string, unknown>),
        select: () => {
          const q: RowLookup = {
            eq: () => q,
            maybeSingle: async () => ({ data: null, error: { message: "timeout" } }),
          };
          return q;
        },
      }),
    } as unknown as typeof supabase;

    await expect(upsertOutlierTeardown(broken, LIVE_WRITE)).rejects.toThrow(/upsertOutlierTeardown failed: timeout/);
    expect(upserts).toHaveLength(0);
  });
});

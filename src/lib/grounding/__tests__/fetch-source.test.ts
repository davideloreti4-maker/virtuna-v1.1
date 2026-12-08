// src/lib/grounding/__tests__/fetch-source.test.ts
/**
 * A source chosen upstream, read by its row id. The Supabase client is the I/O edge and is faked
 * here as a tiny in-memory table that honours the filters the read applies (`eq`, `in`), so the
 * status rule is checked by what comes back, not by which methods were called.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

type Row = Record<string, unknown>;
const table = vi.hoisted(() => ({ rows: [] as Row[], error: null as { message: string } | null }));

vi.mock("@/lib/grounding/corpus", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/grounding/corpus")>()),
  getCorpusClient: () => ({
    from: (name: string) => {
      if (name !== "outlier_teardowns") throw new Error(`unexpected table ${name}`);
      const filters: Array<(r: Row) => boolean> = [];
      const query = {
        select: () => query,
        eq: (col: string, value: unknown) => {
          filters.push((r) => r[col] === value);
          return query;
        },
        in: (col: string, values: unknown[]) => {
          filters.push((r) => values.includes(r[col]));
          return query;
        },
        maybeSingle: async () => {
          if (table.error) return { data: null, error: table.error };
          const hit = table.rows.find((r) => filters.every((f) => f(r)));
          return { data: hit ?? null, error: null };
        },
      };
      return query;
    },
  }),
}));

import { fetchTeardownExample } from "../fetch-source";

function row(over: Row = {}): Row {
  return {
    id: "td-1",
    status: "extracted",
    platform: "tiktok",
    platform_video_id: "7300000000000000001",
    video_url: "https://www.tiktok.com/@study.with.nia/video/7300000000000000001",
    cover_url: "https://cdn.example/cover.jpg",
    creator_handle: "study.with.nia",
    source_pool: "scraped",
    trust_weight: 0.6,
    views: 2_100_000,
    follower_count: 150_000,
    outlier_multiplier: 14,
    baseline_label: "vs followers",
    engagement_rate: 0.08,
    posted_at: "2026-11-01T00:00:00Z",
    proof_captured_at: "2026-11-02T00:00:00Z",
    niche: "education",
    hook_archetype: "confession",
    format: "talking-head",
    visual_hook: "studio_set",
    editing_style: "office-room-yap",
    spoken_hook: "I spent $40 on meal prep and regretted it.",
    hook_template: "I spent [amount] on [thing] and regretted it.",
    hook_source: null,
    idea: null,
    template: null,
    why_it_works: null,
    ...over,
  };
}

beforeEach(() => {
  table.rows = [];
  table.error = null;
});

describe("fetchTeardownExample", () => {
  it("found: maps the row like retrieval does, with no cosine", async () => {
    table.rows = [row({ id: "other" }), row()];
    const ex = await fetchTeardownExample("td-1");
    expect(ex).toMatchObject({
      teardownId: "td-1",
      handle: "study.with.nia",
      videoUrl: "https://www.tiktok.com/@study.with.nia/video/7300000000000000001",
      multiplier: 14,
      baselineLabel: "vs followers",
      spokenHook: "I spent $40 on meal prep and regretted it.",
      hookTemplate: "I spent [amount] on [thing] and regretted it.",
      hookTechniques: [],
    });
    expect(ex!.similarity).toBeNull();
  });

  it("a watched row is a source too", async () => {
    table.rows = [row({ status: "watched" })];
    expect((await fetchTeardownExample("td-1"))?.teardownId).toBe("td-1");
  });

  it("not found: null", async () => {
    table.rows = [row({ id: "other" })];
    expect(await fetchTeardownExample("td-1")).toBeNull();
  });

  it("a row retrieval would never return (metadata-only or failed) is not a source: null", async () => {
    for (const status of ["metadata", "failed"]) {
      table.rows = [row({ status })];
      expect(await fetchTeardownExample("td-1"), status).toBeNull();
    }
  });

  it("a read error throws", async () => {
    table.error = { message: "permission denied" };
    await expect(fetchTeardownExample("td-1")).rejects.toThrow("outlier_teardowns read failed: permission denied");
  });
});

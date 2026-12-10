/**
 * calculate-trends cron: aggregates the last 48h of scraped_videos into trending_sounds and
 * upserts them. The inline audio-embedding step (Gemini, a stub that never ran) was removed
 * 2026-12-10; these tests pin what the route does now: one upsert per 50 sounds, nothing else
 * written, and the response shape { processed, sounds, upserted }.
 *
 * Real cron auth (CRON_SECRET via env); only the database client is faked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockCreateServiceClient } = vi.hoisted(() => ({ mockCreateServiceClient: vi.fn() }));

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: mockCreateServiceClient }));
vi.mock("@/lib/logger", () => ({
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

import { GET } from "../route";

type Video = { sound_name: string; sound_url: string | null; views: number; likes: number; shares: number; created_at: string };

function fakeDb(videos: Video[], upsertError: { message: string } | null = null) {
  const tables: string[] = [];
  const upserts: Array<{ rows: Array<Record<string, unknown>>; opts: unknown }> = [];
  const client = {
    from: (table: string) => {
      tables.push(table);
      if (table === "scraped_videos") {
        const chain = {
          select: () => chain,
          is: () => chain,
          not: () => chain,
          gte: () => chain,
          order: () => Promise.resolve({ data: videos, error: null }),
        };
        return chain;
      }
      // trending_sounds: only `upsert` exists, so any other write (the removed embed step's
      // select/update) would throw and turn the route's answer into a 500.
      return {
        upsert: (rows: Array<Record<string, unknown>>, opts: unknown) => {
          upserts.push({ rows, opts });
          return Promise.resolve({ error: upsertError });
        },
      };
    },
  };
  return { client, tables, upserts };
}

const request = () =>
  new Request("https://example.com/api/cron/calculate-trends", { headers: { authorization: "Bearer cron-test" } });

const now = new Date().toISOString();
const videos: Video[] = [
  { sound_name: "Sound A", sound_url: "https://cdn.test/a.mp3", views: 10000, likes: 500, shares: 100, created_at: now },
  { sound_name: "Sound A", sound_url: null, views: 2000, likes: 50, shares: 5, created_at: now },
  { sound_name: "Sound B", sound_url: "https://cdn.test/b.mp3", views: 5000, likes: 250, shares: 50, created_at: now },
];

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "cron-test");
});

afterEach(() => {
  vi.unstubAllEnvs();
  mockCreateServiceClient.mockReset();
});

describe("GET /api/cron/calculate-trends", () => {
  it("upserts one row per sound and answers { processed, sounds, upserted }", async () => {
    const db = fakeDb(videos);
    mockCreateServiceClient.mockReturnValue(db.client);

    const res = await GET(request());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ processed: 3, sounds: 2, upserted: 2 });
    expect(db.tables).toEqual(["scraped_videos", "trending_sounds"]);
    expect(db.upserts).toHaveLength(1);
    expect(db.upserts[0]?.opts).toEqual({ onConflict: "sound_name" });
    const a = db.upserts[0]?.rows.find((r) => r.sound_name === "Sound A");
    expect(a).toMatchObject({ sound_url: "https://cdn.test/a.mp3", video_count: 2, total_views: 12000 });
  });

  it("counts nothing as upserted when the upsert fails, and still answers 200", async () => {
    const db = fakeDb(videos, { message: "boom" });
    mockCreateServiceClient.mockReturnValue(db.client);

    const res = await GET(request());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ processed: 3, sounds: 2, upserted: 0 });
  });

  it("rejects a request without the cron secret", async () => {
    const res = await GET(new Request("https://example.com/api/cron/calculate-trends"));
    expect(res.status).toBe(401);
    expect(mockCreateServiceClient).not.toHaveBeenCalled();
  });
});

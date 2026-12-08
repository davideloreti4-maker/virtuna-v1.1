/**
 * POST /api/tools/explore marks the question the client stored as over (`ended: "done"`, live sample D1
 * 2026-12-08) only once its grid row is stored: a reopened wait stops at `done`. An empty pull (no row,
 * an `error` frame) stays `failed`. The routes, the runner, the ranking, the recorder and the message
 * helpers are real; the model client, the Apify provider and the database (the in-memory store, its
 * assistant inserts landing late: end-order.ts) are the I/O edges.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import type { VideoData } from "@/lib/scraping/types";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";
import { watchRunEnd } from "@/lib/run-steps/__tests__/end-order";

const mockModelCreate = vi.fn();
vi.mock("@/lib/engine/qwen/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
  getQwenClient: () => ({ chat: { completions: { create: mockModelCreate } } }),
}));
const mockScrapeVideos = vi.fn();
vi.mock("@/lib/scraping", () => ({
  createScrapingProvider: () => ({ scrapeVideos: (...args: unknown[]) => mockScrapeVideos(...args) }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn(), setThreadTitleIfEmpty: vi.fn().mockResolvedValue(false) }));
vi.mock("@/lib/audience/audience-repo", () => ({
  GENERAL_AUDIENCE: { id: "general", is_general: true, personas: [] },
  getAudience: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));
vi.mock("@/lib/http/csrf-guard", () => ({ csrfGuard: vi.fn(() => null) }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { loadMessages } from "@/lib/threads/messages";
import { __resetDiscoverCacheForTest } from "@/lib/discover/discover-cache";

const THREAD = "thread-explore-end";
let db: FakeMessagesDb;
let watch: ReturnType<typeof watchRunEnd>;

function video(id: string): VideoData {
  return {
    platformVideoId: id,
    videoUrl: `https://www.tiktok.com/@maker/video/${id}`,
    caption: "this app saves founders ten hours every week",
    views: 80_000,
    likes: 4_000,
    comments: 100,
    shares: 200,
    saves: 300,
    hashtags: ["saas"],
    durationSeconds: 21,
    postedAt: new Date(),
    author: { handle: "maker", fans: 4_000, heart: 50_000, videoCount: 40 },
  };
}
/** A video below its author's usual numbers: the grid shows none of it. */
const weak = (): VideoData => ({ ...video("weak"), views: 208, author: { handle: "small", fans: 325, heart: 1, videoCount: 1 } });
const json = { "Content-Type": "application/json" };
async function explore(body: unknown): Promise<string> {
  const { POST } = await import("@/app/api/tools/explore/route");
  const res = await POST(new Request("http://localhost/api/tools/explore", { method: "POST", body: JSON.stringify(body), headers: json }));
  expect(res.status).toBe(200);
  return res.text();
}
async function userTurn(body: unknown): Promise<void> {
  const { POST } = await import("@/app/api/threads/user-turn/route");
  const res = await POST(new Request("http://localhost/api/threads/user-turn", { method: "POST", body: JSON.stringify(body), headers: json }));
  expect(res.status).toBe(200);
}
const answers = () => db.tables.messages!.filter((r) => r.role === "assistant").map((r) => String(r.id));

beforeEach(() => {
  vi.clearAllMocks();
  __resetDiscoverCacheForTest();
  db = fakeMessagesDb();
  watch = watchRunEnd(db.client, () => db.tables);
  (createServiceClient as Mock).mockReturnValue(watch.client);
  mockScrapeVideos.mockResolvedValue([video("v1"), video("v2")]);
  const noRow = () => ({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) });
  (createClient as Mock).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
    from: vi.fn((table: string) => (table === "messages" ? db.client.from(table) : noRow())),
  });
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: THREAD, user_id: "user-1", active_audience_id: null });
});

describe("POST /api/tools/explore — the question's run ends `done` after its grid row", () => {
  it("the grid row lands, then `done`", async () => {
    await userTurn({ text: "app promo", skill: "explore" });
    await explore({ niche: "app promo" });
    expect(answers()).toHaveLength(1);
    expect(watch.firstDone()).toEqual({ ended: "done", answers: answers() });
    const [question] = await loadMessages(THREAD);
    expect(question!.run).toMatchObject({ skill: "explore", ended: "done" });
  });

  it("an empty pull (no row, an error frame): the run stays `failed`, never `done`", async () => {
    mockScrapeVideos.mockResolvedValue([weak()]);
    await userTurn({ text: "app promo", skill: "explore" });
    const raw = await explore({ niche: "app promo" });
    expect(raw).toContain("event: error\n");
    expect(watch.firstDone()).toBeUndefined();
    const [question] = await loadMessages(THREAD);
    expect(question!.run!.ended).toBe("failed");
  });
});

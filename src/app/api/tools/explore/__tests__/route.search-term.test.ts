/**
 * route.search-term.test.ts — what Explore actually SEARCHES for, end to end.
 *
 * Production, 2026-12: a creator typed
 *   "find viral videos that promote a app / saas that i can use to remix for my own app"
 * and that whole sentence went to TikTok search, which treats it literally. Four tiles came back,
 * one of them an Indonesian music remix.
 *
 * Unlike route.test.ts, nothing of ours is mocked here: the route, the classifier, the query
 * distiller, the runner, the ranking and the day cache are all the real ones. Only the true I/O
 * boundaries are replaced — the model client, the Apify provider, the database clients — so the
 * assertion is on the term that reaches the SEARCH FUNCTION, not on an argument passed between
 * two of our own modules.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { VideoData } from "@/lib/scraping/types";

// ─── I/O boundaries ─────────────────────────────────────────────────────────────

// The model client (DashScope). distill-query's one small call lands here.
const mockModelCreate = vi.fn();
vi.mock("@/lib/engine/qwen/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
  getQwenClient: () => ({ chat: { completions: { create: mockModelCreate } } }),
}));

// The Apify provider — the search function.
const mockScrapeVideos = vi.fn();
vi.mock("@/lib/scraping", () => ({
  createScrapingProvider: () => ({
    scrapeVideos: (...args: unknown[]) => mockScrapeVideos(...args),
  }),
}));

// The database: session client, thread + message writes, the credit ledger.
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn() }));
vi.mock("@/lib/threads/messages", () => ({ insertMessage: vi.fn() }));
vi.mock("@/lib/audience/audience-repo", () => ({
  GENERAL_AUDIENCE: { id: "general", is_general: true, personas: [] },
  getAudience: vi.fn().mockResolvedValue(null),
}));
const { mockLedgerInsert } = vi.hoisted(() => ({
  mockLedgerInsert: vi.fn(async (_row: Record<string, unknown>) => ({ error: null })),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: vi.fn(() => ({ from: () => ({ insert: mockLedgerInsert }) })),
}));

// Same two shims route.test.ts uses (neither is under test here).
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));
vi.mock("@/lib/http/csrf-guard", () => ({ csrfGuard: vi.fn(() => null) }));

import { DISTILL_THRESHOLD } from "@/lib/grounding/distill-query";
import { __resetDiscoverCacheForTest, getCachedDiscover } from "@/lib/discover/discover-cache";

// ─── Fixtures ───────────────────────────────────────────────────────────────────

/** The production sentence, as typed. */
const SENTENCE =
  "find viral videos that promote a app / saas that i can use to remix for my own app";

/** A video well above its author's follower count, so the grid is never empty. */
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

function modelAnswers(content: string) {
  mockModelCreate.mockResolvedValue({ choices: [{ message: { content } }] });
}

function post(body: unknown) {
  return new Request("http://localhost/api/tools/explore", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

async function drain(res: Response): Promise<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }
  return out;
}

/** The tiles of the stream's content frame. */
function tilesOf(body: string): Array<{ source: string }> {
  const frame = body.split("\n\n").find((f) => f.startsWith("event: content"));
  if (!frame) return [];
  return JSON.parse(frame.split("\ndata: ")[1]!).blocks[0].props.tiles;
}

async function explore(body: unknown): Promise<string> {
  const { POST } = await import("@/app/api/tools/explore/route");
  const res = await POST(post(body));
  expect(res.status).toBe(200);
  return drain(res);
}

beforeEach(async () => {
  vi.clearAllMocks();
  __resetDiscoverCacheForTest();
  mockScrapeVideos.mockResolvedValue([video("v1"), video("v2")]);

  const { createClient } = await import("@/lib/supabase/server");
  const { createOpenThreadLazy } = await import("@/lib/threads/threads");
  const { insertMessage } = await import("@/lib/threads/messages");
  const noRow = () => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
  });
  (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
    from: vi.fn(noRow),
  });
  (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
    id: "thread-1",
    user_id: "user-1",
    active_audience_id: null,
  });
  (insertMessage as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "msg-1" });
});

// ─── Tests ──────────────────────────────────────────────────────────────────────

describe("POST /api/tools/explore — the search term", () => {
  it("the production sentence is long enough to be distilled (guards the fixture)", () => {
    expect(SENTENCE.length).toBeGreaterThan(DISTILL_THRESHOLD);
  });

  it("a typed sentence reaches TikTok search as the DISTILLED term, not as the sentence", async () => {
    modelAnswers('{"query":"SaaS app promo"}');

    const body = await explore({ niche: SENTENCE });

    expect(mockModelCreate).toHaveBeenCalledTimes(1);
    expect(mockScrapeVideos).toHaveBeenCalledTimes(1);
    expect(mockScrapeVideos).toHaveBeenCalledWith("saas app promo", 30, "search");

    // The grid's source label says what was searched.
    const tiles = tilesOf(body);
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) expect(tile.source).toBe("saas app promo");
  });

  it("the day cache is keyed by the distilled term: the same ask again does not search twice", async () => {
    modelAnswers('{"query":"SaaS app promo"}');

    await explore({ niche: SENTENCE });
    expect(getCachedDiscover("saas app promo", "niche")).not.toBeNull();
    expect(getCachedDiscover(SENTENCE, "niche")).toBeNull();

    const second = await explore({ niche: SENTENCE });
    expect(mockScrapeVideos).toHaveBeenCalledTimes(1); // served from the cache
    for (const tile of tilesOf(second)) expect(tile.source).toBe("saas app promo");
  });

  it("a SHORT sentence is distilled too: more than three words is not a search phrase", async () => {
    // The owner's second search, 27 characters: far under the distiller's own 80-character gate.
    modelAnswers('{"query":"organic app ads"}');

    await explore({ niche: "find more viral organic ads" });

    expect(mockModelCreate).toHaveBeenCalledTimes(1);
    expect(mockScrapeVideos).toHaveBeenCalledWith("organic app ads", 30, "search");
  });

  it("a three-word phrase is still searched as typed", async () => {
    await explore({ niche: "AI video tool" });

    expect(mockModelCreate).not.toHaveBeenCalled();
    expect(mockScrapeVideos).toHaveBeenCalledWith("ai video tool", 30, "search");
  });

  it("a short phrase is searched as typed, with no model call", async () => {
    await explore({ niche: "App Promo" });

    expect(mockModelCreate).not.toHaveBeenCalled();
    expect(mockScrapeVideos).toHaveBeenCalledWith("app promo", 30, "search");
  });

  it("a handle is never distilled", async () => {
    await explore({ accounts: "@AHormozi" });

    expect(mockModelCreate).not.toHaveBeenCalled();
    expect(mockScrapeVideos).toHaveBeenCalledWith("ahormozi", 30, "profile");
  });

  it("a link is never distilled, however long it is", async () => {
    const link =
      "https://www.tiktok.com/@some.creator?lang=en&is_from_webapp=1&sender_device=pc&web_id=7301234567890123456";
    expect(link.length).toBeGreaterThan(DISTILL_THRESHOLD);

    await explore({ input: link });

    expect(mockModelCreate).not.toHaveBeenCalled();
    expect(mockScrapeVideos).toHaveBeenCalledWith("some.creator", 30, "profile");
  });

  it("when the distiller fails, the search falls back to the typed text", async () => {
    mockModelCreate.mockRejectedValue(new Error("model down"));

    await explore({ niche: SENTENCE });

    expect(mockModelCreate).toHaveBeenCalledTimes(1);
    expect(mockScrapeVideos).toHaveBeenCalledWith(SENTENCE, 30, "search");
  });

  it("when the distiller answers with something unusable, the search falls back to the typed text", async () => {
    modelAnswers("I think you want videos about apps."); // not JSON

    await explore({ niche: SENTENCE });

    expect(mockScrapeVideos).toHaveBeenCalledWith(SENTENCE, 30, "search");
  });
});

// The production grid itself, through the real pipeline: every video below its author's norm.
describe("POST /api/tools/explore — a search that finds nothing above its author's norm", () => {
  it("shows no grid, saves nothing, bills nothing, and says so", async () => {
    mockScrapeVideos.mockResolvedValue([
      { ...video("weak64"), views: 208, author: { handle: "small", fans: 325, heart: 1, videoCount: 1 } },
      { ...video("weak06"), views: 9_374, author: { handle: "big", fans: 156_233, heart: 1, videoCount: 1 } },
    ]);
    const { insertMessage } = await import("@/lib/threads/messages");

    const body = await explore({ niche: "app promo" });

    expect(tilesOf(body)).toEqual([]);
    expect(body).not.toContain("event: content");
    expect(body).toMatch(/event: error\ndata: .*“app promo”.*[Nn]othing was charged/);
    expect(insertMessage).not.toHaveBeenCalled();
    expect(mockLedgerInsert).not.toHaveBeenCalled();
  });
});

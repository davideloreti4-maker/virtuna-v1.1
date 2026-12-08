/**
 * POST /api/tools/explore reports its run as steps (spec 2026-12-07 §3.3) and keeps them on the question
 * the CLIENT stored (`/api/threads/user-turn` with `skill: "explore"`, owner §3.3a.2), so a reload
 * mid-run waits on the run's steps. A Retry (`/api/threads/user-turn` with `retry`) starts that same
 * question's run again, so the Retry's steps are kept on it too. The routes, the runner, the ranking and
 * the recorder are real; the model client, the Apify provider and the database (the in-memory store)
 * are the I/O edges.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import type { VideoData } from "@/lib/scraping/types";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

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
import { insertMessage, loadMessages } from "@/lib/threads/messages";
import { __resetDiscoverCacheForTest } from "@/lib/discover/discover-cache";

const THREAD = "thread-1";
let db: FakeMessagesDb;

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
/** The composer's store of the question (`storeUserTurn`), through the real route. */
async function userTurn(body: unknown): Promise<void> {
  const { POST } = await import("@/app/api/threads/user-turn/route");
  const res = await POST(new Request("http://localhost/api/threads/user-turn", { method: "POST", body: JSON.stringify(body), headers: json }));
  expect(res.status).toBe(200);
}
/** The `run-step` frames, each change once (a re-send that only adds evidence is folded). */
function transitions(raw: string): Array<[string, string, string]> {
  const out: Array<[string, string, string]> = [];
  for (const frame of raw.split("\n\n")) {
    if (!frame.startsWith("event: run-step\n")) continue;
    const s = JSON.parse(frame.split("\ndata: ")[1]!) as { id: string; status: string; words: string };
    const last = out[out.length - 1];
    if (!last || last[0] !== s.id || last[1] !== s.status || last[2] !== s.words) out.push([s.id, s.status, s.words]);
  }
  return out;
}
const ask = (text: string) => [{ type: "markdown", props: { text } }];

beforeEach(() => {
  vi.clearAllMocks();
  __resetDiscoverCacheForTest();
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
  mockScrapeVideos.mockResolvedValue([video("v1"), video("v2")]);
  const noRow = () => ({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) });
  // The session client: the chat's messages are the in-memory store (loadMessages reads them back);
  // every other table the route reads (the credit gate, the audience, the profile) holds no row.
  (createClient as Mock).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
    from: vi.fn((table: string) => (table === "messages" ? db.client.from(table) : noRow())),
  });
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: THREAD, user_id: "user-1", active_audience_id: null });
});

describe("POST /api/tools/explore — its steps, kept on the question the client stored", () => {
  it("finding, then checking; the client's question keeps the run on its own start, and the answer carries the list", async () => {
    const startedAt = new Date(Date.now() - 1_000).toISOString();
    await insertMessage(THREAD, "user", ask("app promo"), undefined, { run: { skill: "explore", startedAt, steps: [] } });

    const raw = await explore({ niche: "app promo" });

    expect(transitions(raw)).toEqual([
      ["find", "active", "Finding videos"],
      ["find", "done", "Found videos"],
      ["check", "active", "Checking them against your audience"],
      ["check", "done", "Checked them against your audience"],
    ]);
    const [question, answer] = await loadMessages(THREAD);
    expect(question!.run).toMatchObject({ skill: "explore", startedAt });
    expect(question!.run!.steps.map((s) => [s.id, s.status])).toEqual([
      ["find", "done"],
      ["check", "done"],
    ]);
    expect(question!.run!.ended).toBe("done");
    expect(answer!.steps!.map((s) => s.words)).toEqual(["Found videos", "Checked them against your audience"]);
  });

  it("the frames the old look reads go out as before: stages, the grid, done", async () => {
    const raw = await explore({ niche: "app promo" });
    const events = raw.split("\n\n").filter(Boolean).map((f) => f.split("\n")[0]!.slice("event: ".length)).filter((e) => e !== "run-step");
    expect(events.filter((e) => e !== "evidence")).toEqual(["stage", "stage", "stage", "stage", "content", "done"]);
  });

  it("a latest question that is not this run's (another run, or none named) is never written", async () => {
    const remixRun = { skill: "remix", startedAt: new Date().toISOString(), steps: [] };
    await insertMessage(THREAD, "user", ask("remix this"), undefined, { run: remixRun });
    await explore({ niche: "app promo" });
    const [question, answer] = await loadMessages(THREAD);
    expect(question!.run).toEqual(remixRun);
    expect(answer!.steps).toHaveLength(2);
  });

  it("a search that finds nothing: its steps go out, the question's run is stored as failed, no answer", async () => {
    mockScrapeVideos.mockResolvedValue([weak()]);
    await insertMessage(THREAD, "user", ask("app promo"), undefined, { run: { skill: "explore", startedAt: new Date().toISOString(), steps: [] } });
    const raw = await explore({ niche: "app promo" });
    expect(raw).toContain("event: error");
    // The last step is crossed in the words it showed while it worked: no "Checked …" over no result.
    expect(transitions(raw).at(-1)).toEqual(["check", "failed", "Checking them against your audience"]);
    const rows = await loadMessages(THREAD);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.run!.ended).toBe("failed");
  });

  it("the answer cannot be stored: the error frame as before, and the question's run ends failed (no answer carries the list)", async () => {
    await insertMessage(THREAD, "user", ask("app promo"), undefined, { run: { skill: "explore", startedAt: new Date().toISOString(), steps: [] } });
    db.failOn("messages", "insert");
    const raw = await explore({ niche: "app promo" });
    expect(raw).toContain("event: error");
    expect(transitions(raw).at(-1)).toEqual(["check", "failed", "Checking them against your audience"]);
    const rows = await loadMessages(THREAD);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.run!.ended).toBe("failed");
  });
});

describe("POST /api/tools/explore — a Retry keeps its steps on the same question", () => {
  it("failed, then Retry: the question row starts again (new start, not ended) and takes the Retry's steps, ending `done`; one question, one answer", async () => {
    // The composer's send: the question, named for its run, then the run (which finds nothing).
    await userTurn({ text: "app promo", skill: "explore" });
    const [stored] = await loadMessages(THREAD);
    const firstStart = stored!.run!.startedAt;
    mockScrapeVideos.mockResolvedValue([weak()]);
    await explore({ niche: "app promo" });
    expect((await loadMessages(THREAD))[0]!.run!.ended).toBe("failed");

    // Retry: the composer restarts the question's run, then replays the request (a new day's pull).
    await new Promise((r) => setTimeout(r, 5));
    __resetDiscoverCacheForTest();
    mockScrapeVideos.mockResolvedValue([video("v1"), video("v2")]);
    await userTurn({ text: "app promo", skill: "explore", retry: true });
    const [restarted] = await loadMessages(THREAD);
    expect(restarted!.id).toBe(stored!.id);
    expect(restarted!.run!.ended).toBeUndefined();
    expect(restarted!.run!.steps).toEqual([]);
    expect(Date.parse(restarted!.run!.startedAt)).toBeGreaterThan(Date.parse(firstStart));

    await explore({ niche: "app promo" });

    const rows = await loadMessages(THREAD);
    expect(rows.map((r) => r.role)).toEqual(["user", "assistant"]);
    const [question, answer] = rows;
    expect(question!.id).toBe(stored!.id);
    expect(question!.run).toMatchObject({ skill: "explore", startedAt: restarted!.run!.startedAt });
    expect(question!.run!.ended).toBe("done");
    expect(question!.run!.steps.map((s) => [s.id, s.status])).toEqual([
      ["find", "done"],
      ["check", "done"],
    ]);
    expect(answer!.steps).toHaveLength(2);
  });
});

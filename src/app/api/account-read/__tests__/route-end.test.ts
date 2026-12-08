// src/app/api/account-read/__tests__/route-end.test.ts
/**
 * The account read (new look) marks its question's run over (`ended: "done"`, live sample D1 2026-12-08)
 * only once the read's row is stored: a reopened wait stops at `done`. A read that fails to store takes its
 * question back out, as before, and never claims an end. Flag off stores no run, so nothing to end. The
 * real route, the real read, the recorder and the message helpers; the scrape (Apify), billing, the audience
 * and reconciliation repos and the database (the in-memory store, its assistant inserts landing late:
 * end-order.ts) are the I/O edges.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import type { ProfileData, VideoData } from "@/lib/scraping/types";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";
import { watchRunEnd } from "@/lib/run-steps/__tests__/end-order";

const flags = vi.hoisted(() => ({ newLook: true }));
vi.mock("@/lib/flags/new-look", () => ({
  get NEW_LOOK_ENABLED() {
    return flags.newLook;
  },
}));
const scrape = vi.hoisted(() => ({ profile: vi.fn(), videos: vi.fn() }));
vi.mock("@/lib/scraping/apify-provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/scraping/apify-provider")>()),
  ApifyScrapingProvider: class {
    scrapeProfile = scrape.profile;
    scrapeVideos = scrape.videos;
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/billing/credit-gate", () => ({ creditGate: vi.fn(), billUsage: vi.fn() }));
vi.mock("@/lib/audience/audience-repo", () => ({ listAudiences: vi.fn() }));
vi.mock("@/lib/flywheel/reconciliation-repo", () => ({ listReconciliations: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn(), setThreadTitleIfEmpty: vi.fn() }));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "test" })) }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { creditGate } from "@/lib/billing/credit-gate";
import { listAudiences } from "@/lib/audience/audience-repo";
import { listReconciliations } from "@/lib/flywheel/reconciliation-repo";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { loadMessages } from "@/lib/threads/messages";
import { POST } from "../route";

const THREAD = "t-end";
const PROFILE: ProfileData = {
  handle: "nia.makes",
  displayName: "Nia",
  bio: "",
  avatarUrl: "https://cdn.example/me.jpg",
  verified: false,
  followerCount: 48_000,
  followingCount: 10,
  heartCount: 0,
  videoCount: 40,
};
const post = (i: number): VideoData => ({
  platformVideoId: `v${i}`,
  videoUrl: `https://www.tiktok.com/@nia.makes/video/${i}`,
  caption: `meal prep day ${i}: what I cook for the week`,
  views: 10_000 + i * 1_000,
  likes: 500,
  comments: 20,
  shares: 10,
  saves: 30,
  hashtags: ["mealprep"],
  durationSeconds: 24,
  postedAt: new Date(Date.UTC(2026, 10, i + 1)),
  coverUrl: `https://cdn.example/p${i}.jpg`,
});
const POSTS = Array.from({ length: 12 }, (_, i) => post(i));

const read = async () =>
  (await POST(new Request("http://localhost/api/account-read", { method: "POST", body: JSON.stringify({ persist: true }), headers: { "Content-Type": "application/json" } }))).text();
const answers = () => db.tables.messages!.filter((r) => r.role === "assistant").map((r) => String(r.id));

let db: FakeMessagesDb;
let watch: ReturnType<typeof watchRunEnd>;

beforeEach(() => {
  vi.clearAllMocks();
  flags.newLook = true;
  db = fakeMessagesDb();
  watch = watchRunEnd(db.client, () => db.tables);
  (createServiceClient as Mock).mockReturnValue(watch.client);
  (createClient as Mock).mockResolvedValue({
    ...db.client,
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1", is_anonymous: false } }, error: null }) },
  });
  (creditGate as Mock).mockResolvedValue({ refusal: null, verdict: { tier: "pro" } });
  (listAudiences as Mock).mockResolvedValue([{ id: "aud_1", type: "personal", calibration: { handle: "nia.makes" } }]);
  (listReconciliations as Mock).mockResolvedValue([]);
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: THREAD });
  scrape.profile.mockResolvedValue(PROFILE);
  scrape.videos.mockResolvedValue(POSTS);
});

describe("new look: the read's question ends `done` after the read's row", () => {
  it("the read lands under it, then `done`", async () => {
    const raw = await read();
    expect(raw.trim().split("\n\n").at(-1)).toMatch(/^event: done\n/);
    expect(answers()).toHaveLength(1);
    expect(watch.firstDone()).toEqual({ ended: "done", answers: answers() });
    const [question] = await loadMessages(THREAD);
    expect(question!.run).toMatchObject({ skill: "account", ended: "done" });
  });

  it("the read fails to store: the question is taken back out, and no `done` is ever claimed", async () => {
    scrape.profile.mockImplementation(async () => {
      db.failOn("messages", "insert");
      return PROFILE;
    });
    await read();
    expect(db.tables.messages).toEqual([]);
    expect(watch.firstDone()).toBeUndefined();
  });

  it("a thin history: no read, the question taken back out, never `done`", async () => {
    scrape.profile.mockResolvedValue({ ...PROFILE, followerCount: 0 });
    scrape.videos.mockResolvedValue(POSTS.slice(0, 3));
    await read();
    expect(db.tables.messages).toEqual([]);
    expect(watch.firstDone()).toBeUndefined();
  });
});

describe("flag off: no run is stored, so none is ended", () => {
  it("the question and the read stored together, as before, with no run", async () => {
    flags.newLook = false;
    await read();
    const rows = await loadMessages(THREAD);
    expect(rows.map((r) => r.role)).toEqual(["user", "assistant"]);
    expect(rows[0]!.run).toBeUndefined();
    expect(watch.writes).toEqual([]);
  });
});

// src/app/api/account-read/__tests__/route-question.test.ts
/**
 * The account read's question (spec 2026-12-07 §4): new look, stored at the start, so a creator who
 * leaves mid-read comes back to its wait and its steps; taken back out, after its frame, on every exit
 * that delivers no read, so no question is ever left with no answer. Flag off, stored with the read as
 * before. The real route, the real read (`generateAccountRead`), the real recorder and message helpers;
 * the scrape (Apify), billing, the audience and reconciliation repos and the database (the in-memory
 * store) are the I/O edges.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import type { ProfileData, VideoData } from "@/lib/scraping/types";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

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

let db: FakeMessagesDb;
const THREAD = "t1";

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

const persistReq = () =>
  new Request("http://localhost/api/account-read", { method: "POST", body: JSON.stringify({ persist: true }), headers: { "Content-Type": "application/json" } });
const read = async () => (await POST(persistReq())).text();
const events = (raw: string) => raw.split("\n\n").filter(Boolean).map((f) => f.split("\n")[0]!.slice(7));
const framesOf = (raw: string, name: string) =>
  raw
    .split("\n\n")
    .filter((f) => f.startsWith(`event: ${name}\n`))
    .map((f) => JSON.parse(f.split("\n").find((l) => l.startsWith("data: "))!.slice(6)) as Record<string, unknown>);

/** The in-memory store with every `messages` delete held until `release` (a slow round trip, made visible). */
function heldDeletes(client: FakeMessagesDb["client"]) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const held = {
    asked: 0,
    release,
    client: {
      from: (table: string) => {
        const target = client.from(table) as Record<string | symbol, unknown>;
        let deleting = false;
        const proxy: Record<string | symbol, unknown> = new Proxy(target, {
          get(t, key) {
            const value = t[key];
            if (key === "then" && deleting) {
              return (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
                gate.then(() => (value as (a: unknown, b: unknown) => unknown).call(t, resolve, reject));
            }
            if (typeof value !== "function") return value;
            return (...args: unknown[]) => {
              if (key === "delete" && table === "messages") {
                deleting = true;
                held.asked += 1;
              }
              const out = (value as (...a: unknown[]) => unknown).apply(t, args);
              return out === t ? proxy : out;
            };
          },
        });
        return proxy;
      },
    },
  };
  return held;
}

beforeEach(() => {
  vi.clearAllMocks();
  flags.newLook = true;
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
  // The session client: the route reads the user through it; `loadMessages` reads the thread back through it.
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

describe("new look: the read's question is stored at the start", () => {
  it("before the scrape; its two phases are kept on it as steps; the read lands under it with the list", async () => {
    let rowsAtScrape = -1;
    scrape.profile.mockImplementation(async () => {
      rowsAtScrape = db.userRows(THREAD).length;
      return PROFILE;
    });
    const raw = await read();
    expect(rowsAtScrape).toBe(1);
    expect(events(raw)).toContain("run-step");
    expect(events(raw).at(-1)).toBe("done");
    const [question, answer, ...rest] = await loadMessages(THREAD);
    expect(rest).toEqual([]);
    expect(question!.role).toBe("user");
    expect(question!.run).toMatchObject({ skill: "account" });
    expect(question!.run!.steps.map((s) => [s.id, s.status, s.words])).toEqual([
      ["profile", "done", "Found your profile"],
      ["posts", "done", "Read your recent posts"],
    ]);
    // The read is stored under it: the run is over (live sample D1).
    expect(question!.run!.ended).toBe("done");
    expect(answer!.role).toBe("assistant");
    expect(answer!.blocks.map((b) => b.type)).toEqual(["run-header", "account-read"]);
    expect(answer!.steps!.map((s) => s.id)).toEqual(["profile", "posts"]);
    // Each phase's picture on its own step: the avatar on the profile, the covers on the posts.
    expect(answer!.steps![0]!.evidence?.items?.[0]).toMatchObject({ kind: "profile", image: PROFILE.avatarUrl });
    expect(answer!.steps![1]!.evidence?.items?.length).toBeGreaterThan(0);
  });

  it.each([
    ["a thin history", () => scrape.videos.mockResolvedValue(POSTS.slice(0, 3)), "fallback", { ...PROFILE, followerCount: 0 }],
    ["a scrape failure", () => scrape.videos.mockRejectedValue(new Error("boom")), "error", PROFILE],
  ] as const)("%s: its frame goes out, then the question is taken back out — no row is left", async (_name, arrange, frame, profile) => {
    scrape.profile.mockResolvedValue(profile);
    arrange();
    const raw = await read();
    expect(events(raw)).toContain(frame);
    expect(db.tables.messages).toEqual([]);
    // The live list shows where it stopped: the posts step crossed in the words it showed while it worked.
    expect(framesOf(raw, "run-step").at(-1)).toMatchObject({ id: "posts", status: "failed", words: "Reading your recent posts" });
  });

  it("the exit's frame reaches the creator without waiting on the take-back", async () => {
    scrape.profile.mockResolvedValue({ ...PROFILE, followerCount: 0 });
    scrape.videos.mockResolvedValue(POSTS.slice(0, 3));
    const held = heldDeletes(db.client);
    (createServiceClient as Mock).mockReturnValue(held.client);
    const reader = (await POST(persistReq())).body!.getReader();
    const decoder = new TextDecoder();
    let raw = "";
    const untilFallback = (async () => {
      while (!events(raw).includes("fallback")) {
        const { done, value } = await reader.read();
        if (done) break;
        raw += decoder.decode(value, { stream: true });
      }
    })();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const waited = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("the frame waited on the take-back")), 1_000);
    });
    await Promise.race([untilFallback, waited]).finally(() => clearTimeout(timer));
    expect(events(raw)).toContain("fallback");
    expect(db.tables.messages).toHaveLength(1); // the take-back is still out
    held.release();
    for (;;) {
      const { done } = await reader.read();
      if (done) break;
    }
    expect(held.asked).toBe(1);
    expect(db.tables.messages).toEqual([]);
  });

  it("no personal audience: nothing is stored at all", async () => {
    (listAudiences as Mock).mockResolvedValue([]);
    const raw = await read();
    expect(events(raw)).toContain("fallback");
    expect(db.tables.messages).toEqual([]);
  });

  it("the read fails to store: the question is taken back out too", async () => {
    // The question is in before the scrape; the next insert (the read's) fails.
    scrape.profile.mockImplementation(async () => {
      db.failOn("messages", "insert");
      return PROFILE;
    });
    const raw = await read();
    expect(events(raw).at(-1)).toBe("done"); // the streamed read still reaches the creator
    expect(db.tables.messages).toEqual([]);
  });

  it("the question fails to store: the read still streams, and nothing is stored", async () => {
    db.failOn("messages", "insert");
    const raw = await read();
    expect(events(raw).at(-1)).toBe("done");
    expect(db.tables.messages).toEqual([]);
  });
});

describe("flag off: exactly as before", () => {
  it("nothing is stored before the read; the question and the read are stored together, with no run and no steps", async () => {
    flags.newLook = false;
    let rowsAtScrape = -1;
    scrape.profile.mockImplementation(async () => {
      rowsAtScrape = db.userRows(THREAD).length;
      return PROFILE;
    });
    await read();
    expect(rowsAtScrape).toBe(0);
    const rows = await loadMessages(THREAD);
    expect(rows.map((r) => r.role)).toEqual(["user", "assistant"]);
    expect(rows[0]!.run).toBeUndefined();
    expect(rows[1]!.steps).toBeUndefined();
  });

  it("a thin history stores nothing, as before", async () => {
    flags.newLook = false;
    scrape.profile.mockResolvedValue({ ...PROFILE, followerCount: 0 });
    scrape.videos.mockResolvedValue(POSTS.slice(0, 3));
    await read();
    expect(db.tables.messages).toEqual([]);
  });
});

/** @vitest-environment node */
/**
 * POST /api/account-stats/refresh (plan 2026-12-11-home-stats-line, Task B2): stale figures are read again at most once
 * a day per account. Real: the route, `resolveCurrentAccount`, `readAccountStats`, the snapshot and account
 * repositories, `persistAccountAvatar`, the rehost core, the attempt mark (`claimRefreshAttempt`) and the app's Upstash
 * client factory (`upstashRedis`). Stood in for, at the I/O edges only: the Supabase session client
 * (`src/test/fake-db.ts`, with its auth call), the service client's Storage, the Upstash SDK (an in-memory store that
 * keeps SET's NX rule), the scraping provider (no Apify call is ever made here) and `fetch` (the picture's download).
 * Ids and handles are made up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ProfileData } from "@/lib/scraping/types";
import { fakeDb, type FakeDb, type Row } from "@/test/fake-db";

const h = vi.hoisted(() => ({
  db: null as unknown,
  scrapes: [] as string[],
  profile: null as unknown,
  scrapeError: null as unknown,
  uploads: [] as string[],
  // The Upstash store: key → expiry in seconds; every SET as it was sent.
  redis: new Map<string, number>(),
  sets: [] as Array<{ key: string; opts: unknown }>,
  redisDown: false,
  scrapeGate: null as Promise<void> | null,
  /** How many marks the store held at each scrape. */
  marksAtScrape: [] as number[],
}));

vi.mock("@upstash/redis", () => ({
  Redis: class {
    async set(key: string, _value: string, opts: { nx?: boolean; ex?: number }) {
      h.sets.push({ key, opts });
      if (h.redisDown) throw new Error("fetch failed: upstash unreachable");
      if (opts.nx && h.redis.has(key)) return null;
      h.redis.set(key, opts.ex ?? 0);
      return "OK";
    }
  },
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => h.db }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string) => {
          h.uploads.push(`${bucket}/${path}`);
          return { data: { path }, error: null };
        },
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://proj.supabase.co/storage/v1/object/public/${bucket}/${path}` } }),
      }),
    },
  }),
}));
vi.mock("@/lib/scraping/apify-provider", () => {
  const read = (platform: string) =>
    async function (this: unknown, handle: string) {
      h.scrapes.push(`${platform}:${handle}`);
      h.marksAtScrape.push(h.redis.size);
      if (h.scrapeGate) await h.scrapeGate;
      if (h.scrapeError) throw h.scrapeError;
      return h.profile;
    };
  class ApifyScrapingProvider {
    scrapeProfile = read("tiktok");
    scrapeInstagramProfile = read("instagram");
    scrapeYouTubeChannel = read("youtube");
    async scrapeVideos() {
      h.scrapes.push("videos");
      return [];
    }
  }
  return { ApifyScrapingProvider };
});

import { POST } from "../route";

const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MINE = "11111111-1111-4111-8111-111111111111";
const THEIRS = "99999999-9999-4999-8999-999999999999";
const PICTURE = "https://p16-sign-va.tiktokcdn.com/tos-maliva-avt-0068/abc~tplv-tiktokx-cropcenter:100:100.jpeg?x-expires=1765000000";

const DAY = 86_400_000;
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);

const account = (id: string, over: Row = {}): Row => ({
  id,
  user_id: ME,
  platform: "tiktok",
  handle: "nia.tests",
  display_name: null,
  avatar_url: "https://proj.supabase.co/storage/v1/object/public/avatars/account/tiktok/nia.tests.jpg",
  is_primary: true,
  connection_method: "scrape",
  last_synced_at: new Date(Date.now() - 3 * DAY).toISOString(),
  created_at: "2026-11-01T10:00:00.000Z",
  ...over,
});

const snapshot = (accountId: string, date: string, followers: number, userId = ME): Row => ({
  account_id: accountId,
  user_id: userId,
  snapshot_date: date,
  follower_count: followers,
  following_count: 10,
  heart_count: 500,
  video_count: 40,
  recent_views: null,
});

const profile = (over: Partial<ProfileData> = {}): ProfileData => ({
  handle: "nia.tests",
  displayName: "Nia Tests",
  bio: "",
  avatarUrl: PICTURE,
  verified: false,
  followerCount: 13_100,
  followingCount: 12,
  heartCount: 640,
  videoCount: 42,
  ...over,
});

function session(userId: string | null, tables: Record<string, Row[]>, opts: { failOn?: Record<string, { message: string }> } = {}): FakeDb {
  const db = fakeDb(tables, {
    auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null }, error: null }) },
    failOn: opts.failOn,
  });
  h.db = db.client;
  return db;
}

/** A stale TikTok account of mine (newest snapshot 3 days old, read 3 days ago), and another creator's beside it. */
const staleTables = (over: Row = {}): Record<string, Row[]> => ({
  connected_accounts: [account(MINE, over), account(THEIRS, { user_id: OTHER, handle: "someone.else" })],
  account_snapshots: [snapshot(MINE, daysAgo(3), 12_400), snapshot(THEIRS, daysAgo(9), 50, OTHER)],
  account_posts: [{ account_id: MINE, user_id: ME, post_id: "p1", posted_at: "2026-12-01T10:00:00.000Z", views: 38_000, likes: 2_000, comments: 318, shares: 0 }],
});

const post = (init: RequestInit = {}) =>
  POST(
    new Request("http://localhost/api/account-stats/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      ...init,
    }),
  );

const snapshotsOf = (db: FakeDb, accountId: string) => db.rows("account_snapshots").filter((r) => r.account_id === accountId);
const writes = (db: FakeDb) => db.calls.filter((c) => c.op !== "select");

let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://upstash.test");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
  h.redis = new Map();
  h.sets = [];
  h.redisDown = false;
  h.scrapeGate = null;
  h.marksAtScrape = [];
  h.scrapes = [];
  h.uploads = [];
  h.profile = profile();
  h.scrapeError = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), { status: 200, headers: { "content-type": "image/jpeg" } })),
  );
  logged = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/account-stats/refresh", () => {
  it("401 signed out, before anything else: no table read, no scrape", async () => {
    const db = session(null, staleTables());
    const res = await post();
    expect(res.status).toBe(401);
    expect(db.calls).toHaveLength(0);
    expect(h.scrapes).toEqual([]);
  });

  it("415 without a JSON body type, 403 from another origin (it spends a scrape): no scrape", async () => {
    session(ME, staleTables());
    expect((await post({ headers: { "Content-Type": "text/plain" } })).status).toBe(415);
    expect((await post({ headers: { "Content-Type": "application/json", Origin: "https://evil.example" } })).status).toBe(403);
    expect(h.scrapes).toEqual([]);
  });

  it("204 with no connected account", async () => {
    session(ME, { connected_accounts: [] });
    const res = await post();
    expect(res.status).toBe(204);
    expect(h.scrapes).toEqual([]);
  });

  it("refuses when today's snapshot is there: fresh, no scrape, nothing written", async () => {
    const tables = staleTables({ last_synced_at: null });
    tables.account_snapshots!.push(snapshot(MINE, today(), 12_500));
    const db = session(ME, tables);
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ refreshed: false, reason: "fresh" });
    expect(h.scrapes).toEqual([]);
    expect(writes(db)).toEqual([]);
  });

  it("refuses when an attempt on this account was marked in the last 24 hours: fresh, no scrape, nothing written", async () => {
    h.redis.set(`account-stats:refresh:${MINE}`, 86_400);
    const db = session(ME, staleTables());
    expect(await (await post()).json()).toEqual({ refreshed: false, reason: "fresh" });
    expect(h.scrapes).toEqual([]);
    expect(writes(db)).toEqual([]);
  });

  it("marks the attempt BEFORE the scrape, once a day per account: SET NX with a 24 h expiry", async () => {
    session(ME, staleTables());
    await post();
    expect(h.marksAtScrape).toEqual([1]);
    expect(h.sets).toEqual([{ key: `account-stats:refresh:${MINE}`, opts: { nx: true, ex: 86_400 } }]);
  });

  it("a failed attempt still counts: the next call within the day is refused without a scrape", async () => {
    h.scrapeError = new Error("Actor run did not succeed (status: FAILED)");
    session(ME, staleTables());
    expect(await (await post()).json()).toEqual({ refreshed: false, reason: "failed" });
    h.scrapeError = null;
    expect(await (await post()).json()).toEqual({ refreshed: false, reason: "fresh" });
    expect(h.scrapes).toEqual(["tiktok:nia.tests"]);
  });

  it("two calls at once (two tabs): one scrape", async () => {
    let release!: () => void;
    h.scrapeGate = new Promise<void>((resolve) => (release = resolve));
    session(ME, staleTables());
    const both = Promise.all([post(), post()]);
    await vi.waitFor(() => expect(h.scrapes).toHaveLength(1));
    release();
    const bodies = await Promise.all((await both).map((res) => res.json()));
    expect(bodies.map((b: { refreshed: boolean; reason?: string }) => b.reason ?? "refreshed").sort()).toEqual(["fresh", "refreshed"]);
    expect(h.scrapes).toEqual(["tiktok:nia.tests"]);
  });

  it("the store unreachable: fail open, the account is read (today's snapshot still holds the line)", async () => {
    h.redisDown = true;
    const db = session(ME, staleTables());
    expect((await (await post()).json()).refreshed).toBe(true);
    expect(h.scrapes).toEqual(["tiktok:nia.tests"]);
    expect(snapshotsOf(db, MINE).some((r) => r.snapshot_date === today())).toBe(true);
  });

  it("stale: one profile scrape, today's snapshot written, the fresh figures back; last_synced_at untouched", async () => {
    const db = session(ME, staleTables());
    const synced = db.rows("connected_accounts").find((r) => r.id === MINE)!.last_synced_at;
    const res = await post();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { refreshed: boolean; stats: Record<string, unknown> };

    // One light scrape, of my account, and no video scrape.
    expect(h.scrapes).toEqual(["tiktok:nia.tests"]);
    // Today's snapshot, as the connect route writes it.
    expect(snapshotsOf(db, MINE).find((r) => r.snapshot_date === today())).toMatchObject({
      user_id: ME,
      platform: "tiktok",
      handle: "nia.tests",
      follower_count: 13_100,
      following_count: 12,
      heart_count: 640,
      video_count: 42,
      recent_views: null,
    });
    // A profile-only read is not a full sync: last_synced_at stays as it was.
    expect(db.rows("connected_accounts").find((r) => r.id === MINE)!.last_synced_at).toBe(synced);
    expect(writes(db).filter((c) => c.table === "connected_accounts")).toEqual([]);
    // The picture was there already: not fetched again.
    expect(fetch).not.toHaveBeenCalled();
    expect(h.uploads).toEqual([]);

    expect(body.refreshed).toBe(true);
    expect(body.stats).toMatchObject({ accountId: MINE, followers: 13_100, avgViews: 38_000, countedOn: today(), stale: false });

    // A second call the same day is refused, without a scrape (today's snapshot; the mark too).
    h.redis.clear();
    expect(await (await post()).json()).toEqual({ refreshed: false, reason: "fresh" });
    expect(h.scrapes).toEqual(["tiktok:nia.tests"]);
  });

  it("Instagram and YouTube use their own light scrapes; YouTube's channel views are kept", async () => {
    const ig = session(ME, staleTables({ platform: "instagram", handle: "nia.cooks" }));
    h.profile = profile({ handle: "nia.cooks", heartCount: 0 });
    expect((await (await post()).json()).refreshed).toBe(true);
    expect(h.scrapes).toEqual(["instagram:nia.cooks"]);
    expect(snapshotsOf(ig, MINE).find((r) => r.snapshot_date === today())).toMatchObject({ platform: "instagram", recent_views: null });

    h.scrapes = [];
    h.redis.clear(); // the same account id: its mark from the Instagram call
    const yt = session(ME, staleTables({ platform: "youtube", handle: "niatests" }));
    h.profile = profile({ handle: "niatests", heartCount: 0, viewCount: 9_800_000 });
    expect((await (await post()).json()).stats).toMatchObject({ platform: "youtube", followers: 13_100 });
    expect(h.scrapes).toEqual(["youtube:niatests"]);
    expect(snapshotsOf(yt, MINE).find((r) => r.snapshot_date === today())).toMatchObject({ recent_views: 9_800_000 });
  });

  it("an account with no picture gets it, rehosted to our bucket (never the CDN's address)", async () => {
    const db = session(ME, staleTables({ avatar_url: null }));
    expect((await (await post()).json()).refreshed).toBe(true);
    expect(fetch).toHaveBeenCalledWith(PICTURE, expect.anything());
    expect(h.uploads).toEqual(["avatars/account/tiktok/nia.tests.jpg"]);
    expect(db.rows("connected_accounts").find((r) => r.id === MINE)!.avatar_url).toBe(
      "https://proj.supabase.co/storage/v1/object/public/avatars/account/tiktok/nia.tests.jpg",
    );
  });

  it("a failed scrape: 200 failed, logged, no snapshot, last_synced_at untouched", async () => {
    h.scrapeError = Object.assign(new Error("Monthly usage hard limit exceeded"), { name: "ApifyApiError", statusCode: 403 });
    const db = session(ME, staleTables());
    const synced = db.rows("connected_accounts").find((r) => r.id === MINE)!.last_synced_at;
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ refreshed: false, reason: "failed" });
    expect(h.scrapes).toEqual(["tiktok:nia.tests"]);
    expect(snapshotsOf(db, MINE).map((r) => r.snapshot_date)).toEqual([daysAgo(3)]);
    expect(db.rows("connected_accounts").find((r) => r.id === MINE)!.last_synced_at).toBe(synced);
    expect(String(logged.mock.calls.flat())).toContain("Monthly usage hard limit exceeded");
  });

  it("a scrape that finds no profile, or a snapshot write that does not land, is failed too", async () => {
    h.profile = { ...profile(), handle: "" };
    session(ME, staleTables());
    expect(await (await post()).json()).toEqual({ refreshed: false, reason: "failed" });

    h.profile = profile();
    h.redis.clear();
    const db = session(ME, staleTables(), { failOn: { account_snapshots: { message: "connection reset by peer" } } });
    const synced = db.rows("connected_accounts").find((r) => r.id === MINE)!.last_synced_at;
    expect(await (await post()).json()).toEqual({ refreshed: false, reason: "failed" });
    expect(db.rows("connected_accounts").find((r) => r.id === MINE)!.last_synced_at).toBe(synced);
  });

  it("only the session user's current account is ever read or written, whatever the body names", async () => {
    const db = session(ME, staleTables());
    const theirsBefore = JSON.stringify([db.rows("connected_accounts").find((r) => r.id === THEIRS), snapshotsOf(db, THEIRS)]);
    await post({ body: JSON.stringify({ accountId: THEIRS, handle: "someone.else", userId: OTHER }) });
    expect(h.scrapes).toEqual(["tiktok:nia.tests"]);
    expect(JSON.stringify([db.rows("connected_accounts").find((r) => r.id === THEIRS), snapshotsOf(db, THEIRS)])).toBe(theirsBefore);
    expect(writes(db).map((c) => c.table)).toEqual(["account_snapshots"]);
    expect(writes(db)[0]!.values).toMatchObject({ account_id: MINE, user_id: ME });
    expect(h.sets.map((s) => s.key)).toEqual([`account-stats:refresh:${MINE}`]);
  });
});

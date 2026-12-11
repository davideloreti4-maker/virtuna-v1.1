/**
 * readAccountStats: the figures of Home's stats line for the current account. Real: the reader,
 * `resolveCurrentAccount`, `listConnectedAccounts` and `getAccountSnapshots`. Stood in for: the Supabase client
 * (`src/test/fake-db.ts`, an in-memory PostgREST). The stand-in has no row-level security, so another creator's
 * rows sit in the same tables to prove the reads also filter by hand. Ids and handles are made up.
 */
import { describe, expect, it } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";
import { STATS_POSTS, isStale, postFigures, readAccountStats } from "../account-stats";

const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PRIMARY = "11111111-1111-4111-8111-111111111111"; // TikTok, primary
const SECOND = "22222222-2222-4222-8222-222222222222"; // Instagram, older
const PERSONAL = "a0000000-0000-4000-8000-000000000001"; // built from SECOND
const TARGET = "a0000000-0000-4000-8000-000000000002"; // no source account

const NOW = new Date("2026-12-11T15:00:00Z");

const account = (id: string, over: Row = {}): Row => ({
  id,
  user_id: ME,
  platform: "tiktok",
  handle: `h-${id.slice(0, 4)}`,
  display_name: null,
  avatar_url: null,
  is_primary: false,
  connection_method: "scrape",
  last_synced_at: null,
  created_at: "2026-11-01T10:00:00.000Z",
  ...over,
});

const accounts = (): Row[] => [
  account(SECOND, { platform: "instagram", handle: "nia.cooks", created_at: "2026-10-01T10:00:00.000Z" }),
  account(PRIMARY, { handle: "nia.tests", is_primary: true }),
];

const audiences = (): Row[] => [
  { id: PERSONAL, user_id: ME, type: "personal", source_account_id: SECOND },
  { id: TARGET, user_id: ME, type: "target", source_account_id: null },
];

const settings = (lastAudienceId: string | null): Row[] => [{ user_id: ME, last_audience_id: lastAudienceId }];

const snapshot = (accountId: string, date: string, followers: number): Row => ({
  account_id: accountId,
  user_id: ME,
  snapshot_date: date,
  follower_count: followers,
  heart_count: 0,
  video_count: 0,
  recent_views: null,
});

let seq = 0;
const post = (accountId: string, postedAt: string | null, n: { views: number; likes?: number; comments?: number; shares?: number | null }, over: Row = {}): Row => ({
  account_id: accountId,
  user_id: ME,
  post_id: `p-${++seq}`,
  posted_at: postedAt,
  views: n.views,
  likes: n.likes ?? 0,
  comments: n.comments ?? 0,
  shares: n.shares === undefined ? 0 : n.shares,
  ...over,
});

/** A day of December 2026, at noon UTC. */
const dec = (d: number) => `2026-12-${String(d).padStart(2, "0")}T12:00:00.000Z`;

describe("readAccountStats", () => {
  it("a personal audience on the Instagram account: its newest snapshot, its posts; Instagram's null shares count 0", async () => {
    const db = fakeDb({
      user_settings: settings(PERSONAL),
      audiences: audiences(),
      connected_accounts: accounts(),
      account_snapshots: [
        snapshot(SECOND, "2026-12-07", 12_000),
        snapshot(SECOND, "2026-12-10", 12_400), // the newest
        snapshot(PRIMARY, "2026-12-11", 999_999), // the other account's
      ],
      account_posts: [
        post(SECOND, dec(9), { views: 30_000, likes: 1_500, comments: 300, shares: null }),
        post(SECOND, dec(8), { views: 50_000, likes: 2_000, comments: 200, shares: null }),
        post(PRIMARY, dec(10), { views: 9_000_000, likes: 1, comments: 1, shares: 1 }), // the other account's
      ],
    });

    expect(await readAccountStats(db.client, ME, NOW)).toEqual({
      accountId: SECOND,
      platform: "instagram",
      handle: "nia.cooks",
      followers: 12_400,
      avgViews: 40_000,
      // (1500 + 300 + 2000 + 200) / 80000: totals over totals, not the mean of each post's rate (5.25%).
      engagement: 4_000 / 80_000,
      countedOn: "2026-12-10",
      stale: true, // yesterday's (NOW is 12-11): Home asks for a refresh
    });
  });

  it("a target audience: the main account's figures, TikTok's shares counted", async () => {
    const db = fakeDb({
      user_settings: settings(TARGET),
      audiences: audiences(),
      connected_accounts: accounts(),
      account_snapshots: [snapshot(PRIMARY, "2026-12-11", 146_300_000), snapshot(SECOND, "2026-12-11", 12_400)],
      account_posts: [
        post(PRIMARY, dec(10), { views: 2_000_000, likes: 90_000, comments: 4_000, shares: 6_000 }),
        post(SECOND, dec(10), { views: 10, likes: 10, comments: 10, shares: null }),
      ],
    });

    expect(await readAccountStats(db.client, ME, NOW)).toMatchObject({
      accountId: PRIMARY,
      platform: "tiktok",
      handle: "nia.tests",
      followers: 146_300_000,
      avgViews: 2_000_000,
      engagement: 100_000 / 2_000_000,
    });
  });

  it("no snapshot of the current account yet: null (no line), even with posts", async () => {
    const db = fakeDb({
      user_settings: settings(TARGET),
      audiences: audiences(),
      connected_accounts: accounts(),
      account_snapshots: [snapshot(SECOND, "2026-12-11", 12_400)], // the other account only
      account_posts: [post(PRIMARY, dec(10), { views: 1_000, likes: 50 })],
    });
    expect(await readAccountStats(db.client, ME, NOW)).toBeNull();
  });

  it("no connected account: null, and no snapshot or post is read", async () => {
    const db = fakeDb({ user_settings: settings(null), audiences: audiences(), connected_accounts: [] });
    expect(await readAccountStats(db.client, ME, NOW)).toBeNull();
    expect(db.calls.some((c) => c.table === "account_snapshots" || c.table === "account_posts")).toBe(false);
  });

  it("posts with no views are not counted, and only the newest 12 with views are", async () => {
    const withViews = Array.from({ length: 14 }, (_, i) =>
      // Dec 1..14; the two oldest carry views far off the rest, so counting them would move the mean.
      post(PRIMARY, dec(i + 1), i < 2 ? { views: 1_000_000, likes: 0 } : { views: 1_000, likes: 100 }),
    );
    const db = fakeDb({
      user_settings: settings(null),
      audiences: audiences(),
      connected_accounts: accounts(),
      account_snapshots: [snapshot(PRIMARY, "2026-12-11", 5_000)],
      account_posts: [
        ...withViews,
        post(PRIMARY, dec(20), { views: 0, likes: 40 }), // newest, no views yet (a photo post, a fresh upload)
        post(PRIMARY, dec(21), { views: 0, likes: 0 }),
        post(PRIMARY, null, { views: 1_000_000, likes: 0 }), // no date: after every dated post, so not counted
      ],
    });

    const stats = await readAccountStats(db.client, ME, NOW);
    expect(STATS_POSTS).toBe(12);
    expect(stats?.avgViews).toBe(1_000);
    expect(stats?.engagement).toBeCloseTo(0.1, 10);
  });

  it("no post with views: followers alone, avg views and engagement null", async () => {
    const db = fakeDb({
      user_settings: settings(null),
      audiences: audiences(),
      connected_accounts: accounts(),
      account_snapshots: [snapshot(PRIMARY, "2026-12-11", 820)],
      account_posts: [post(PRIMARY, dec(10), { views: 0, likes: 3 })],
    });
    expect(await readAccountStats(db.client, ME, NOW)).toMatchObject({ followers: 820, avgViews: null, engagement: null });
  });

  it("the posts read fails: followers alone; the snapshots read fails: null", async () => {
    const seed = () => ({
      user_settings: settings(null),
      audiences: audiences(),
      connected_accounts: accounts(),
      account_snapshots: [snapshot(PRIMARY, "2026-12-11", 820)],
      account_posts: [post(PRIMARY, dec(10), { views: 100, likes: 3 })],
    });
    const postsDown = fakeDb(seed(), { failOn: { account_posts: { message: "connection reset by peer" } } });
    expect(await readAccountStats(postsDown.client, ME, NOW)).toMatchObject({ followers: 820, avgViews: null, engagement: null });

    const snapshotsDown = fakeDb(seed(), { failOn: { account_snapshots: { message: "connection reset by peer" } } });
    expect(await readAccountStats(snapshotsDown.client, ME, NOW)).toBeNull();
  });

  it("never counts another creator's posts filed under the same account id", async () => {
    const db = fakeDb({
      user_settings: settings(null),
      audiences: audiences(),
      connected_accounts: accounts(),
      account_snapshots: [snapshot(PRIMARY, "2026-12-11", 820)],
      account_posts: [
        post(PRIMARY, dec(10), { views: 100, likes: 10 }),
        post(PRIMARY, dec(11), { views: 900_000, likes: 0 }, { user_id: OTHER }),
      ],
    });
    expect(await readAccountStats(db.client, ME, NOW)).toMatchObject({ avgViews: 100, engagement: 0.1 });
    const postsCall = db.calls.find((c) => c.table === "account_posts");
    expect(postsCall?.filters).toEqual(expect.arrayContaining(["eq:account_id", "eq:user_id", "gt:views"]));
  });

  it("stale: a snapshot from before today (UTC); yesterday's is stale", async () => {
    const at = (date: string) =>
      readAccountStats(
        fakeDb({
          user_settings: settings(null),
          audiences: audiences(),
          connected_accounts: accounts(),
          account_snapshots: [snapshot(PRIMARY, date, 820)],
        }).client,
        ME,
        NOW,
      );
    expect((await at("2026-12-11"))?.stale).toBe(false);
    expect((await at("2026-12-10"))?.stale).toBe(true);
    expect((await at("2026-12-09"))?.stale).toBe(true);
    expect((await at("2026-08-14"))?.stale).toBe(true);
  });
});

describe("postFigures and isStale", () => {
  it("postFigures: no posts, or none with views, is null; shares null count 0", () => {
    expect(postFigures([])).toEqual({ avgViews: null, engagement: null });
    expect(postFigures([{ views: 0, likes: 5, comments: 0, shares: 0 }])).toEqual({ avgViews: null, engagement: null });
    expect(postFigures([{ views: 200, likes: 10, comments: 5, shares: null }, { views: 101, likes: 0, comments: 0, shares: 5 }])).toEqual({
      avgViews: 151, // 150.5, rounded
      engagement: 20 / 301,
    });
  });

  it("isStale: the day boundary in UTC, and an unreadable date is stale", () => {
    expect(isStale("2026-12-10", new Date("2026-12-10T23:59:59Z"))).toBe(false);
    expect(isStale("2026-12-10", new Date("2026-12-11T00:00:00Z"))).toBe(true);
    // Late evening west of UTC is already the next UTC day.
    expect(isStale("2026-12-10", new Date("2026-12-10T20:00:00-05:00"))).toBe(true);
    expect(isStale("not a date", NOW)).toBe(true);
  });
});

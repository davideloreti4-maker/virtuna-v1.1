/**
 * getLatestPost (spec 2026-12-07 §2-B): the newest unpinned post of the user's connected account of a platform,
 * as a link the funnel can test. Real: `getLatestPost` and its link rule. Stood in for: the database, by a small
 * in-memory PostgREST (`./fake-postgrest`) that keeps PostgREST's ordering rules and refuses unknown columns.
 * Ids, handles and times are made up; the Instagram shortcodes are real reels from the probe
 * (`docs/superpowers/specs/2026-12-07-instagram-parity-probe.json`).
 */
import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getLatestPost, postUrlOf } from "../latest-post";
import { fakePostgrest, type Row } from "./fake-postgrest";

const ME = "user-1";
const IG: Row = {
  id: "acct-ig", user_id: ME, platform: "instagram", handle: "zachking", is_primary: false,
  created_at: "2026-12-07T09:00:00+00:00", last_synced_at: "2026-12-07T09:02:00+00:00",
};
const TT: Row = {
  id: "acct-tt", user_id: ME, platform: "tiktok", handle: "nia.tests", is_primary: true,
  created_at: "2026-08-01T09:00:00+00:00", last_synced_at: "2026-12-06T09:00:00+00:00",
};
const COVER = (id: string) => `https://proj.supabase.co/storage/v1/object/public/covers/account/instagram/${id}.jpg`;

function post(account: Row, postId: string, postedAt: string | null, extra: Row = {}): Row {
  return {
    id: `${String(account.id)}:${postId}`,
    account_id: account.id,
    user_id: account.user_id,
    platform: account.platform,
    handle: account.handle,
    post_id: postId,
    posted_at: postedAt,
    is_pinned: false,
    cover_url: null,
    ...extra,
  };
}

const dbOf = (tables: Record<string, Row[]>, opts?: { failOn?: string }) =>
  fakePostgrest(tables, opts) as unknown as SupabaseClient;

describe("getLatestPost — Instagram", () => {
  it("the newest UNPINNED reel with a post time, as its reel link, with our cover and its post time", async () => {
    const supabase = dbOf({
      connected_accounts: [IG],
      account_posts: [
        post(IG, "DXYSzTsEhzM", "2026-12-05T08:00:00+00:00", { is_pinned: true }), // pinned: on top whatever its date
        post(IG, "Dgh9RgKBJN2", "2026-12-04T14:50:41+00:00", { cover_url: COVER("Dgh9RgKBJN2") }),
        post(IG, "Dgcxpt0BzzT", "2026-12-02T14:33:17+00:00"),
        post(IG, "DgNoTime000", null), // a descending order would put this first
      ],
    });

    expect(await getLatestPost(supabase, ME, "instagram")).toEqual({
      url: "https://www.instagram.com/reel/Dgh9RgKBJN2/",
      coverUrl: COVER("Dgh9RgKBJN2"),
      postedAt: "2026-12-04T14:50:41.000Z",
      views: 0,
    });
  });

  it("only that platform's account: a newer TikTok post never answers for Instagram", async () => {
    const supabase = dbOf({
      connected_accounts: [IG, TT],
      account_posts: [
        post(TT, "7391234567890123456", "2026-12-06T20:00:00+00:00"),
        post(IG, "Dgcxpt0BzzT", "2026-12-02T14:33:17+00:00"),
      ],
    });
    expect((await getLatestPost(supabase, ME, "instagram"))?.url).toBe("https://www.instagram.com/reel/Dgcxpt0BzzT/");
  });

  it("only the user's own: another user's newer reel is never theirs", async () => {
    const theirs: Row = { ...IG, id: "acct-other", user_id: "user-2", last_synced_at: "2026-12-07T10:00:00+00:00" };
    const supabase = dbOf({
      connected_accounts: [IG, theirs],
      account_posts: [post(theirs, "DgTheirs001", "2026-12-06T20:00:00+00:00"), post(IG, "Dgh9RgKBJN2", "2026-12-04T14:50:41+00:00")],
    });
    expect((await getLatestPost(supabase, ME, "instagram"))?.url).toBe("https://www.instagram.com/reel/Dgh9RgKBJN2/");
  });

  it("of two Instagram accounts, the one synced last; one never synced loses", async () => {
    const older: Row = { ...IG, id: "acct-ig-old", handle: "nia.old", created_at: "2026-09-01T00:00:00+00:00", last_synced_at: "2026-11-01T00:00:00+00:00" };
    const never: Row = { ...IG, id: "acct-ig-never", handle: "nia.never", created_at: "2026-12-07T10:00:00+00:00", last_synced_at: null };
    const supabase = dbOf({
      connected_accounts: [older, never, IG],
      account_posts: [
        post(older, "DgOlder0001", "2026-12-06T23:00:00+00:00"),
        post(never, "DgNever0001", "2026-12-06T23:30:00+00:00"),
        post(IG, "Dgh9RgKBJN2", "2026-12-04T14:50:41+00:00"),
      ],
    });
    expect((await getLatestPost(supabase, ME, "instagram"))?.url).toBe("https://www.instagram.com/reel/Dgh9RgKBJN2/");
  });
});

describe("getLatestPost — TikTok", () => {
  it("the video link on the account's handle", async () => {
    const supabase = dbOf({
      connected_accounts: [TT],
      account_posts: [post(TT, "7391234567890123456", "2026-12-06T20:00:00+00:00")],
    });
    expect(await getLatestPost(supabase, ME, "tiktok")).toEqual({
      url: "https://www.tiktok.com/@nia.tests/video/7391234567890123456",
      coverUrl: null,
      postedAt: "2026-12-06T20:00:00.000Z",
      views: 0,
    });
  });
});

describe("getLatestPost — nothing to test", () => {
  it.each([
    ["no account of that platform", { connected_accounts: [TT], account_posts: [post(TT, "7391234567890123456", "2026-12-06T20:00:00+00:00")] }],
    ["only pinned posts", { connected_accounts: [IG], account_posts: [post(IG, "DXYSzTsEhzM", "2026-04-21T04:03:23+00:00", { is_pinned: true })] }],
    ["no post time", { connected_accounts: [IG], account_posts: [post(IG, "DgNoTime000", null)] }],
    ["no posts at all", { connected_accounts: [IG], account_posts: [] }],
    ["a post id that is not a shortcode", { connected_accounts: [IG], account_posts: [post(IG, "../evil", "2026-12-04T14:50:41+00:00")] }],
  ])("%s → null", async (_case, tables) => {
    expect(await getLatestPost(dbOf(tables as Record<string, Row[]>), ME, "instagram")).toBeNull();
  });

  it("a database error throws (the route answers 500, never 'no posts')", async () => {
    await expect(
      getLatestPost(dbOf({ connected_accounts: [IG], account_posts: [] }, { failOn: "account_posts" }), ME, "instagram"),
    ).rejects.toThrow(/account_posts read failed/);
  });
});

describe("postUrlOf", () => {
  it.each([
    ["instagram", "zachking", "Dgh9RgKBJN2", "https://www.instagram.com/reel/Dgh9RgKBJN2/"],
    ["tiktok", "nia.tests", "7391234567890123456", "https://www.tiktok.com/@nia.tests/video/7391234567890123456"],
    ["instagram", "zachking", "../evil", null],
    ["instagram", "zachking", "", null],
    ["tiktok", "nia.tests", "abc", null],
    ["tiktok", "Bad Handle", "7391234567890123456", null],
  ] as const)("%s %s %s → %s", (platform, handle, postId, url) => {
    expect(postUrlOf(platform, handle, postId)).toBe(url);
  });
});

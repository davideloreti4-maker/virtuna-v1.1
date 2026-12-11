/** @vitest-environment node */
/**
 * GET /api/account-posts/latest (spec 2026-12-07 §2-B, the funnel's "latest post"). Real: the route and
 * `getLatestPost`. Stood in for: the Supabase session client (`createClient`), with the in-memory PostgREST of the
 * account-metrics tests behind it.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { fakePostgrest, type Row } from "@/lib/account-metrics/__tests__/fake-postgrest";

import { GET } from "../route";

const mockCreateClient = createClient as unknown as ReturnType<typeof vi.fn>;
const ME = "user-1";
const IG: Row = {
  id: "acct-ig", user_id: ME, platform: "instagram", handle: "zachking", is_primary: true,
  created_at: "2026-12-07T09:00:00+00:00", last_synced_at: "2026-12-07T09:02:00+00:00",
};
const REEL: Row = {
  id: "p-1", account_id: "acct-ig", user_id: ME, platform: "instagram", handle: "zachking", post_id: "Dgh9RgKBJN2",
  posted_at: "2026-12-04T14:50:41+00:00", is_pinned: false,
  cover_url: "https://proj.supabase.co/storage/v1/object/public/covers/account/instagram/Dgh9RgKBJN2.jpg",
};

let db: ReturnType<typeof fakePostgrest>;

function session(userId: string | null, tables: Record<string, Row[]>, opts?: { failOn?: string }) {
  db = fakePostgrest(tables, opts);
  mockCreateClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null }, error: null }) },
    from: db.from,
  });
}

const get = (query: string) => GET(new Request(`http://localhost/api/account-posts/latest${query}`));

describe("GET /api/account-posts/latest", () => {
  it("200: the newest unpinned reel of the caller's Instagram account, never cached", async () => {
    session(ME, { connected_accounts: [IG], account_posts: [REEL] });
    const res = await get("?platform=instagram");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      url: "https://www.instagram.com/reel/Dgh9RgKBJN2/",
      coverUrl: REEL.cover_url,
      postedAt: "2026-12-04T14:50:41.000Z",
      views: 0,
    });
  });

  it("404 no_posts: nothing to test on that platform", async () => {
    session(ME, { connected_accounts: [IG], account_posts: [REEL] });
    const res = await get("?platform=tiktok");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "no_posts" });
  });

  it.each(["?platform=youtube", "?platform=TikTok", "?platform=", ""])("400 invalid_platform for %j", async (query) => {
    session(ME, { connected_accounts: [IG], account_posts: [REEL] });
    const res = await get(query);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_platform" });
    expect(db.queries).toHaveLength(0);
  });

  it("401 signed out, before anything else: no table is read", async () => {
    session(null, { connected_accounts: [IG], account_posts: [REEL] });
    const res = await get("?platform=youtube");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
    expect(db.queries).toHaveLength(0);
  });

  it("500 on a database error, whose text never reaches the caller", async () => {
    session(ME, { connected_accounts: [IG], account_posts: [REEL] }, { failOn: "account_posts" });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await get("?platform=instagram");
    expect(logged).toHaveBeenCalledWith("[account-posts/latest] read failed:", "account_posts read failed: connection reset by peer");
    logged.mockRestore();
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ error: "server_error" });
    expect(JSON.stringify(body)).not.toContain("connection reset");
  });
});

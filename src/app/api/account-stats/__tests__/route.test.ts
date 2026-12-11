/** @vitest-environment node */
/**
 * GET /api/account-stats (plan 2026-12-11-home-stats-line, Task A1). Real: the route, `readAccountStats`,
 * `resolveCurrentAccount` and the repositories. Stood in for: the Supabase session client (`createClient`), the
 * in-memory PostgREST of `src/test/fake-db.ts` with its auth call. Ids and handles are made up.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { fakeDb, type FakeDb, type Row } from "@/test/fake-db";

import { GET } from "../route";

const mockCreateClient = createClient as unknown as ReturnType<typeof vi.fn>;
const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACCOUNT = "11111111-1111-4111-8111-111111111111";

const TABLES = (): Record<string, Row[]> => ({
  connected_accounts: [
    {
      id: ACCOUNT, user_id: ME, platform: "youtube", handle: "nia.tests", display_name: null, avatar_url: null,
      is_primary: true, connection_method: "scrape", last_synced_at: null, created_at: "2026-11-01T10:00:00.000Z",
    },
  ],
  account_snapshots: [
    { account_id: ACCOUNT, user_id: ME, snapshot_date: "2026-08-14", follower_count: 12_400, heart_count: 0, video_count: 3, recent_views: null },
  ],
  account_posts: [
    { account_id: ACCOUNT, user_id: ME, post_id: "v1", posted_at: "2026-08-10T10:00:00.000Z", views: 38_000, likes: 2_000, comments: 318, shares: 0 },
  ],
});

function session(userId: string | null, tables = TABLES()): FakeDb {
  const db = fakeDb(tables, {
    auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null }, error: null }) },
  });
  mockCreateClient.mockResolvedValue(db.client);
  return db;
}

describe("GET /api/account-stats", () => {
  it("200: the session user's current account and its figures, never cached", async () => {
    session(ME);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      stats: {
        accountId: ACCOUNT,
        platform: "youtube",
        handle: "nia.tests",
        followers: 12_400,
        avgViews: 38_000,
        engagement: 2_318 / 38_000,
        countedOn: "2026-08-14",
        stale: true,
      },
    });
  });

  it("200 { stats: null }: no connected account", async () => {
    session(ME, { connected_accounts: [] });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ stats: null });
  });

  it("401 signed out, before anything else: no table is read", async () => {
    const db = session(null);
    const res = await GET();
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "unauthorized" });
    expect(db.calls).toHaveLength(0);
  });

  it("500 when the session cannot be made, the cause to the log only", async () => {
    mockCreateClient.mockRejectedValueOnce(new Error("cookies() called outside a request scope"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "server_error" });
    expect(String(logged.mock.calls[0])).toContain("cookies() called outside a request scope");
    logged.mockRestore();
  });
});

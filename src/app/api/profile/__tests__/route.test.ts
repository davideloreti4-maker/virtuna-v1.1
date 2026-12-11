/**
 * GET /api/profile — the picture and name fallbacks, and the creator's current account.
 *
 * Supabase is I/O this suite cannot run: the session client is stood in at `createClient`, answering
 * each table from fixed rows. The route, `resolveCurrentAccount` and `listConnectedAccounts` run for
 * real against it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Rows = Record<string, Record<string, unknown>[]>;
let tables: Rows = {};
const user = { id: "u-1", email: "nia@example.com", user_metadata: {} as Record<string, unknown> };

function builder(table: string) {
  let rows = [...(tables[table] ?? [])];
  // Compound order, as Postgres applies it: the first .order() is the first key.
  const keys: Array<{ col: string; ascending: boolean }> = [];
  const sorted = () =>
    [...rows].sort((x, y) => {
      for (const { col, ascending } of keys) {
        const a = x[col] as never;
        const c = y[col] as never;
        if (a !== c) return (a < c ? -1 : 1) * (ascending ? 1 : -1);
      }
      return 0;
    });
  const b = {
    select: () => b,
    eq: (col: string, value: unknown) => ((rows = rows.filter((r) => r[col] === value)), b),
    order: (col: string, opts: { ascending: boolean }) => (keys.push({ col, ascending: opts.ascending }), b),
    maybeSingle: async () => ({ data: sorted()[0] ?? null, error: null }),
    then: (resolve: (v: { data: unknown; error: null }) => unknown) => resolve({ data: sorted(), error: null }),
  };
  return b;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from: (table: string) => builder(table),
  }),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/scraping", () => ({ createScrapingProvider: () => ({}) }));

const AVATAR = "https://proj.supabase.co/storage/v1/object/public/avatars/account/tiktok/nia.tests.jpg";
const account = (over: Record<string, unknown> = {}) => ({
  id: "a-1",
  user_id: "u-1",
  platform: "tiktok",
  handle: "nia.tests",
  display_name: "Nia Tests",
  avatar_url: AVATAR,
  is_primary: true,
  connection_method: "scrape",
  last_synced_at: null,
  created_at: "2026-10-01T00:00:00Z",
  ...over,
});

async function get() {
  const { GET } = await import("../route");
  const res = await GET();
  return (await res.json()) as Record<string, unknown>;
}

beforeEach(() => {
  tables = {};
  user.user_metadata = {};
});

describe("GET /api/profile", () => {
  it("no account, no photo: avatar null, account null", async () => {
    const body = await get();
    expect(body.avatar).toBeNull();
    expect(body.account).toBeNull();
  });

  it("the primary account: its picture is the avatar, its display name the name, and it is returned as account", async () => {
    tables.connected_accounts = [account({ id: "a-2", is_primary: false, handle: "other", avatar_url: null, created_at: "2026-09-01T00:00:00Z" }), account()];
    const body = await get();
    expect(body.avatar).toBe(AVATAR);
    expect(body.name).toBe("Nia Tests");
    expect(body.account).toEqual({ platform: "tiktok", handle: "nia.tests", displayName: "Nia Tests", avatar: AVATAR });
  });

  it("no primary: the oldest account", async () => {
    tables.connected_accounts = [
      account({ id: "a-2", is_primary: false, handle: "newer", created_at: "2026-11-01T00:00:00Z" }),
      account({ id: "a-3", is_primary: false, handle: "older", platform: "instagram", created_at: "2026-09-01T00:00:00Z" }),
    ];
    expect(((await get()).account as { handle: string }).handle).toBe("older");
  });

  it("the account's picture wins over the uploaded photo; the upload over creator_profiles'", async () => {
    tables.connected_accounts = [account()];
    tables.creator_profiles = [{ user_id: "u-1", display_name: null, tiktok_handle: "nia.tests", avatar_url: "https://creator.test/p.jpg" }];
    tables.user_settings = [{ user_id: "u-1", avatar_url: "https://uploaded.test/me.jpg", last_audience_id: null }];
    expect((await get()).avatar).toBe(AVATAR);
    tables.connected_accounts = [account({ avatar_url: null })];
    expect((await get()).avatar).toBe("https://uploaded.test/me.jpg");
  });

  it("no account picture and no upload: creator_profiles' avatar, then the auth metadata's", async () => {
    tables.connected_accounts = [account({ avatar_url: null })];
    user.user_metadata = { avatar_url: "https://meta.test/a.jpg" };
    expect((await get()).avatar).toBe("https://meta.test/a.jpg");
    tables.creator_profiles = [{ user_id: "u-1", display_name: null, tiktok_handle: null, avatar_url: "https://creator.test/p.jpg" }];
    expect((await get()).avatar).toBe("https://creator.test/p.jpg");
  });

  it("photo is the uploaded photo alone, even when avatar is the account's; null without an upload", async () => {
    tables.connected_accounts = [account()];
    tables.creator_profiles = [{ user_id: "u-1", display_name: null, tiktok_handle: null, avatar_url: "https://creator.test/p.jpg" }];
    user.user_metadata = { avatar_url: "https://meta.test/a.jpg" };
    expect((await get()).photo).toBeNull();
    tables.user_settings = [{ user_id: "u-1", avatar_url: "https://uploaded.test/me.jpg", last_audience_id: null }];
    const body = await get();
    expect(body.photo).toBe("https://uploaded.test/me.jpg");
    expect(body.avatar).toBe(AVATAR);
  });

  it("an empty upload column is no photo (null), as the neighbouring fallbacks read it", async () => {
    tables.user_settings = [{ user_id: "u-1", avatar_url: "", last_audience_id: null }];
    expect((await get()).photo).toBeNull();
  });

  describe("the account follows the last-picked audience", () => {
    const IG_AVATAR = "https://proj.supabase.co/storage/v1/object/public/avatars/account/instagram/nia.cooks.jpg";
    const second = () =>
      account({ id: "a-2", is_primary: false, platform: "instagram", handle: "nia.cooks", display_name: "Nia Cooks", avatar_url: IG_AVATAR, created_at: "2026-09-01T00:00:00Z" });
    beforeEach(() => {
      tables.connected_accounts = [second(), account()];
      tables.audiences = [
        { id: "aud-personal", user_id: "u-1", type: "personal", source_account_id: "a-2" },
        { id: "aud-target", user_id: "u-1", type: "target", source_account_id: null },
      ];
    });

    it("a personal audience on the second account: that account, its picture and its name", async () => {
      tables.user_settings = [{ user_id: "u-1", avatar_url: "https://uploaded.test/me.jpg", last_audience_id: "aud-personal" }];
      const body = await get();
      expect(body.account).toEqual({ platform: "instagram", handle: "nia.cooks", displayName: "Nia Cooks", avatar: IG_AVATAR });
      expect(body.avatar).toBe(IG_AVATAR);
      expect(body.name).toBe("Nia Cooks");
      expect(body.photo).toBe("https://uploaded.test/me.jpg");
    });

    it("a target audience, or General: the primary", async () => {
      tables.user_settings = [{ user_id: "u-1", avatar_url: null, last_audience_id: "aud-target" }];
      expect(((await get()).account as { handle: string }).handle).toBe("nia.tests");
      tables.user_settings = [{ user_id: "u-1", avatar_url: null, last_audience_id: null }];
      const body = await get();
      expect((body.account as { handle: string }).handle).toBe("nia.tests");
      expect(body.avatar).toBe(AVATAR);
    });

    it("the source account was disconnected: the primary", async () => {
      tables.connected_accounts = [account()];
      tables.user_settings = [{ user_id: "u-1", avatar_url: null, last_audience_id: "aud-personal" }];
      expect(((await get()).account as { handle: string }).handle).toBe("nia.tests");
    });
  });

  it("a name set in settings or creator_profiles still comes before the account's", async () => {
    tables.connected_accounts = [account()];
    tables.creator_profiles = [{ user_id: "u-1", display_name: "Creator Name", tiktok_handle: null, avatar_url: null }];
    expect((await get()).name).toBe("Creator Name");
  });
});

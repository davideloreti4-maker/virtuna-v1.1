/**
 * other-creator-picture.test.ts — another creator's read keeps that creator's picture on the audience
 * (spec 2026-12-06-audience-insight-first-design §7).
 *
 * Only the I/O is faked: the database (an in-memory `audiences` table behind the supabase-js call
 * shape), Storage (the `avatars` bucket), the image download (`fetch`) and the paid scrape + model
 * (`calibrateFromScrape`). The route, the audience repository, `rehostAccountAvatar` and the rehost
 * core all run for real, so the stored URL is the one production would store.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/audience/calibration", () => ({ calibrateFromScrape: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { calibrateFromScrape } from "@/lib/audience/calibration";

const mockCreateClient = createClient as ReturnType<typeof vi.fn>;
const mockCreateServiceClient = createServiceClient as ReturnType<typeof vi.fn>;
const mockCalibrate = calibrateFromScrape as ReturnType<typeof vi.fn>;

const USER = "user-1";
const RAW_PICTURE = "https://p16-sign-va.tiktokcdn.com/tos-maliva-avt-0068/abc~tplv-tiktokx-cropcenter:100:100.jpeg?x-expires=1765000000";
const STORAGE = "https://proj.supabase.co/storage/v1/object/public";

// ─── The database: in-memory tables behind the supabase-js chain the code under test uses ─────────

type Row = Record<string, unknown>;

const AUDIENCE_DEFAULTS: Row = {
  is_general: false, is_preset: false, fyp: 0.65, niche: 0.2, loyalist: 0.1, cross_niche: 0.05,
  personas: [], custom_context: [], created_at: "2026-12-06T00:00:00Z", updated_at: "2026-12-06T00:00:00Z",
};

function fakeDb({ hasAvatarColumn = true }: { hasAvatarColumn?: boolean } = {}) {
  const tables = new Map<string, Map<string, Row>>();
  const tableOf = (name: string) => tables.get(name) ?? tables.set(name, new Map()).get(name)!;
  function from(table: string) {
    const rows = tableOf(table);
    let op: "select" | "insert" | "update" = "select";
    let payload: Row = {};
    const filters: Array<(r: Row) => boolean> = [];
    const run = (one: "single" | "maybe" | "many") => {
      if (table === "audiences" && !hasAvatarColumn && "avatar_url" in payload) {
        return {
          data: null,
          error: { code: "PGRST204", message: "Could not find the 'avatar_url' column of 'audiences' in the schema cache" },
        };
      }
      let list: Row[];
      if (op === "insert") {
        const id = crypto.randomUUID();
        const row: Row = { id, ...(table === "audiences" ? AUDIENCE_DEFAULTS : {}), ...payload };
        rows.set(id, row);
        list = [row];
      } else {
        list = [...rows.values()].filter((r) => filters.every((f) => f(r)));
        if (op === "update") for (const r of list) Object.assign(r, payload);
      }
      const copies = list.map((r) => ({ ...r }));
      if (one === "many") return { data: copies, error: null, count: copies.length };
      if (copies.length === 0) return { data: null, error: one === "single" ? { message: "no rows" } : null };
      return { data: copies[0], error: null };
    };
    const chain = {
      insert(p: Row) { op = "insert"; payload = p; return chain; },
      upsert(p: Row) { op = "insert"; payload = p; return chain; },
      update(p: Row) { op = "update"; payload = p; return chain; },
      select() { return chain; },
      order() { return chain; },
      limit() { return chain; },
      eq(col: string, value: unknown) { filters.push((r) => r[col] === value); return chain; },
      not(col: string, _is: string, value: unknown) { filters.push((r) => (r[col] ?? null) !== value); return chain; },
      single: async () => run("single"),
      maybeSingle: async () => run("maybe"),
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run("many")).then(ok, bad),
    };
    return chain;
  }

  return {
    rows: tableOf("audiences"),
    tableOf,
    client: { from, auth: { getUser: async () => ({ data: { user: { id: USER } }, error: null }) } },
  };
}

// ─── Storage: the public `avatars` bucket ─────────────────────────────────────────────────────────

function fakeStorage() {
  const uploads: Array<{ bucket: string; path: string; contentType: string }> = [];
  const client = {
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, _bytes: unknown, o: { contentType: string }) => {
          uploads.push({ bucket, path, contentType: o.contentType });
          return { error: null };
        },
        getPublicUrl: (path: string) => ({ data: { publicUrl: `${STORAGE}/${bucket}/${path}` } }),
      }),
    },
  };
  return { uploads, client };
}

// ─── The read ─────────────────────────────────────────────────────────────────────────────────────

function readOf(handle: string, avatarUrl: string) {
  return {
    audience: {
      name: `@${handle}`,
      type: "target",
      platform: "tiktok",
      mode: "socials",
      goal_intent: "grow",
      personas: [],
      persona_weights: { fyp: 0.65, niche: 0.2, loyalist: 0.1, cross_niche: 0.05 },
      calibration: { source: "scrape", handle },
    },
    reveal: {
      profile: {
        handle,
        displayName: "Zach King",
        bio: "",
        avatarUrl,
        verified: true,
        followerCount: 86_100_000,
        heartCount: 1_300_000_000,
        videoCount: 610,
      },
      posts: [],
    },
  };
}

async function post(body: Record<string, unknown>) {
  const { POST } = await import("../route");
  const res = await POST(
    new Request("http://localhost/api/audiences/calibrate", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
  );
  const frames: Array<{ event: string; data: Record<string, unknown> }> = [];
  for (const block of (await res.text()).split("\n\n")) {
    const event = block.split("\n").find((l) => l.startsWith("event: "));
    const data = block.split("\n").find((l) => l.startsWith("data: "));
    if (event && data) frames.push({ event: event.slice(7).trim(), data: JSON.parse(data.slice(6)) });
  }
  return frames;
}

const OTHER = { handle: "zachking", type: "target", platform: "tiktok", goalIntent: "grow", name: "@zachking" };

let db: ReturnType<typeof fakeDb>;
let storage: ReturnType<typeof fakeStorage>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "false");
  db = fakeDb();
  storage = fakeStorage();
  mockCreateClient.mockImplementation(async () => db.client);
  mockCreateServiceClient.mockImplementation(() => storage.client);
  mockCalibrate.mockResolvedValue(readOf("zachking", RAW_PICTURE));
  fetchMock = vi.fn(async () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), { headers: { "content-type": "image/jpeg" } }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("POST /api/audiences/calibrate — another creator's picture", () => {
  it("stores our copy of the picture on the audience, and the done event carries it", async () => {
    const frames = await post(OTHER);

    const ours = `${STORAGE}/avatars/account/tiktok/zachking.jpg`;
    expect(fetchMock).toHaveBeenCalledWith(RAW_PICTURE, expect.anything());
    expect(storage.uploads).toEqual([{ bucket: "avatars", path: "account/tiktok/zachking.jpg", contentType: "image/jpeg" }]);

    const [row] = [...db.rows.values()];
    expect(row?.avatar_url).toBe(ours);
    expect(row?.user_id).toBe(USER);

    const done = frames.find((f) => f.event === "done");
    expect((done?.data.audience as Record<string, unknown>).avatar_url).toBe(ours);
    expect(frames.some((f) => f.event === "error")).toBe(false);
  });

  it("a Read again stores it on the audience being read again, in place", async () => {
    const id = "22222222-2222-4222-8222-222222222222";
    db.rows.set(id, {
      id, user_id: USER, name: "@zachking", type: "target", platform: "tiktok", mode: "socials",
      is_general: false, is_preset: false, fyp: 0.65, niche: 0.2, loyalist: 0.1, cross_niche: 0.05,
      personas: [], custom_context: [], avatar_url: null, created_at: "2026-08-01T00:00:00Z", updated_at: "2026-08-01T00:00:00Z",
    });

    const frames = await post({ ...OTHER, audienceId: id });

    expect(db.rows.size).toBe(1); // updated, nothing inserted
    expect(db.rows.get(id)?.avatar_url).toBe(`${STORAGE}/avatars/account/tiktok/zachking.jpg`);
    expect(frames.some((f) => f.event === "done")).toBe(true);
  });

  it("a picture that cannot be fetched stores nothing and the read still lands", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 403 }));
    const frames = await post(OTHER);

    expect(storage.uploads).toEqual([]);
    const [row] = [...db.rows.values()];
    expect(row?.avatar_url ?? null).toBeNull();
    const done = frames.find((f) => f.event === "done");
    expect((done?.data.audience as Record<string, unknown>).avatar_url ?? null).toBeNull();
  });

  it("a picture off the image CDNs is never fetched (the rehost's allowlist)", async () => {
    mockCalibrate.mockResolvedValue(readOf("zachking", "https://evil.example/a.jpg"));
    await post(OTHER);
    expect(fetchMock).not.toHaveBeenCalled();
    expect([...db.rows.values()][0]?.avatar_url ?? null).toBeNull();
  });

  it("a table without the column (migration not applied) never fails the read", async () => {
    db = fakeDb({ hasAvatarColumn: false });
    const frames = await post(OTHER);

    expect(db.rows.size).toBe(1);
    expect(frames.some((f) => f.event === "error")).toBe(false);
    const done = frames.find((f) => f.event === "done");
    expect(done).toBeDefined();
    expect((done?.data.audience as Record<string, unknown>).avatar_url ?? null).toBeNull();
  });

  it("a thin read (made-up profile, no picture) stores none", async () => {
    mockCalibrate.mockResolvedValue(readOf("zachking", ""));
    await post(OTHER);
    expect(fetchMock).not.toHaveBeenCalled();
    expect([...db.rows.values()][0]?.avatar_url ?? null).toBeNull();
  });

  it("an own account's picture goes on its connected account, not on the audience", async () => {
    mockCalibrate.mockResolvedValue({ ...readOf("zachking", RAW_PICTURE), audience: { ...readOf("zachking", RAW_PICTURE).audience, type: "personal" } });
    const frames = await post({ ...OTHER, type: "personal" });

    expect(frames.some((f) => f.event === "done")).toBe(true);
    const [account] = [...db.tableOf("connected_accounts").values()];
    expect(account?.avatar_url).toBe(`${STORAGE}/avatars/account/tiktok/zachking.jpg`);
    const [audience] = [...db.rows.values()];
    expect(audience?.source_account_id).toBe(account?.id);
    expect(audience?.avatar_url ?? null).toBeNull();
  });

  it("another creator on Instagram: our copy under account/instagram/<handle>", async () => {
    const igPicture = "https://scontent-fco2-1.cdninstagram.com/v/t51.2885-19/zachking.jpg?oe=6B18B1F4";
    const read = readOf("zachking", igPicture);
    mockCalibrate.mockResolvedValue({ ...read, audience: { ...read.audience, platform: "instagram" } });

    const frames = await post({ ...OTHER, platform: "instagram" });

    expect(fetchMock).toHaveBeenCalledWith(igPicture, expect.anything());
    expect(storage.uploads).toEqual([{ bucket: "avatars", path: "account/instagram/zachking.jpg", contentType: "image/jpeg" }]);
    const [row] = [...db.rows.values()];
    expect(row?.avatar_url).toBe(`${STORAGE}/avatars/account/instagram/zachking.jpg`);
    expect(frames.some((f) => f.event === "done")).toBe(true);
  });

  it("an own Instagram account's picture goes on its instagram connected account", async () => {
    const igPicture = "https://scontent-fco2-1.cdninstagram.com/v/t51.2885-19/zachking.jpg?oe=6B18B1F4";
    const read = readOf("zachking", igPicture);
    mockCalibrate.mockResolvedValue({ ...read, audience: { ...read.audience, type: "personal", platform: "instagram" } });

    const frames = await post({ ...OTHER, type: "personal", platform: "instagram" });

    expect(frames.some((f) => f.event === "done")).toBe(true);
    const [account] = [...db.tableOf("connected_accounts").values()];
    expect(account).toMatchObject({
      platform: "instagram",
      handle: "zachking",
      avatar_url: `${STORAGE}/avatars/account/instagram/zachking.jpg`,
    });
  });

  it("another creator on Instagram, end to end: calibration gets the request as sent, the stream completes, the picture is ours", async () => {
    // An Instagram handle may carry a dot (TikTok's rarely do): the storage key keeps it.
    const igPicture = "https://scontent-fco2-1.cdninstagram.com/v/t51.2885-19/khaby.jpg?oe=6B18B1F4";
    const read = readOf("khaby.lame", igPicture);
    mockCalibrate.mockResolvedValue({ ...read, audience: { ...read.audience, platform: "instagram" } });

    const body = { handle: "khaby.lame", type: "target", platform: "instagram", goalIntent: "grow", name: "@khaby.lame" };
    const frames = await post(body);

    expect(mockCalibrate).toHaveBeenCalledTimes(1);
    expect(mockCalibrate.mock.calls[0]![0]).toEqual({ ...body, description: undefined });
    expect(frames.at(-1)?.event).toBe("done");
    expect(frames.some((f) => f.event === "error")).toBe(false);
    expect(storage.uploads).toEqual([{ bucket: "avatars", path: "account/instagram/khaby.lame.jpg", contentType: "image/jpeg" }]);
    const ours = `${STORAGE}/avatars/account/instagram/khaby.lame.jpg`;
    expect([...db.rows.values()][0]?.avatar_url).toBe(ours);
    expect((frames.at(-1)?.data.audience as Record<string, unknown>).avatar_url).toBe(ours);
    // Another creator's account is never connected as the creator's own.
    expect(db.tableOf("connected_accounts").size).toBe(0);
  });
});

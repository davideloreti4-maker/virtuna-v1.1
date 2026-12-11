/**
 * route-current-account.test.ts — "Read my account" reads the creator's CURRENT account.
 *
 * Before: the read took the first personal audience with a handle, whatever account the creator had
 * picked. Now it prefers the personal audience built from the current account (resolveCurrentAccount:
 * the account the last-picked audience came from, else the primary), and falls back to the first
 * personal audience with a handle. The handle still comes only from the creator's own personal
 * audience (T-10-12), never from the request.
 *
 * The route, listAudiences, resolveCurrentAccount, listConnectedAccounts, listReconciliations and the
 * read itself are real. The stand-ins are the I/O edges: the database (the in-memory store as the
 * session client), billing, and the Apify scrape, which records the handle it is asked for.
 */
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { ProfileData, VideoData } from "@/lib/scraping/types";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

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
vi.mock("@/lib/billing/credit-gate", () => ({
  creditGate: vi.fn(async () => ({ refusal: null, verdict: { tier: "pro" } })),
  billUsage: vi.fn(async () => {}),
}));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn(), setThreadTitleIfEmpty: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { POST } from "../route";

const USER = "u1";
const ACCOUNT_A = "aaaaaaaa-0000-4000-8000-000000000001"; // primary, oldest
const ACCOUNT_B = "bbbbbbbb-0000-4000-8000-000000000002";

const account = (id: string, handle: string, isPrimary: boolean, createdAt: string) => ({
  id,
  user_id: USER,
  platform: "tiktok",
  handle,
  display_name: handle,
  avatar_url: null,
  is_primary: isPrimary,
  connection_method: "scrape",
  last_synced_at: null,
  created_at: createdAt,
});

/** An audience row, as the `audiences` table stores it. */
const audienceRow = (id: string, over: Record<string, unknown>) => ({
  id,
  user_id: USER,
  name: id,
  type: "personal",
  platform: "tiktok",
  goal_label: null,
  goal_intent: null,
  mode: "socials",
  success_criterion: null,
  custom_context: [],
  is_general: false,
  is_preset: false,
  source_account_id: null,
  fyp: 0.5,
  niche: 0.3,
  loyalist: 0.15,
  cross_niche: 0.05,
  personas: [],
  profile: null,
  calibration: null,
  creator_persona: null,
  signature: null,
  created_at: "2026-06-01T00:00:00Z",
  updated_at: "2026-06-01T00:00:00Z",
  ...over,
});

// The first personal audience on file is B's: the old rule read B whatever was current.
const PERSONAL_B = audienceRow("aud-b", { source_account_id: ACCOUNT_B, calibration: { handle: "b.makes" }, created_at: "2026-06-01T00:00:00Z" });
const PERSONAL_A = audienceRow("aud-a", { source_account_id: ACCOUNT_A, calibration: { handle: "a.makes" }, created_at: "2026-06-02T00:00:00Z" });
const TARGET = audienceRow("aud-target", { type: "target", created_at: "2026-06-03T00:00:00Z" });

const PROFILE: ProfileData = {
  handle: "x",
  displayName: "X",
  bio: "",
  avatarUrl: "https://cdn.example/me.jpg",
  verified: false,
  followerCount: 48_000,
  followingCount: 10,
  heartCount: 0,
  videoCount: 40,
};
const POSTS: VideoData[] = Array.from({ length: 12 }, (_, i) => ({
  platformVideoId: `v${i}`,
  videoUrl: `https://www.tiktok.com/@x/video/${i}`,
  caption: `meal prep day ${i}`,
  views: 10_000 + i * 1_000,
  likes: 500,
  comments: 20,
  shares: 10,
  saves: 30,
  hashtags: ["mealprep"],
  durationSeconds: 24,
  postedAt: new Date(Date.UTC(2026, 10, i + 1)),
  coverUrl: `https://cdn.example/p${i}.jpg`,
}));

let session: FakeMessagesDb;

/** Run the read (the account tool: no body, nothing stored) and return the handle it scraped. */
async function readHandle(): Promise<string> {
  const res = await POST(new Request("http://localhost/api/account-read", { method: "POST" }));
  expect(res.status).toBe(200);
  await res.text();
  expect(scrape.profile).toHaveBeenCalledTimes(1);
  return scrape.profile.mock.calls[0]![0];
}

beforeEach(() => {
  vi.clearAllMocks();
  session = fakeMessagesDb();
  session.tables.connected_accounts = [
    account(ACCOUNT_A, "a.makes", true, "2026-05-01T00:00:00Z"),
    account(ACCOUNT_B, "b.makes", false, "2026-05-02T00:00:00Z"),
  ];
  session.tables.audiences = [PERSONAL_B, PERSONAL_A, TARGET];
  (createClient as Mock).mockResolvedValue({
    ...session.client,
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: USER, is_anonymous: false } }, error: null })) },
  });
  (createServiceClient as Mock).mockReturnValue(fakeMessagesDb().client);
  scrape.profile.mockResolvedValue(PROFILE);
  scrape.videos.mockResolvedValue(POSTS);
});

describe("POST /api/account-read — reads the current account", () => {
  it("the last pick was built from account A: A's personal audience is read, not the first on file (B's)", async () => {
    session.tables.user_settings = [{ user_id: USER, last_audience_id: PERSONAL_A.id }];

    expect(await readHandle()).toBe("a.makes");
  });

  it("the last pick was built from account B: B's personal audience is read", async () => {
    session.tables.user_settings = [{ user_id: USER, last_audience_id: PERSONAL_B.id }];

    expect(await readHandle()).toBe("b.makes");
  });

  it("no pick (or a target audience): the primary account's personal audience", async () => {
    session.tables.user_settings = [{ user_id: USER, last_audience_id: TARGET.id }];

    expect(await readHandle()).toBe("a.makes");
  });

  it("the current account has no personal audience with a handle: the first personal audience with one, as before", async () => {
    session.tables.audiences = [PERSONAL_B, audienceRow("aud-a-bare", { source_account_id: ACCOUNT_A, calibration: null }), TARGET];

    expect(await readHandle()).toBe("b.makes");
  });

  it("no account connected: the first personal audience with a handle, as before", async () => {
    session.tables.connected_accounts = [];
    session.tables.user_settings = [{ user_id: USER, last_audience_id: PERSONAL_A.id }];

    expect(await readHandle()).toBe("b.makes");
  });
});

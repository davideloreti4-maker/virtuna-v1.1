/**
 * route-current-audience.test.ts — a Test run (/api/analyze) follows the audience and account the
 * creator picked.
 *
 *  - The audience (the MODE-01 guard + an upload's platform, and the R1′b fold) is resolved by the
 *    skills' rule (resolveThreadAudience, AUD-SYNC-01): the chat's pin, else the creator's last-used
 *    audience, else General. Before, an unpinned chat ran as General.
 *  - The creator baseline belongs to the run's owner: the engine is handed `userId` (it reads the
 *    owner's own profile row by user_id; creator.test.ts / pipeline.test.ts) and `followerCount`, the
 *    newest `account_snapshots` follower count of the run's audience's account (`source_account_id`;
 *    an old chat pinned to it keeps it), else of the creator's CURRENT account (resolveCurrentAccount).
 *    The default creator_handle stays the profile's tiktok_handle.
 *
 * The route, resolveThreadAudience, resolveUserAudience, getAudience, resolveCurrentAccount,
 * listConnectedAccounts and getAccountSnapshots are real. The stand-ins are the I/O edges: the database (the in-memory store as
 * the session client; a plain stub as the service client), the open-thread lookup, the engine pack
 * (which records the input and audience it is handed), the prediction cache, billing and `after()`.
 */
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn() }));
vi.mock("@google/genai", () => ({
  Type: { STRING: "STRING", NUMBER: "NUMBER", INTEGER: "INTEGER", BOOLEAN: "BOOLEAN", ARRAY: "ARRAY", OBJECT: "OBJECT" },
}));

/** A chainable, awaitable query for the service client: every builder method returns itself. */
function chain(result: { data: unknown; error: unknown } = { data: null, error: null }) {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "is", "in", "gte", "lte", "order", "limit", "insert", "upsert", "update", "delete", "neq", "not", "or"]) {
    q[m] = vi.fn(() => q);
  }
  q.single = vi.fn(async () => result);
  q.maybeSingle = vi.fn(async () => result);
  q.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return q;
}

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: vi.fn(() => ({
    from: vi.fn(() => chain({ data: { analysis_count: 0 }, error: null })),
    storage: { from: vi.fn(() => ({ remove: vi.fn() })) },
    rpc: vi.fn(async () => ({ error: null })),
  })),
}));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn(), getOwnedOpenThread: vi.fn(async () => null) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: vi.fn() }));
vi.mock("@/lib/billing/record-usage", () => ({ recordUsage: vi.fn(async () => {}) }));
vi.mock("@/lib/threads/messages", () => ({ findMessage: vi.fn(async () => null), insertMessageOnce: vi.fn() }));

const RESULT = {
  overall_score: 0.72, confidence: 0.5, confidence_label: "MEDIUM", is_calibrated: false, behavioral_predictions: null,
  feature_vector: null, reasoning: "", warnings: [], predicted_engagement: null, factors: [], suggestions: [], rule_score: 0,
  trend_score: 0, gemini_score: 0, behavioral_score: 0, ml_score: 0, score_weights: {}, latency_ms: 100, cost_cents: 1,
  engine_version: "test", gemini_model: "x", deepseek_model: null, input_mode: "tiktok_url", has_video: true,
  signal_availability: {}, persona_behavioral_aggregate: null, persona_simulation_results: null, retrieval_score: 0,
  retrieval_evidence: [], platform_fit: null,
};
const packRun = vi.fn(async (..._a: unknown[]) => ({ warnings: [], video_storage_path: null }));
vi.mock("@/lib/engine/packs", () => ({
  resolvePack: () => ({ run: packRun, scoring: { run: vi.fn(async () => RESULT) } }),
}));
vi.mock("@/lib/engine/cache/prediction-cache", () => ({
  computeContentHash: vi.fn(() => "hash"),
  lookupPredictionCache: vi.fn(async () => null),
  populatePredictionCache: vi.fn(),
}));

import { createClient } from "@/lib/supabase/server";
import { createOpenThreadLazy } from "@/lib/threads/threads";

const USER = "u1";
const ACCOUNT_A = "aaaaaaaa-0000-4000-8000-000000000001"; // primary TikTok, oldest
const ACCOUNT_B = "bbbbbbbb-0000-4000-8000-000000000002"; // second TikTok
const ACCOUNT_IG = "cccccccc-0000-4000-8000-000000000003"; // Instagram

const account = (id: string, platform: string, handle: string, isPrimary: boolean, createdAt: string) => ({
  id,
  user_id: USER,
  platform,
  handle,
  display_name: handle,
  avatar_url: null,
  is_primary: isPrimary,
  connection_method: "scrape",
  last_synced_at: null,
  created_at: createdAt,
});

/** An audience row, as the `audiences` table stores it. */
const audienceRow = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  user_id: USER,
  name: id,
  type: "target",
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
const LAST_USED = audienceRow("aud-last");
const PINNED = audienceRow("aud-pin");
const PANEL = audienceRow("aud-panel", { mode: "general", name: "Hiring panel" });
const FROM_B = audienceRow("aud-b", { type: "personal", source_account_id: ACCOUNT_B });
const FROM_IG = audienceRow("aud-ig", { type: "personal", platform: "instagram", source_account_id: ACCOUNT_IG });

let session: FakeMessagesDb;

function chat(activeAudienceId: string | null) {
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: "chat-1", user_id: USER, type: "open", reading_id: null, active_audience_id: activeAudienceId });
}
const pickLast = (audienceId: string) => {
  session.tables.user_settings = [{ user_id: USER, last_audience_id: audienceId }];
};

async function run(body: Record<string, unknown> = {}): Promise<Response> {
  const { POST } = await import("@/app/api/analyze/route");
  return POST(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input_mode: "tiktok_url", tiktok_url: "https://www.tiktok.com/@creator/video/123", content_type: "video", ...body }),
    }),
  );
}
type EngineOpts = { audience: { id: string; is_general: boolean }; userId?: string; followerCount?: number };
/** Run to the end; the input and the options the engine pack was handed. */
async function engineCall(): Promise<{ input: { creator_handle?: string }; audience: EngineOpts["audience"]; opts: EngineOpts }> {
  const res = await run();
  expect(res.status).toBe(200);
  await res.text();
  expect(packRun).toHaveBeenCalledTimes(1);
  const [input, opts] = packRun.mock.calls[0]! as [{ creator_handle?: string }, EngineOpts];
  return { input, audience: opts.audience, opts };
}
const snapshot = (accountId: string, date: string, followerCount: number) => ({
  account_id: accountId,
  user_id: USER,
  snapshot_date: date,
  follower_count: followerCount,
  heart_count: 0,
  video_count: 0,
  recent_views: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  session = fakeMessagesDb();
  // A follower count on file, so the route's best-effort follower backfill (a real scrape) never fires.
  session.tables.creator_profiles = [{ user_id: USER, tiktok_handle: "profile.handle", tiktok_followers: 5000, storage_retention_opted_in: false }];
  session.tables.audiences = [LAST_USED, PINNED, PANEL, FROM_B, FROM_IG];
  session.tables.connected_accounts = [
    account(ACCOUNT_A, "tiktok", "a.makes", true, "2026-05-01T00:00:00Z"),
    account(ACCOUNT_B, "tiktok", "b.makes", false, "2026-05-02T00:00:00Z"),
    account(ACCOUNT_IG, "instagram", "ig.makes", false, "2026-05-03T00:00:00Z"),
  ];
  (createClient as Mock).mockResolvedValue({
    ...session.client,
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: USER, is_anonymous: false } }, error: null })) },
  });
  chat(null);
});

describe("POST /api/analyze — the run's audience (AUD-SYNC-01)", () => {
  it("an unpinned chat: the fold simulates the creator's last-used audience, not General", async () => {
    pickLast(LAST_USED.id);

    const { audience } = await engineCall();

    expect(audience.id).toBe("aud-last");
  });

  it("a pinned chat: its own pin, whatever was picked last", async () => {
    chat(PINNED.id);
    pickLast(LAST_USED.id);

    const { audience } = await engineCall();

    expect(audience.id).toBe("aud-pin");
  });

  it("an unpinned chat with no pick on file: General", async () => {
    const { audience } = await engineCall();

    expect(audience.is_general).toBe(true);
  });

  it("an unpinned chat whose last-used audience is a panel (mode general): refused up front, as a pinned panel is", async () => {
    pickLast(PANEL.id);

    const res = await run();

    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe("skill_requires_socials_audience");
    expect(packRun).not.toHaveBeenCalled();
  });
});

describe("POST /api/analyze — the creator baseline belongs to the owner and follows the current account", () => {
  beforeEach(() => {
    session.tables.account_snapshots = [
      snapshot(ACCOUNT_A, "2026-12-09", 1_000),
      snapshot(ACCOUNT_A, "2026-12-10", 1_100),
      snapshot(ACCOUNT_B, "2026-12-08", 40_000),
      snapshot(ACCOUNT_B, "2026-12-10", 42_000),
    ];
  });

  it("the engine is handed the owner (it reads the owner's own profile row by user_id)", async () => {
    const { opts } = await engineCall();

    expect(opts.userId).toBe(USER);
  });

  it("the current account is B (the last pick was built from it): B's newest follower count", async () => {
    pickLast(FROM_B.id);

    const { opts } = await engineCall();

    expect(opts.followerCount).toBe(42_000);
  });

  it("no pick: the primary account's newest follower count", async () => {
    const { opts } = await engineCall();

    expect(opts.followerCount).toBe(1_100);
  });

  it("the current account has no snapshot: none handed, the profile's count stands", async () => {
    pickLast(FROM_IG.id);

    const { opts } = await engineCall();

    expect(opts.followerCount).toBeUndefined();
  });

  it("no account connected: none handed", async () => {
    session.tables.connected_accounts = [];

    const { opts } = await engineCall();

    expect(opts.followerCount).toBeUndefined();
  });

  it("a newest count of 0: none handed (0 is no baseline), the profile's count stands", async () => {
    session.tables.account_snapshots!.push(snapshot(ACCOUNT_A, "2026-12-11", 0));

    const { opts } = await engineCall();

    expect(opts.followerCount).toBeUndefined();
  });

  it("the default creator_handle stays the profile's, whatever the current account", async () => {
    pickLast(FROM_B.id);

    const { input } = await engineCall();

    expect(input.creator_handle).toBe("profile.handle");
  });

  it("an old chat pinned to an audience built from B, while the current account is A: B's followers", async () => {
    chat(FROM_B.id);
    pickLast(LAST_USED.id); // a target audience: the current account is the primary, A

    const { audience, opts } = await engineCall();

    expect(audience.id).toBe("aud-b");
    expect(opts.followerCount).toBe(42_000);
  });

  it("a chat pinned to an audience built from A, while B is current (picked since): A's followers", async () => {
    session.tables.audiences!.push(audienceRow("aud-a", { type: "personal", source_account_id: ACCOUNT_A }));
    chat("aud-a");
    pickLast(FROM_B.id);

    const { opts } = await engineCall();

    expect(opts.followerCount).toBe(1_100);
  });

  it("a pinned audience whose account has no snapshot: none handed, never the current account's", async () => {
    chat(FROM_IG.id);
    pickLast(FROM_B.id);

    const { opts } = await engineCall();

    expect(opts.followerCount).toBeUndefined();
  });

  it("a chat pinned to an audience built from no account: the current account's followers", async () => {
    chat(PINNED.id);
    pickLast(FROM_B.id);

    const { opts } = await engineCall();

    expect(opts.followerCount).toBe(42_000);
  });

  it("an unpinned chat: the current account's followers (the last pick's account)", async () => {
    chat(null);
    pickLast(FROM_B.id);

    const { audience, opts } = await engineCall();

    expect(audience.id).toBe("aud-b");
    expect(opts.followerCount).toBe(42_000);
  });

  it("the audience is resolved once: the open chat is looked up once per run", async () => {
    chat(FROM_B.id);

    await engineCall();

    expect(createOpenThreadLazy).toHaveBeenCalledTimes(1);
  });

  it("a handle the client sent is kept", async () => {
    const res = await run({ creator_handle: "sent.handle" });
    await res.text();

    expect((packRun.mock.calls[0]![0] as { creator_handle?: string }).creator_handle).toBe("sent.handle");
  });
});

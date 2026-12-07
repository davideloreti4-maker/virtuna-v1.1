/**
 * route.test.ts — Explore SSE route integration tests (Phase 11 code-review fixes).
 *
 * Locks the CR-01 / CR-02 contracts so the route can no longer 400 the default user:
 *   - CR-01: an EMPTY body (no niche/accounts/input) → an HONEST un-niched trending pull
 *     (NOT a 400). The runner is invoked with the trending fallback query.
 *   - CR-01: a bare field-send { niche: "" } → same un-niched pull (the composer's
 *     documented "empty → un-niched pull" intent).
 *   - CR-02: { tracked: true } → the route resolves the SESSION user's tracked accounts
 *     server-side (listTrackedAccounts), caps the list, and runs a MERGED profile pull.
 *     The handles are NEVER read from the body (user_id/handles are session-derived — the
 *     CR-01 security invariant the review praised).
 *   - CR-02: { tracked: true } with ZERO tracked accounts (the race) → a clean 400, NOT a
 *     thrown 500/SSE error.
 *   - An explicit niche still classifies normally (no regression).
 *   - A blank search pulls the creator's own niche (niche_primary, else the onboarding `niche`);
 *     "trending" only when the profile has neither.
 *   - An empty result is not billed and not saved; the creator is told so. A warm (cache-hit)
 *     pull keeps each tile's cover and applies the same below-norm cut as a cold one.
 *
 * Runner unit tests (the merge/dedupe/trackability math) live in:
 *   src/lib/tools/runners/explore-runner.test.ts
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { OutlierGridBlock } from "@/lib/tools/blocks";

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/lib/threads/threads", () => ({
  createOpenThreadLazy: vi.fn(),
}));

vi.mock("@/lib/threads/messages", () => ({
  insertMessage: vi.fn(),
}));

vi.mock("@/lib/kc/kc-stamp", () => ({
  kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })),
}));

// csrf-guard returns null (pass) so the body branches are exercised.
vi.mock("@/lib/http/csrf-guard", () => ({
  csrfGuard: vi.fn(() => null),
}));

// audience-repo: a General audience by default; getAudience unused unless an id is set.
vi.mock("@/lib/audience/audience-repo", () => ({
  GENERAL_AUDIENCE: { id: "general", is_general: true, personas: [] },
  getAudience: vi.fn().mockResolvedValue(null),
}));

// discover-cache: force a cache MISS so the runner path runs (cap always allowed).
vi.mock("@/lib/discover/discover-cache", () => ({
  getCachedDiscover: vi.fn(() => null),
  setCachedDiscover: vi.fn(),
  checkUserCap: vi.fn(() => ({ allowed: true, used: 0, limit: 20 })),
  recordUserPull: vi.fn(),
}));

vi.mock("@/lib/tools/runners/explore-runner", () => ({
  runExplorePipeline: vi.fn(),
}));

vi.mock("@/lib/tracked-accounts/tracked-accounts-repo", () => ({
  listTrackedAccounts: vi.fn(),
}));

/**
 * The credit LEDGER, mocked at the database boundary only: `billUsage` and `recordUsage` are the
 * real ones, and a charge is whatever reaches `service.from("reading_events").insert(row)`.
 * Unmocked, `createServiceClient()` throws under vitest (no service key) and `billUsage` swallows
 * it, so "nothing was billed" would be true of every test in this file and prove nothing.
 */
const { mockLedgerInsert } = vi.hoisted(() => ({
  mockLedgerInsert: vi.fn(async (_row: Record<string, unknown>) => ({ error: null })),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: vi.fn(() => ({ from: () => ({ insert: mockLedgerInsert }) })),
}));

// ─── Fixtures ─────────────────────────────────────────────────────────────────

function makeGridBlock(): OutlierGridBlock {
  return {
    type: "outlier-grid",
    props: {
      mode: "niche",
      tiles: [
        {
          platformVideoId: "v1",
          videoUrl: "https://www.tiktok.com/@c/video/1",
          caption: "c",
          views: 100,
          likes: 1,
          comments: 1,
          shares: 1,
          saves: 1,
          durationSeconds: 10,
          postedAt: new Date().toISOString(),
          multiplier: 2,
          baselineLabel: "vs niche",
          source: "trending",
          fit: null,
          trackable: false,
        },
      ],
    },
  };
}

function makeExploreRequest(body: unknown) {
  return new Request("http://localhost/api/tools/explore", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

/** The two profile columns a blank search reads. */
type ProfileNiche = { niche_primary?: string | null; niche?: string | null } | null;

/**
 * Mount the standard authed-user mocks (user, thread, runner result).
 * `profile` is the creator_profiles row a blank search reads (null = no row).
 */
async function mountAuthed(userId = "user-123", profile: ProfileNiche = null) {
  const { createClient } = await import("@/lib/supabase/server");
  const { createOpenThreadLazy } = await import("@/lib/threads/threads");
  const { insertMessage } = await import("@/lib/threads/messages");
  const { runExplorePipeline } = await import(
    "@/lib/tools/runners/explore-runner"
  );

  // One chainable read per table: creator_profiles answers with `profile`, every other table
  // (user_settings, for the last-used audience) with no row.
  const read = (data: unknown) => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
  });
  const from = vi.fn((table: string) => read(table === "creator_profiles" ? profile : null));
  (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } } }),
    },
    from,
  });
  (createOpenThreadLazy as ReturnType<typeof vi.fn>).mockResolvedValue({
    id: "thread-1",
    user_id: userId,
    active_audience_id: null,
  });
  (insertMessage as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "msg-1" });
  (runExplorePipeline as ReturnType<typeof vi.fn>).mockResolvedValue({
    block: makeGridBlock(),
    ranked: [],
  });

  return { runExplorePipeline, from };
}

/** Drain an SSE response body to a single string. */
async function drain(res: Response): Promise<string> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += decoder.decode(value, { stream: true });
  }
  return out;
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe("POST /api/tools/explore — CR-01 (un-niched trending pull)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as ReturnType<typeof vi.fn>).mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
    });

    const { POST } = await import("@/app/api/tools/explore/route");
    const res = await POST(makeExploreRequest({}));
    expect(res.status).toBe(401);
  });

  it("an EMPTY body runs an un-niched trending pull (NOT a 400)", async () => {
    const { runExplorePipeline } = await mountAuthed();

    const { POST } = await import("@/app/api/tools/explore/route");
    const res = await POST(makeExploreRequest({}));

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/event-stream");
    await drain(res);

    expect(runExplorePipeline).toHaveBeenCalledTimes(1);
    const input = (runExplorePipeline as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(input.mode).toBe("niche");
    expect(input.normalizedInput).toBe("trending");
    expect(input.mergeInputs).toBeUndefined();
  });

  it("a bare field-send { niche: '' } also runs the un-niched pull (composer.tsx:659 intent)", async () => {
    const { runExplorePipeline } = await mountAuthed();

    const { POST } = await import("@/app/api/tools/explore/route");
    const res = await POST(makeExploreRequest({ niche: "" }));

    expect(res.status).toBe(200);
    await drain(res);
    expect(runExplorePipeline).toHaveBeenCalledTimes(1);
    expect(
      (runExplorePipeline as ReturnType<typeof vi.fn>).mock.calls[0]![0].normalizedInput,
    ).toBe("trending");
  });

  // The field promises "leave it blank to pull your niche"; the route searched the literal word
  // "trending" for everyone.
  it("a blank search pulls the creator's niche (niche_primary) when the profile has one", async () => {
    const { runExplorePipeline } = await mountAuthed("user-123", {
      niche_primary: "Fitness coaching",
      niche: "home workouts for busy parents",
    });

    const { POST } = await import("@/app/api/tools/explore/route");
    const res = await POST(makeExploreRequest({}));
    expect(res.status).toBe(200);
    await drain(res);

    const input = (runExplorePipeline as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(input.mode).toBe("niche");
    expect(input.normalizedInput).toBe("fitness coaching");
  });

  it("a blank search falls back to the onboarding answer (niche) when niche_primary is empty", async () => {
    const { runExplorePipeline } = await mountAuthed("user-123", {
      niche_primary: null,
      niche: "  Home workouts for busy parents ",
    });

    const { POST } = await import("@/app/api/tools/explore/route");
    await drain(await POST(makeExploreRequest({ niche: "" })));

    expect(
      (runExplorePipeline as ReturnType<typeof vi.fn>).mock.calls[0]![0].normalizedInput,
    ).toBe("home workouts for busy parents");
  });

  it("a blank search keeps 'trending' only when the profile names no niche", async () => {
    const { runExplorePipeline } = await mountAuthed("user-123", { niche_primary: "   ", niche: null });

    const { POST } = await import("@/app/api/tools/explore/route");
    await drain(await POST(makeExploreRequest({})));

    expect(
      (runExplorePipeline as ReturnType<typeof vi.fn>).mock.calls[0]![0].normalizedInput,
    ).toBe("trending");
  });

  it("a typed search never reads the profile's niche", async () => {
    const { runExplorePipeline, from } = await mountAuthed("user-123", { niche_primary: "Fitness coaching" });

    const { POST } = await import("@/app/api/tools/explore/route");
    await drain(await POST(makeExploreRequest({ niche: "app promo" })));

    expect(from).not.toHaveBeenCalledWith("creator_profiles");
    expect(
      (runExplorePipeline as ReturnType<typeof vi.fn>).mock.calls[0]![0].normalizedInput,
    ).toBe("app promo");
  });

  it("an explicit niche still classifies normally (no regression)", async () => {
    const { runExplorePipeline } = await mountAuthed();

    const { POST } = await import("@/app/api/tools/explore/route");
    const res = await POST(makeExploreRequest({ niche: "fitness" }));

    expect(res.status).toBe(200);
    await drain(res);
    const input = (runExplorePipeline as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(input.mode).toBe("niche");
    expect(input.normalizedInput).toBe("fitness");
  });
});

describe("POST /api/tools/explore — CR-02 (tracked-accounts competitors pull)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves the SESSION user's tracked accounts and merges them (handles never from body)", async () => {
    const { runExplorePipeline } = await mountAuthed("user-xyz");
    const { listTrackedAccounts } = await import(
      "@/lib/tracked-accounts/tracked-accounts-repo"
    );
    (listTrackedAccounts as ReturnType<typeof vi.fn>).mockResolvedValue([
      { handle: "alpha", platform: "tiktok" },
      { handle: "@Beta", platform: "tiktok" },
    ]);

    const { POST } = await import("@/app/api/tools/explore/route");
    // The body carries tracked:true ONLY — no handles, and a spoofed account/user_id
    // that MUST be ignored (CR-01 security invariant).
    const res = await POST(
      makeExploreRequest({ tracked: true, timeWindow: "week", user_id: "attacker" }),
    );

    expect(res.status).toBe(200);
    await drain(res);

    // listTrackedAccounts was called (server-side resolution).
    expect(listTrackedAccounts).toHaveBeenCalledTimes(1);

    expect(runExplorePipeline).toHaveBeenCalledTimes(1);
    const input = (runExplorePipeline as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(input.mode).toBe("profile");
    // Handles came from the repo (normalized: @-stripped, lowercased), NOT the body.
    expect(input.mergeInputs).toEqual(["alpha", "beta"]);
    expect(input.normalizedInput).toBe("alpha");
  });

  it("caps the tracked pull at 5 handles", async () => {
    const { runExplorePipeline } = await mountAuthed();
    const { listTrackedAccounts } = await import(
      "@/lib/tracked-accounts/tracked-accounts-repo"
    );
    (listTrackedAccounts as ReturnType<typeof vi.fn>).mockResolvedValue(
      Array.from({ length: 8 }, (_, i) => ({
        handle: `h${i}`,
        platform: "tiktok",
      })),
    );

    const { POST } = await import("@/app/api/tools/explore/route");
    const res = await POST(makeExploreRequest({ tracked: true }));
    await drain(res);

    const input = (runExplorePipeline as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(input.mergeInputs).toHaveLength(5);
    expect(input.mergeInputs).toEqual(["h0", "h1", "h2", "h3", "h4"]);
  });

  it("returns a CLEAN 400 (not a 500/SSE error) when tracked:true but zero tracked accounts (race)", async () => {
    await mountAuthed();
    const { listTrackedAccounts } = await import(
      "@/lib/tracked-accounts/tracked-accounts-repo"
    );
    (listTrackedAccounts as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    const { POST } = await import("@/app/api/tools/explore/route");
    const res = await POST(makeExploreRequest({ tracked: true }));

    expect(res.status).toBe(400);
    expect(res.headers.get("Content-Type")).not.toContain("text/event-stream");
    const json = (await res.json()) as { error?: string; message?: string };
    expect(json.error).toBe("no_tracked_accounts");
    // The creator-facing sentence uses the product's own verb for the watchlist ("Follow a
    // creator", discover-words.ts), never the banned one.
    expect(json.message).toBe("Follow a creator first to see what your competitors shipped.");
    expect(json.message).not.toMatch(/track|scrape/i);
  });

  it("an explicit accounts handle takes precedence over tracked:true (single profile pull)", async () => {
    const { runExplorePipeline } = await mountAuthed();
    const { listTrackedAccounts } = await import(
      "@/lib/tracked-accounts/tracked-accounts-repo"
    );

    const { POST } = await import("@/app/api/tools/explore/route");
    const res = await POST(
      makeExploreRequest({ accounts: "@picked", tracked: true }),
    );
    await drain(res);

    // Explicit input wins → tracked accounts are NOT resolved.
    expect(listTrackedAccounts).not.toHaveBeenCalled();
    const input = (runExplorePipeline as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(input.mode).toBe("profile");
    expect(input.normalizedInput).toBe("picked");
    expect(input.mergeInputs).toBeUndefined();
  });
});

// ─── The cache-HIT rebuild path ────────────────────────────────────────────────
//
// Every test above forces `getCachedDiscover` to return null, so `buildBlockFromRanked` —
// the route's own duplicate of the runner's build step — had NO coverage at all. That is how
// the Phase 2 receipt switch was nearly applied to the runner alone, leaving a warm pull
// printing the within-set median and a cold pull printing the per-author receipt for the
// SAME video.
describe("POST /api/tools/explore — cache HIT rebuild", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /** A cached measured tile, as `setCachedDiscover<RankedOutlier>` stored it. */
  function cachedTile(over: Record<string, unknown> = {}) {
    return {
      platformVideoId: "cached1",
      videoUrl: "https://www.tiktok.com/@c/video/1",
      caption: "c",
      views: 97_700,
      likes: 4_643,
      comments: 10,
      shares: 10,
      saves: 10,
      hashtags: [],
      durationSeconds: 20,
      postedAt: new Date().toISOString(), // JSON-serialized in the cache; route rehydrates
      multiplier: 12.1, // the STALE within-set figure the cache happens to hold
      baselineLabel: "vs niche",
      rankKey: 5,
      author: { handle: "creator", fans: 5_370, heart: 19_500, videoCount: 31 },
      ...over,
    };
  }

  /** Run a warm pull over `tiles` and hand back the raw SSE body. */
  async function warmPull(tiles: Array<Record<string, unknown>>) {
    await mountAuthed();
    const { getCachedDiscover } = await import("@/lib/discover/discover-cache");
    (getCachedDiscover as ReturnType<typeof vi.fn>).mockReturnValue(tiles);

    const { POST } = await import("@/app/api/tools/explore/route");
    const res = await POST(makeExploreRequest({ niche: "startup founder" }));
    return drain(res);
  }

  async function blockFromWarmPull(tiles: Array<Record<string, unknown>> = [cachedTile()]) {
    const body = await warmPull(tiles);
    const frame = body
      .split("\n\n")
      .find((f) => f.startsWith("event: content"))!
      .split("\ndata: ")[1]!;
    return JSON.parse(frame).blocks[0] as { props: { tiles: Array<Record<string, unknown>> } };
  }

  // vi.clearAllMocks() clears calls, not implementations: without this the cached tiles set by
  // one test would turn every later test in the file into a warm pull.
  afterEach(async () => {
    const { getCachedDiscover } = await import("@/lib/discover/discover-cache");
    (getCachedDiscover as ReturnType<typeof vi.fn>).mockReturnValue(null);
  });

  it("serves the warm pull without a scrape", async () => {
    await blockFromWarmPull();
    const { runExplorePipeline } = await import("@/lib/tools/runners/explore-runner");
    expect(runExplorePipeline).not.toHaveBeenCalled();
  });

  it("prints the per-author RECEIPT, not the within-set figure the cache holds", async () => {
    const block = await blockFromWarmPull();
    const tile = block.props.tiles[0]!;

    expect(tile.baselineLabel).toBe("vs followers");
    expect(tile.multiplier).toBeCloseTo(97_700 / 5_370, 4);
    // The stale cached number must not survive the rebuild.
    expect(tile.multiplier).not.toBeCloseTo(12.1, 1);
  });

  it("keeps each tile's cover (a cold pull shows it; the warm rebuild dropped it)", async () => {
    const block = await blockFromWarmPull([
      cachedTile({ coverUrl: "https://cdn.example/cover-1.jpg" }),
    ]);
    expect(block.props.tiles[0]!.coverUrl).toBe("https://cdn.example/cover-1.jpg");
  });

  it("applies the same below-norm cut as a cold pull", async () => {
    const block = await blockFromWarmPull([
      // 208 views on 325 followers = 0.64×: cached by the measured ranking, not an outlier.
      cachedTile({
        platformVideoId: "weak64",
        views: 208,
        author: { handle: "small", fans: 325, heart: 1, videoCount: 1 },
      }),
      cachedTile({ platformVideoId: "strong" }),
    ]);
    expect(block.props.tiles.map((t) => t.platformVideoId)).toEqual(["strong"]);
  });

  it("a warm pull with nothing above its author's norm is an empty result: not billed, not saved", async () => {
    const body = await warmPull([
      cachedTile({
        platformVideoId: "weak06",
        views: 9_374,
        author: { handle: "big", fans: 156_233, heart: 1, videoCount: 1 },
      }),
    ]);
    const { insertMessage } = await import("@/lib/threads/messages");

    expect(body).not.toContain("event: content");
    expect(body).toContain("event: error");
    expect(insertMessage).not.toHaveBeenCalled();
    expect(mockLedgerInsert).not.toHaveBeenCalled();
  });
});

// ─── An empty result ───────────────────────────────────────────────────────────
//
// The route billed and saved whatever the runner handed back, including a grid of zero tiles:
// the creator paid for an empty card that then sat in the thread for good.
describe("POST /api/tools/explore — an empty result", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function emptyGrid(): OutlierGridBlock {
    return { type: "outlier-grid", props: { mode: "niche", tiles: [] } };
  }

  /** The `message` of the stream's error frame, or null when there is none. */
  function errorMessage(body: string): string | null {
    const frame = body.split("\n\n").find((f) => f.startsWith("event: error"));
    if (!frame) return null;
    return (JSON.parse(frame.split("\ndata: ")[1]!) as { message: string }).message;
  }

  it("is not billed and not saved, and the creator is told both", async () => {
    const { runExplorePipeline } = await mountAuthed();
    (runExplorePipeline as ReturnType<typeof vi.fn>).mockResolvedValue({
      block: emptyGrid(),
      ranked: [],
    });
    const { insertMessage } = await import("@/lib/threads/messages");

    const { POST } = await import("@/app/api/tools/explore/route");
    const body = await drain(await POST(makeExploreRequest({ niche: "app promo" })));

    expect(insertMessage).not.toHaveBeenCalled();
    expect(mockLedgerInsert).not.toHaveBeenCalled();
    expect(body).not.toContain("event: content");

    const message = errorMessage(body);
    expect(message).toContain("“app promo”"); // names the search that came back empty
    expect(message).toMatch(/nothing was charged/i);
    expect(message).not.toMatch(/track|scrape/i);
  });

  it("THE CONTROL: a pull that found videos is saved and billed (the ledger spy is live)", async () => {
    await mountAuthed();
    const { insertMessage } = await import("@/lib/threads/messages");

    const { POST } = await import("@/app/api/tools/explore/route");
    const body = await drain(await POST(makeExploreRequest({ niche: "app promo" })));

    expect(body).toContain("event: content");
    expect(errorMessage(body)).toBeNull();
    expect(insertMessage).toHaveBeenCalledTimes(1);
    expect(mockLedgerInsert).toHaveBeenCalledTimes(1);
    expect(mockLedgerInsert.mock.calls[0]![0]).toMatchObject({ mode: "explore_scrape" });
  });
});

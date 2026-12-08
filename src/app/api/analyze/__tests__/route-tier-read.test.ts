/**
 * POST /api/analyze when its own `user_subscriptions` read FAILS.
 *
 * The route reads the caller's tier for one thing: the daily Reading ceiling (DAILY_LIMITS), a
 * runaway-loop guard under the credit meter. supabase-js does not throw a failed query: it RESOLVES
 * `{ data: null, error }`, even when fetch itself fails (postgrest-js resolves `code: ""`). Unchecked,
 * a failed read read as "no plan": tier `free`, 10 a day, and a paying customer past ten Readings got a
 * 429 on a DB blip.
 *
 * The database is the fake, and it answers the way supabase-js does: an error RESOLVES, and `.single()`
 * on zero rows resolves an error too (PGRST116) where `.maybeSingle()` resolves `{ data: null, error:
 * null }`. A fake that THROWS would reach the route's outer catch (a 500) with or without the fix.
 *
 * Only the route's own read fails (`select("virtuna_tier")`). The credit gate reads the same table a
 * moment earlier (`select("*")`) and succeeds here: two round trips, and a blip can hit either. The
 * gate's own failed read is PR #709's test (lib/billing/__tests__/quota-tier-read.test.ts).
 *
 * The other stand-ins are I/O: the engine, the prediction cache (a hit, so an allowed run answers 200
 * without running the engine), and the thread lookup (reads a cookie).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), addBreadcrumb: vi.fn() }));
vi.mock("@/lib/engine/pipeline", () => ({ runPredictionPipeline: vi.fn() }));
vi.mock("@/lib/engine/aggregator", () => ({ aggregateScores: vi.fn() }));
vi.mock("@/lib/engine/cache/prediction-cache", () => ({
  computeContentHash: vi.fn(() => "hash"),
  lookupPredictionCache: vi.fn(),
  populatePredictionCache: vi.fn(),
}));
vi.mock("@/lib/threads/threads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/threads/threads")>()),
  createOpenThreadLazy: vi.fn(async () => {
    throw new Error("no thread in this test");
  }),
}));

type Row = Record<string, unknown>;
type PgError = { code: string; message: string; details: string | null; hint: string | null };
/** A table's answer: its rows, or the error every read of it resolves. */
type Answer = { rows: Row[] } | { error: PgError };

/** What postgrest-js resolves for `.single()` on zero rows. */
const NO_ROWS: PgError = {
  code: "PGRST116",
  message: "JSON object requested, multiple (or no) rows returned",
  details: "The result contains 0 rows",
  hint: null,
};

/** A query builder: every filter returns itself; `.single()`, `.maybeSingle()` and `await` resolve like supabase-js. */
function query(answer: Answer) {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "neq", "is", "in", "not", "gte", "lte", "order", "limit", "insert", "upsert", "update", "delete"]) {
    q[m] = () => q;
  }
  q.single = async () => {
    if ("error" in answer) return { data: null, error: answer.error };
    return answer.rows.length === 1 ? { data: answer.rows[0], error: null } : { data: null, error: NO_ROWS };
  };
  q.maybeSingle = async () => {
    if ("error" in answer) return { data: null, error: answer.error };
    return { data: answer.rows[0] ?? null, error: null };
  };
  q.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(
      "error" in answer
        ? { data: null, error: answer.error, count: null }
        : { data: answer.rows, error: null, count: answer.rows.length },
    ).then(resolve);
  return q;
}

/** The caller, the two `user_subscriptions` reads, and today's usage count — set per test. */
let caller: { id: string; is_anonymous?: boolean };
let gateRead: Answer;
let routeTierRead: Answer;
let todaysCount: number;

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: caller }, error: null }) },
    from: (table: string) => {
      if (table !== "user_subscriptions") return query({ rows: [] });
      // The gate reads `*`, the route reads `virtuna_tier`: the answer is picked by the columns asked for.
      const q = query({ rows: [] });
      q.select = (columns: string) => query(columns === "virtuna_tier" ? routeTierRead : gateRead);
      return q;
    },
    rpc: async () => ({ data: 0, error: null }),
  })),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: vi.fn(() => ({
    from: (table: string) =>
      query({ rows: table === "usage_tracking" ? [{ analysis_count: todaysCount }] : [] }),
    storage: { from: () => ({ remove: async () => ({ error: null }) }) },
    rpc: async () => ({ data: 0, error: null }),
  })),
}));

import { POST } from "../route";
import { lookupPredictionCache } from "@/lib/engine/cache/prediction-cache";

/** The shapes postgrest-js resolves: a Postgres error, a statement timeout, and fetch failing. */
const FAILED_READS: PgError[] = [
  { code: "08006", message: "connection failure", details: null, hint: null },
  { code: "57014", message: "canceling statement due to statement timeout", details: null, hint: null },
  { code: "", message: "TypeError: fetch failed", details: "TypeError: fetch failed", hint: "" },
];

const REAL_USER = { id: "user-1", is_anonymous: false };
const VISITOR = { id: "anon-1", is_anonymous: true };
const CACHED = { overall_score: 80, engine_version: "test", warnings: [] };

const run = () =>
  POST(
    new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        input_mode: "text",
        content_text: "This is a test piece of content for analysis.",
        content_type: "video",
      }),
    }),
  );

/** The route's log line for a failed tier read, if it wrote one. */
const tierReadLogs = (errors: ReturnType<typeof vi.spyOn>) =>
  errors.mock.calls.filter((c: unknown[]) => String(c[0]).includes("tier_read_failed"));

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.clearAllMocks();
  // Production's setting (on since 2026-12-07).
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
  vi.stubEnv("BILLING_METER", "");
  vi.mocked(lookupPredictionCache).mockResolvedValue(CACHED as never);
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  caller = REAL_USER;
  // A Starter customer: the gate reads the row and lets the run through.
  gateRead = { rows: [{ virtuna_tier: "starter" }] };
  routeTierRead = { rows: [{ virtuna_tier: "starter" }] };
  todaysCount = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("a failed tier read, real user — fails OPEN", () => {
  it.each(FAILED_READS)("past free's 10 a day, the run goes ahead (error code $code)", async (error) => {
    routeTierRead = { error };
    todaysCount = 10;

    const res = await run();

    expect(res.status).toBe(200);
    expect(lookupPredictionCache).toHaveBeenCalled();
    expect(tierReadLogs(errors)).toHaveLength(1);
    expect(String(tierReadLogs(errors)[0]![0])).toContain(error.message);
  });

  // Open, not unbounded: the gate read the same table and may be failing open too, so the ceiling is
  // the only bound left on a runaway loop. It falls to the highest FINITE one.
  it("is still bounded: 150 runs today is refused", async () => {
    routeTierRead = { error: FAILED_READS[0]! };
    todaysCount = 150;

    const res = await run();

    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ limit: 150, tier: "unknown" });
    expect(lookupPredictionCache).not.toHaveBeenCalled();
  });
});

describe("a failed tier read, anonymous visitor — fails CLOSED", () => {
  beforeEach(() => {
    caller = VISITOR;
    // No plan bought: the gate gives the visitor their one free Test.
    gateRead = { rows: [] };
  });

  it.each(FAILED_READS)("keeps free's ceiling of 10 (error code $code)", async (error) => {
    routeTierRead = { error };
    todaysCount = 10;

    const res = await run();

    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ limit: 10 });
    expect(lookupPredictionCache).not.toHaveBeenCalled();
    expect(tierReadLogs(errors)).toHaveLength(1);
  });
});

// The fix must not turn a successful read into a fail-open.
describe("a read that succeeds", () => {
  it("no row (a new user) is tier free: 10 runs today is refused, nothing logged", async () => {
    gateRead = { rows: [] };
    routeTierRead = { rows: [] };
    todaysCount = 10;
    vi.stubEnv("BILLING_ENFORCE_QUOTA", ""); // a new user has no credits: let the gate pass, measure the ceiling

    const res = await run();

    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ limit: 10, tier: "free" });
    expect(tierReadLogs(errors)).toHaveLength(0);
  });

  it("a paying row is read as its tier: Starter's 50", async () => {
    todaysCount = 50;

    const res = await run();

    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ limit: 50, tier: "starter" });
    expect(tierReadLogs(errors)).toHaveLength(0);
  });

  it("under the paying tier's ceiling the run goes ahead", async () => {
    todaysCount = 49;

    const res = await run();

    expect(res.status).toBe(200);
    expect(tierReadLogs(errors)).toHaveLength(0);
  });
});

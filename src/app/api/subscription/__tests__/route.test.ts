import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The database is the only fake: the user's client (auth + the subscription row + the ledger count) and the
// service client's spend rpc.
const db = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string; is_anonymous?: boolean },
  row: null as Record<string, unknown> | null,
  spend: 0,
  rpcCalls: 0,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user } }) },
    rpc: async () => ({ data: 0, error: null }),
    from: () => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "gte", "limit"]) b[m] = () => b;
      b.maybeSingle = async () => ({ data: db.row, error: null });
      b.then = (resolve: (v: unknown) => void) => resolve({ count: 0, error: null });
      return b;
    },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    rpc: async () => {
      db.rpcCalls += 1;
      return { data: db.spend, error: null };
    },
  }),
}));

import { GET } from "../route";

/** GET /api/subscription under BILLING_METER=usd: a percentage and a reset instant, never dollars (spec §4.5). */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-09T15:00:00Z"));
  // Unset, not inherited from the shell: "the default" below must really be the default.
  vi.stubEnv("BILLING_METER", "");
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
  db.user = { id: "u1" };
  db.row = { user_id: "u1", virtuna_tier: "starter", status: "active" };
  db.spend = 0;
  db.rpcCalls = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("credits (the default) — unchanged", () => {
  it("returns the credit block and never reads the dollar ledger", async () => {
    const body = await (await GET()).json();
    expect(body.usage).toHaveProperty("used");
    expect(body.usage).toHaveProperty("limit");
    expect(body.usage).toHaveProperty("remaining");
    expect(db.rpcCalls).toBe(0);
  });
  it("the credit block field for field, in its order", async () => {
    const body = await (await GET()).json();
    expect(Object.keys(body.usage)).toEqual(["used", "limit", "remaining", "enforced", "inTrial", "renewsAt", "periodStart"]);
    expect(body.usage).toEqual({
      used: 0,
      limit: 500,
      remaining: 500,
      enforced: true,
      inTrial: false,
      renewsAt: null,
      periodStart: "2026-12-01T00:00:00.000Z",
    });
  });
});

describe("usd", () => {
  beforeEach(() => vi.stubEnv("BILLING_METER", "usd"));

  it("a Creator at $1.85: exactly the four fields, 74%, next Monday", async () => {
    db.spend = 1.85;
    const body = await (await GET()).json();
    expect(body.usage).toEqual({ percentUsed: 74, resetsAt: "2026-12-14T00:00:00.000Z", enforced: true, inTrial: false });
    expect(JSON.stringify(body)).not.toContain("1.85");
    expect(JSON.stringify(body)).not.toContain("2.5");
  });
  it("the trial: resets when the trial converts", async () => {
    db.row = { user_id: "u1", virtuna_tier: "pro", trial_started_at: "2026-12-08T09:00:00Z", trial_ends_at: "2026-12-11T09:00:00Z" };
    db.spend = 0.3;
    const body = await (await GET()).json();
    expect(body.usage).toEqual({ percentUsed: 40, resetsAt: "2026-12-11T09:00:00.000Z", enforced: true, inTrial: true });
  });
  it("no row (never paid): 100%, nothing resets, no ledger read", async () => {
    db.row = null;
    const body = await (await GET()).json();
    expect(body.usage).toEqual({ percentUsed: 100, resetsAt: null, enforced: true, inTrial: false });
    expect(db.rpcCalls).toBe(0);
  });
  it("an anonymous visitor reads their free Test, not a meter", async () => {
    db.user = { id: "anon-1", is_anonymous: true };
    db.row = null;
    db.spend = 999;
    const body = await (await GET()).json();
    expect(body.usage).toEqual({ percentUsed: 0, resetsAt: null, enforced: true, inTrial: false });
    expect(db.rpcCalls).toBe(0);
  });
});

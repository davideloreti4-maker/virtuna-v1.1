import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The database is the only fake: the user's client (auth, the subscription row, the credit sum and the ledger count)
// and the service client's spend read (BILLING_METER=usd).
const db = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string; is_anonymous?: boolean },
  sub: { data: null, error: null } as { data: Record<string, unknown> | null; error: Record<string, unknown> | null },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user } }) },
    rpc: async () => ({ data: 0, error: null }),
    from: (table: string) => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "gte", "limit"]) b[m] = () => b;
      b.maybeSingle = async () => (table === "user_subscriptions" ? db.sub : { data: null, error: null });
      b.then = (resolve: (v: unknown) => void) => resolve({ count: 0, error: null });
      return b;
    },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ rpc: async () => ({ data: 0, error: null }) }),
}));

import { GET } from "../route";

/**
 * GET /api/subscription when the `user_subscriptions` read FAILS. supabase-js RESOLVES `{ data: null, error }`; the
 * route used to read that as "no row" and answer 200 `tier: "free"`, `trialUsed: false`, a zero balance. The client
 * believes a 200: `openPaywall` raised the $1 wall on a paying customer before the server gate was even asked.
 *
 * A failed read now answers non-2xx, which every caller already reads as "unknown": `openPaywall` lets the action
 * through to the server gate (which fails open for a real user), `useSubscription` keeps `usage` null, and the
 * funnel's plan wait keeps waiting. That matches the gate: never refuse, or claim "no plan", on a read we did not get.
 */

const FAILED = { code: "08006", message: "connection failure", details: null, hint: null };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-09T15:00:00Z"));
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("USAGE_METER_ENV", "");
  vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
  db.user = { id: "u1" };
  db.sub = { data: null, error: null };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe.each([
  ["credits (BILLING_METER unset)", ""],
  ["usd (BILLING_METER=usd)", "usd"],
])("GET /api/subscription, meter %s", (_name, meter) => {
  beforeEach(() => {
    vi.stubEnv("BILLING_METER", meter);
  });

  it("a failed read answers 500, never a 200 that says 'free', and logs the error", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    db.sub = { data: null, error: FAILED };
    const res = await GET();
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).not.toHaveProperty("tier");
    expect(body).not.toHaveProperty("trialUsed");
    expect(errors).toHaveBeenCalledWith(expect.any(String), FAILED);
  });

  it("a failed read for an anonymous session is the same 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.user = { id: "anon-1", is_anonymous: true };
    db.sub = { data: null, error: FAILED };
    expect((await GET()).status).toBe(500);
  });

  // The fix must not turn a successful read into an error.
  it("no row and no error is still 200 tier free, trial available", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ tier: "free", trialUsed: false, whopConnected: false });
  });

  it("a paying row is 200 with its tier", async () => {
    db.sub = { data: { user_id: "u1", virtuna_tier: "starter", status: "active" }, error: null };
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ tier: "starter", status: "active" });
  });
});

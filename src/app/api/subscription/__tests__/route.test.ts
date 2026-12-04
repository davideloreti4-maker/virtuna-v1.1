import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GET /api/subscription — the two fields the paywall and Settings read to decide what to sell:
 * `billing` (the row's Whop plan, through `billingCycleOf`) and `trialAvailable` (free, never
 * trialed, not in one now).
 *
 * Real: the route, the quota (`checkCreditQuota`), the trial predicate, the Whop plan map.
 * Stood in for: the session client's database (one canned row, a canned credit sum).
 * Every id is made up.
 */

const ANNUAL_STARTER = "plan_annual_starter";
const FULL_STARTER = "plan_full_starter";
const TRIAL_STARTER = "plan_trial_starter";

let row: Record<string, unknown> | null = null;

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    rpc: async () => ({ data: 0, error: null }),
    from: () => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.gte = () => builder;
      builder.maybeSingle = async () => ({ data: row, error: null });
      // A HEAD count (the ledger) is awaited off the builder itself.
      builder.then = (resolve: (v: unknown) => void) => resolve({ count: 0, error: null });
      return builder;
    },
  }),
}));

async function get() {
  vi.resetModules();
  const { GET } = await import("../route");
  const res = await GET();
  expect(res.status).toBe(200);
  return res.json();
}

const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  row = null;
  vi.stubEnv("WHOP_PRODUCT_ID_STARTER", FULL_STARTER);
  vi.stubEnv("WHOP_TRIAL_PLAN_ID_STARTER", TRIAL_STARTER);
  vi.stubEnv("WHOP_ANNUAL_PLAN_ID_STARTER", ANNUAL_STARTER);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/subscription — billing and trialAvailable", () => {
  it("no row: monthly, and the trial is available", async () => {
    const json = await get();
    expect(json.tier).toBe("free");
    expect(json.billing).toBe("monthly");
    expect(json.trialAvailable).toBe(true);
  });

  it("inside a trial: monthly, and no second trial on offer", async () => {
    const now = Date.now();
    row = {
      user_id: "u1",
      virtuna_tier: "starter",
      status: "active",
      whop_membership_id: "mem_test1",
      whop_product_id: TRIAL_STARTER,
      trial_started_at: new Date(now - DAY).toISOString(),
      trial_ends_at: new Date(now + 6 * DAY).toISOString(),
      trial_used_at: new Date(now - DAY).toISOString(),
    };
    const json = await get();
    expect(json.isTrial).toBe(true);
    expect(json.billing).toBe("monthly");
    expect(json.trialAvailable).toBe(false);
  });

  it("on the annual plan: annual, and no trial on offer", async () => {
    row = {
      user_id: "u1",
      virtuna_tier: "starter",
      status: "active",
      whop_membership_id: "mem_test2",
      whop_product_id: ANNUAL_STARTER,
      current_period_end: new Date(Date.now() + 300 * DAY).toISOString(),
    };
    const json = await get();
    expect(json.tier).toBe("starter");
    expect(json.billing).toBe("annual");
    expect(json.trialAvailable).toBe(false);
    // The credits reset monthly, not on the renewal 300 days out.
    const resets = new Date(json.usage.renewsAt).getTime();
    expect(resets).toBeGreaterThan(Date.now());
    expect(resets).toBeLessThanOrEqual(Date.now() + 31 * DAY);
  });

  it("annualAvailable: true with the annual plan id configured, with or without a row", async () => {
    expect((await get()).annualAvailable).toBe(true);
    row = { user_id: "u1", virtuna_tier: "free", status: "active" };
    expect((await get()).annualAvailable).toBe(true);
  });

  it("annualAvailable: false when the annual plan id is unset", async () => {
    vi.stubEnv("WHOP_ANNUAL_PLAN_ID_STARTER", "");
    expect((await get()).annualAvailable).toBe(false);
    row = { user_id: "u1", virtuna_tier: "free", status: "active" };
    expect((await get()).annualAvailable).toBe(false);
  });

  it("a lapsed account that once trialed: free, but the trial is spent", async () => {
    row = {
      user_id: "u1",
      virtuna_tier: "free",
      status: "cancelled",
      whop_membership_id: "mem_test3",
      whop_product_id: FULL_STARTER,
      trial_used_at: "2026-06-01T00:00:00Z",
    };
    const json = await get();
    expect(json.tier).toBe("free");
    expect(json.billing).toBe("monthly");
    expect(json.trialUsed).toBe(true);
    expect(json.trialAvailable).toBe(false);
  });

  it("a row that never trialed and holds no plan: the trial is available", async () => {
    row = { user_id: "u1", virtuna_tier: "free", status: "active" };
    const json = await get();
    expect(json.billing).toBe("monthly");
    expect(json.trialAvailable).toBe(true);
  });
});

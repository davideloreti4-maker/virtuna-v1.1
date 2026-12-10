import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

// The database is the only fake. The service client answers the meter's one read (usage_usd_since).
const service = vi.hoisted(() => ({ spend: 0 as number | "boom", calls: [] as Array<Record<string, unknown>> }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      service.calls.push({ fn, ...args });
      if (service.spend === "boom") return { data: null, error: { message: "conn lost" } };
      return { data: service.spend, error: null };
    },
  }),
}));

import { checkCreditQuota, getCreditQuotaVerdict, isTrialActive } from "../quota";

/**
 * quota.ts, the one meter since phase 4: the meter decides, the entitlements count runs, anonymous visitors never touch the meter, and no credit number leaves the verdict.
 */

const NOW = new Date("2026-12-09T15:00:00Z"); // Wednesday
const MONDAY = "2026-12-07T00:00:00.000Z";
const NO_TRIAL = { trialStartedAt: null, trialEndsAt: null };
const U1 = { id: "u1" };
const ANON = { id: "anon-1", is_anonymous: true };

const ROW_ERROR = { code: "08006", message: "conn lost", details: null, hint: null };

/** The user's own client: a subscription row, the ledger's delivered-run count, and the audiences table. */
function userClient(opts: { row?: Record<string, unknown> | null; priorRuns?: number; calibrated?: boolean; rowError?: boolean } = {}) {
  const from = vi.fn((table: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "not", "gte", "limit"]) b[m] = () => b;
    b.maybeSingle = async () => {
      // supabase-js RESOLVES a failed read; it never throws. A throwing fake reaches the catch with or without the error check.
      if (table === "user_subscriptions" && opts.rowError) return { data: null, error: ROW_ERROR };
      if (table === "audiences") return { data: opts.calibrated ? { id: "aud-1" } : null, error: null };
      return { data: opts.row ?? null, error: null };
    };
    b.then = (resolve: (v: unknown) => void) => resolve({ count: opts.priorRuns ?? 0, error: null });
    return b;
  });
  // The meter reads spend through the service client, never this one: `rpc` is here only for the client's shape.
  return { rpc: vi.fn(), from } as unknown as SupabaseClient;
}

beforeEach(() => {
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("USAGE_METER_ENV", "");
  vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
  service.spend = 0;
  service.calls = [];
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("no flag", () => {
  it("with BILLING_METER unset, a paying user is still measured in dollars", async () => {
    vi.stubEnv("BILLING_METER", "");
    service.spend = 1.3;
    const v = await checkCreditQuota(userClient(), U1, "starter", "hooks", NO_TRIAL, NOW);
    expect(v).toMatchObject({ allowed: true, percentUsed: 74 });
    expect(service.calls).toHaveLength(1);
  });
  it("the verdict carries no credit field", async () => {
    service.spend = 1.3;
    const v = await checkCreditQuota(userClient(), U1, "starter", "hooks", NO_TRIAL, NOW);
    for (const gone of ["meter", "used", "limit", "renewsAt", "periodStart"]) expect(v).not.toHaveProperty(gone);
  });
});

describe("a paying user is measured in dollars and sees a percentage", () => {
  it("Creator at $1.30: allowed at 74%, counted from Monday in the meter's env", async () => {
    service.spend = 1.3;
    const v = await checkCreditQuota(userClient(), U1, "starter", "hooks", NO_TRIAL, NOW);
    expect(v).toEqual({
      enforced: true,
      allowed: true,
      tier: "starter",
      inTrial: false,
      reason: null,
      isDemo: false,
      percentUsed: 74,
      resetsAt: new Date("2026-12-14T00:00:00Z"),
    });
    expect(service.calls).toEqual([{ fn: "usage_usd_since", p_user_id: "u1", p_since: MONDAY, p_env: "local" }]);
  });
  it("is cost-blind: $1.74 still admits a Reading", async () => {
    service.spend = 1.74;
    expect(await checkCreditQuota(userClient(), U1, "starter", "score", NO_TRIAL, NOW)).toMatchObject({ allowed: true });
  });
  it("refuses at the budget with the allowance reason", async () => {
    service.spend = 1.75;
    expect(await checkCreditQuota(userClient(), U1, "starter", "hooks", NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "allowance", percentUsed: 100 });
  });
  it("Studio's wall is the week, never fair_use", async () => {
    service.spend = 40;
    expect(await checkCreditQuota(userClient(), U1, "studio", "hooks", NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "allowance" });
  });
  it("BILLING_ENFORCE_QUOTA off: honest numbers, nothing blocked", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    service.spend = 9;
    expect(await checkCreditQuota(userClient(), U1, "starter", "hooks", NO_TRIAL, NOW)).toMatchObject({ enforced: false, allowed: false });
  });
  it("fails OPEN when the ledger read errors, and says so in the log", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    service.spend = "boom";
    expect(await checkCreditQuota(userClient(), U1, "starter", "hooks", NO_TRIAL, NOW)).toMatchObject({ allowed: true, percentUsed: 0 });
    expect(errors).toHaveBeenCalledOnce();
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("meter read failed"));
  });
  it("the trial pool: $0.75 from the trial's start", async () => {
    const trial = { trialStartedAt: new Date("2026-12-08T09:00:00Z"), trialEndsAt: new Date("2026-12-11T09:00:00Z") };
    service.spend = 0.75;
    const v = await checkCreditQuota(userClient(), U1, "pro", "hooks", trial, NOW);
    expect(v).toMatchObject({ allowed: false, inTrial: true, resetsAt: trial.trialEndsAt });
    expect(service.calls[0]).toMatchObject({ p_since: "2026-12-08T09:00:00.000Z" });
  });
  it("no plan: refused without reading the ledger", async () => {
    expect(await checkCreditQuota(userClient(), U1, "free", "hooks", NO_TRIAL, NOW)).toMatchObject({ allowed: false, percentUsed: 100 });
    expect(service.calls).toEqual([]);
  });
});

describe("the entitlements count runs and never read the dollar ledger", () => {
  it("an anonymous visitor's free Test is a run count, whatever their delivered rows cost", async () => {
    service.spend = 999;
    const v = await checkCreditQuota(userClient({ priorRuns: 0 }), ANON, "free", "score", NO_TRIAL, NOW);
    expect(v).toMatchObject({ allowed: true, isDemo: true, percentUsed: 0, resetsAt: null });
    expect(service.calls).toEqual([]);
  });
  it("the spent demo and the trial door keep their reasons", async () => {
    expect(await checkCreditQuota(userClient({ priorRuns: 1 }), ANON, "free", "score", NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "demo_used", percentUsed: 100 });
    expect(await checkCreditQuota(userClient(), ANON, "free", "ideas", NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "trial_required" });
    expect(service.calls).toEqual([]);
  });
  it("an anonymous visitor who bought the trial is a customer: metered, and enforced even with the flag off", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    const trial = { trialStartedAt: new Date("2026-12-08T09:00:00Z"), trialEndsAt: new Date("2026-12-11T09:00:00Z") };
    service.spend = 0.8;
    expect(await checkCreditQuota(userClient(), ANON, "starter", "hooks", trial, NOW)).toMatchObject({ isDemo: false, enforced: true, allowed: false });
  });
  it("the activation card: one free ideas pack for a calibrated free user, no ledger read", async () => {
    const v = await checkCreditQuota(userClient({ calibrated: true, priorRuns: 0 }), U1, "free", "ideas", NO_TRIAL, NOW);
    expect(v).toMatchObject({ allowed: true });
    expect(service.calls).toEqual([]);
  });
  it("counts DELIVERED runs of the demo action, billed, and nothing else", async () => {
    const eqs: Array<[string, unknown]> = [];
    const from = vi.fn(() => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = (col: string, val: unknown) => (eqs.push([col, val]), b);
      b.then = (resolve: (v: unknown) => void) => resolve({ count: 0, error: null });
      return b;
    });
    await checkCreditQuota({ rpc: vi.fn(), from } as unknown as SupabaseClient, ANON, "free", "score", NO_TRIAL, NOW);
    expect(from).toHaveBeenCalledWith("reading_events");
    expect(eqs).toContainEqual(["mode", "score"]);
    expect(eqs).toContainEqual(["billed", true]);
  });
  it("caps the demo even with BILLING_ENFORCE_QUOTA off: the money guard", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    expect(await checkCreditQuota(userClient({ priorRuns: 1 }), ANON, "free", "score", NO_TRIAL, NOW)).toMatchObject({
      enforced: true,
      allowed: false,
      reason: "demo_used",
    });
  });
  it("fails CLOSED for the demo when the run count breaks", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const from = vi.fn(() => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = () => b;
      b.then = (resolve: (v: unknown) => void) => resolve({ count: null, error: { code: "08006", message: "conn lost" } });
      return b;
    });
    const v = await checkCreditQuota({ rpc: vi.fn(), from } as unknown as SupabaseClient, ANON, "free", "score", NO_TRIAL, NOW);
    expect(v).toMatchObject({ allowed: false, reason: "demo_used", percentUsed: 100 });
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("demo run count failed"), expect.anything());
  });
  it("leaves a signed-up free user on the meter's wall: the demo is anonymous-only", async () => {
    expect(await checkCreditQuota(userClient(), U1, "free", "score", NO_TRIAL, NOW)).toMatchObject({
      allowed: false,
      isDemo: false,
      reason: "allowance",
    });
  });
});

describe("getCreditQuotaVerdict", () => {
  it("reads the row and meters a chat turn", async () => {
    service.spend = 0.5;
    const v = await getCreditQuotaVerdict(userClient({ row: { virtuna_tier: "starter" } }), U1, "chat", NOW);
    expect(v).toMatchObject({ allowed: true, percentUsed: 28 });
  });
  it("a failed tier read fails open for a user and closed for an anonymous visitor, in the usd shape", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getCreditQuotaVerdict(userClient({ rowError: true }), U1, "hooks", NOW)).toMatchObject({ allowed: true });
    expect(errors).toHaveBeenLastCalledWith(expect.stringContaining("tier lookup failed — failing open"), ROW_ERROR);
    expect(await getCreditQuotaVerdict(userClient({ rowError: true }), ANON, "score", NOW)).toMatchObject({ allowed: false, reason: "demo_used" });
    expect(errors).toHaveBeenLastCalledWith(expect.stringContaining("tier lookup failed — failing CLOSED (anonymous)"), ROW_ERROR);
    expect(errors).toHaveBeenCalledTimes(2);
  });
});

describe("trial window", () => {
  it("is active only between its start and end", () => {
    const trial = { trialStartedAt: new Date("2026-12-08T09:00:00Z"), trialEndsAt: new Date("2026-12-11T09:00:00Z") };
    expect(isTrialActive(trial, new Date("2026-12-08T08:59:59Z"))).toBe(false);
    expect(isTrialActive(trial, new Date("2026-12-08T09:00:00Z"))).toBe(true);
    expect(isTrialActive(trial, new Date("2026-12-11T08:59:59Z"))).toBe(true);
    expect(isTrialActive(trial, new Date("2026-12-11T09:00:00Z"))).toBe(false);
    expect(isTrialActive(NO_TRIAL, NOW)).toBe(false);
  });
});

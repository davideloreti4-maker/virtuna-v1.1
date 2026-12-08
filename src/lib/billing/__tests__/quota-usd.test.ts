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

import { checkCreditQuota, getCreditQuotaVerdict } from "../quota";

/**
 * quota.ts under BILLING_METER=usd (phase 2 plan Task 4): the meter decides, the entitlements still count runs,
 * anonymous visitors never touch the meter, and no credit number leaves the verdict.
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
  // The credit path's own read (credits_used_since) answers 0, so the default-flag case runs its real path, not its fail-open.
  return { rpc: vi.fn(async () => ({ data: 0, error: null })), from } as unknown as SupabaseClient;
}

beforeEach(() => {
  vi.stubEnv("BILLING_METER", "usd");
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

describe("the flag", () => {
  it("default credits: a credits verdict, and the dollar ledger is never read", async () => {
    vi.stubEnv("BILLING_METER", "");
    const v = await checkCreditQuota(userClient(), U1, "starter", "hooks", 1, NO_TRIAL, NOW);
    expect(v.meter).toBe("credits");
    expect(service.calls).toEqual([]);
  });
});

describe("under usd, a paying user is measured in dollars and sees a percentage", () => {
  it("Creator at $1.85: allowed at 74%, counted from Monday in the meter's env", async () => {
    service.spend = 1.85;
    const v = await checkCreditQuota(userClient(), U1, "starter", "hooks", 1, NO_TRIAL, NOW);
    expect(v).toEqual({
      meter: "usd",
      enforced: true,
      allowed: true,
      tier: "starter",
      inTrial: false,
      reason: null,
      isDemo: false,
      periodStart: new Date(MONDAY),
      percentUsed: 74,
      resetsAt: new Date("2026-12-14T00:00:00Z"),
    });
    expect(service.calls).toEqual([{ fn: "usage_usd_since", p_user_id: "u1", p_since: MONDAY, p_env: "local" }]);
  });
  it("is cost-blind: $2.49 still admits a 10-credit Reading", async () => {
    service.spend = 2.49;
    expect(await checkCreditQuota(userClient(), U1, "starter", "score", 10, NO_TRIAL, NOW)).toMatchObject({ allowed: true });
  });
  it("refuses at the budget with the allowance reason", async () => {
    service.spend = 2.5;
    expect(await checkCreditQuota(userClient(), U1, "starter", "hooks", 1, NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "allowance", percentUsed: 100 });
  });
  it("Studio's wall is the week, never fair_use", async () => {
    service.spend = 40;
    expect(await checkCreditQuota(userClient(), U1, "studio", "hooks", 1, NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "allowance" });
  });
  it("BILLING_ENFORCE_QUOTA off: honest numbers, nothing blocked", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    service.spend = 9;
    expect(await checkCreditQuota(userClient(), U1, "starter", "hooks", 1, NO_TRIAL, NOW)).toMatchObject({ enforced: false, allowed: false });
  });
  it("fails OPEN when the ledger read errors, and says so in the log", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    service.spend = "boom";
    expect(await checkCreditQuota(userClient(), U1, "starter", "hooks", 1, NO_TRIAL, NOW)).toMatchObject({ allowed: true, percentUsed: 0 });
    expect(errors).toHaveBeenCalledOnce();
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("meter read failed"));
  });
  it("the trial pool: $0.75 from the trial's start", async () => {
    const trial = { trialStartedAt: new Date("2026-12-08T09:00:00Z"), trialEndsAt: new Date("2026-12-11T09:00:00Z") };
    service.spend = 0.75;
    const v = await checkCreditQuota(userClient(), U1, "pro", "hooks", 1, trial, NOW);
    expect(v).toMatchObject({ meter: "usd", allowed: false, inTrial: true, resetsAt: trial.trialEndsAt });
    expect(service.calls[0]).toMatchObject({ p_since: "2026-12-08T09:00:00.000Z" });
  });
  it("no plan: refused without reading the ledger", async () => {
    expect(await checkCreditQuota(userClient(), U1, "free", "hooks", 1, NO_TRIAL, NOW)).toMatchObject({ allowed: false, percentUsed: 100 });
    expect(service.calls).toEqual([]);
  });
});

describe("under usd, the entitlements still count runs and never read the dollar ledger", () => {
  it("an anonymous visitor's free Test is a run count, whatever their delivered rows cost", async () => {
    service.spend = 999;
    const v = await checkCreditQuota(userClient({ priorRuns: 0 }), ANON, "free", "score", 10, NO_TRIAL, NOW);
    expect(v).toMatchObject({ meter: "usd", allowed: true, isDemo: true, percentUsed: 0, resetsAt: null });
    expect(service.calls).toEqual([]);
  });
  it("the spent demo and the trial door keep their reasons", async () => {
    expect(await checkCreditQuota(userClient({ priorRuns: 1 }), ANON, "free", "score", 10, NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "demo_used", percentUsed: 100 });
    expect(await checkCreditQuota(userClient(), ANON, "free", "ideas", 1, NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "trial_required" });
    expect(service.calls).toEqual([]);
  });
  it("an anonymous visitor who bought the trial is a customer: metered, and enforced even with the flag off", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    const trial = { trialStartedAt: new Date("2026-12-08T09:00:00Z"), trialEndsAt: new Date("2026-12-11T09:00:00Z") };
    service.spend = 0.8;
    expect(await checkCreditQuota(userClient(), ANON, "starter", "hooks", 1, trial, NOW)).toMatchObject({ meter: "usd", isDemo: false, enforced: true, allowed: false });
  });
  it("the activation card: one free ideas pack for a calibrated free user, no ledger read", async () => {
    const v = await checkCreditQuota(userClient({ calibrated: true, priorRuns: 0 }), U1, "free", "ideas", 1, NO_TRIAL, NOW);
    expect(v).toMatchObject({ meter: "usd", allowed: true });
    expect(service.calls).toEqual([]);
  });
});

describe("getCreditQuotaVerdict under usd", () => {
  it("reads the row and meters a chat turn", async () => {
    service.spend = 0.5;
    const v = await getCreditQuotaVerdict(userClient({ row: { virtuna_tier: "starter" } }), U1, "chat", 0, NOW);
    expect(v).toMatchObject({ meter: "usd", allowed: true, percentUsed: 20 });
  });
  it("a failed tier read fails open for a user and closed for an anonymous visitor, in the usd shape", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getCreditQuotaVerdict(userClient({ rowError: true }), U1, "hooks", 1, NOW)).toMatchObject({ meter: "usd", allowed: true });
    expect(errors).toHaveBeenLastCalledWith(expect.stringContaining("tier lookup failed — failing open"), ROW_ERROR);
    expect(await getCreditQuotaVerdict(userClient({ rowError: true }), ANON, "score", 10, NOW)).toMatchObject({ meter: "usd", allowed: false, reason: "demo_used" });
    expect(errors).toHaveBeenLastCalledWith(expect.stringContaining("tier lookup failed — failing CLOSED (anonymous)"), ROW_ERROR);
    expect(errors).toHaveBeenCalledTimes(2);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const service = vi.hoisted(() => ({ spend: 0 as number | "boom", calls: 0 }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    rpc: async () => {
      service.calls += 1;
      return service.spend === "boom" ? { data: null, error: { message: "conn lost" } } : { data: service.spend, error: null };
    },
  }),
}));

import { chatGate, creditGate, quotaRefusalBody, quotaRefusalMessage } from "../credit-gate";
import type { QuotaVerdict } from "../quota";
import { isCreditQuotaExceeded } from "../quota-error";

/** The wall: the same 402 slug, a percentage and a reset instant, never dollars or credits. */

const U1 = { id: "u1" };
const ANON = { id: "anon-1", is_anonymous: true };

function userClient(row: Record<string, unknown> | null) {
  const from = vi.fn(() => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "not", "gte", "limit"]) b[m] = () => b;
    b.maybeSingle = async () => ({ data: row, error: null });
    b.then = (resolve: (v: unknown) => void) => resolve({ count: 0, error: null });
    return b;
  });
  return { client: { rpc: vi.fn(), from } as unknown as SupabaseClient, from };
}

const base: QuotaVerdict = { enforced: true, allowed: false, tier: "starter", inTrial: false, reason: "allowance", isDemo: false, percentUsed: 100, resetsAt: new Date("2026-12-14T00:00:00Z") };

/** No credits, and no dollar amount but the trial's own price. */
const noMoney = (s: string) => {
  expect(s.toLowerCase()).not.toContain("credit");
  expect(s.replaceAll("$1 ", "").replaceAll("$1.", "")).not.toMatch(/\$\d/);
};

beforeEach(() => {
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
  service.spend = 0;
  service.calls = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("the 402 body", () => {
  it("keeps the slug, adds percentUsed + resetsAt, and drops used / limit / cost", () => {
    const body = quotaRefusalBody(base);
    expect(isCreditQuotaExceeded(body)).toBe(true);
    expect(body).toEqual({
      error: "credit_quota_exceeded",
      message: "Upgrade to keep going now, or wait for the reset.",
      tier: "starter",
      inTrial: false,
      reason: "allowance",
      percentUsed: 100,
      resetsAt: "2026-12-14T00:00:00.000Z",
    });
  });
  it("every wall's sentence speaks in usage, never credits or dollars", () => {
    const walls: QuotaVerdict[] = [
      base,
      { ...base, inTrial: true, resetsAt: new Date("2026-12-11T09:00:00Z") },
      { ...base, tier: "free", resetsAt: null },
      { ...base, tier: "free", isDemo: true, reason: "demo_used", resetsAt: null },
      { ...base, tier: "free", isDemo: true, reason: "trial_required", resetsAt: null },
      { ...base, tier: "studio" },
    ];
    const sentences = walls.map((w) => quotaRefusalMessage(w));
    sentences.forEach(noMoney);
    expect(new Set(sentences).size).toBe(walls.length);
    expect(sentences[0]).toBe("Upgrade to keep going now, or wait for the reset.");
    expect(sentences[1]).toBe("Your plan's weekly usage starts when the trial ends.");
    expect(sentences[2]).toBe("Start a plan — the $1 trial unlocks every skill for 3 days.");
    // Studio has no plan above it: no upgrade offered.
    expect(sentences[5]).toBe("Your usage resets every Monday.");
    expect(quotaRefusalMessage({ ...base, tier: "pro" })).toBe("Upgrade to keep going now, or wait for the reset.");
    expect(quotaRefusalMessage({ ...base, tier: "studio", inTrial: true })).toBe("Your plan's weekly usage starts when the trial ends.");
  });
});

describe("creditGate", () => {
  it("a Creator at the budget gets the usd 402", async () => {
    service.spend = 1.75;
    const { client } = userClient({ virtuna_tier: "starter" });
    const { refusal } = await creditGate(client, U1, "hooks");
    expect(refusal?.status).toBe(402);
    const body = await refusal!.json();
    expect(body).toMatchObject({ error: "credit_quota_exceeded", percentUsed: 100, reason: "allowance" });
    expect(body).not.toHaveProperty("used");
    expect(JSON.stringify(body)).not.toContain("1.75");
  });
});

describe("chatGate — every signed-in chat turn is metered", () => {
  it("with BILLING_METER unset, a turn at the budget is still refused", async () => {
    vi.stubEnv("BILLING_METER", "");
    service.spend = 1.75;
    const res = await chatGate(userClient({ virtuna_tier: "starter" }).client, U1, false);
    expect(res?.status).toBe(402);
  });
  it("a sealed anonymous visitor's chat is never gated, and never read", async () => {
    service.spend = 999;
    const { client, from } = userClient(null);
    expect(await chatGate(client, ANON, true)).toBeNull();
    expect(from).not.toHaveBeenCalled();
    expect(service.calls).toBe(0);
  });
  it("an anonymous buyer (paying, so not sealed) is metered like a member: the usd 402 at the budget", async () => {
    service.spend = 1.75;
    const res = await chatGate(userClient({ virtuna_tier: "starter" }).client, ANON, false);
    expect(res?.status).toBe(402);
    expect(await res!.json()).toMatchObject({ error: "credit_quota_exceeded", percentUsed: 100 });
    expect(service.calls).toBe(1);
  });
  it("an anonymous buyer under the budget: through", async () => {
    service.spend = 1;
    expect(await chatGate(userClient({ virtuna_tier: "starter" }).client, ANON, false)).toBeNull();
    expect(service.calls).toBe(1);
  });
  it("under the budget: through", async () => {
    service.spend = 1;
    expect(await chatGate(userClient({ virtuna_tier: "starter" }).client, U1, false)).toBeNull();
  });
  it("at the budget: the usd 402", async () => {
    service.spend = 1.75;
    const res = await chatGate(userClient({ virtuna_tier: "starter" }).client, U1, false);
    expect(res?.status).toBe(402);
    expect(await res!.json()).toMatchObject({ error: "credit_quota_exceeded", percentUsed: 100 });
  });
  it("a signed-in user with no plan reaches the wall (rule 7)", async () => {
    expect((await chatGate(userClient(null).client, U1, false))?.status).toBe(402);
  });
  it("enforcement off: through, whatever the meter says", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    service.spend = 9;
    expect(await chatGate(userClient({ virtuna_tier: "starter" }).client, U1, false)).toBeNull();
  });
  it("a broken meter: through (fails open)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    service.spend = "boom";
    expect(await chatGate(userClient({ virtuna_tier: "starter" }).client, U1, false)).toBeNull();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("meter read failed, failing open"));
    error.mockRestore();
  });
});

describe("the demo entitlement through the gate: one free Test, the trial for the rest", () => {
  const BEHIND_THE_TRIAL = ["ideas", "hooks", "script", "read", "refine", "explore", "predict", "simulate", "profile", "develop", "remix"] as const;

  function anonClient(opts: { priorRuns?: number | "boom"; row?: Record<string, unknown> | null } = {}) {
    const reads: string[] = [];
    const from = vi.fn((table: string) => {
      reads.push(table);
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "gte", "limit"]) b[m] = () => b;
      b.maybeSingle = async () => ({ data: table === "user_subscriptions" ? (opts.row ?? null) : null, error: null });
      b.then = (resolve: (v: unknown) => void) =>
        resolve(opts.priorRuns === "boom" ? { count: null, error: { code: "08006", message: "conn lost" } } : { count: opts.priorRuns ?? 0, error: null });
      return b;
    });
    return { client: { rpc: vi.fn(), from } as unknown as SupabaseClient, reads };
  }

  for (const action of BEHIND_THE_TRIAL) {
    it(`refuses "${action}" with the trial wall, not silence`, async () => {
      const { refusal, verdict } = await creditGate(anonClient().client, ANON, action);
      expect(refusal?.status).toBe(402);
      const body = await refusal!.json();
      expect(isCreditQuotaExceeded(body)).toBe(true);
      expect(body.reason).toBe("trial_required");
      expect(verdict.isDemo).toBe(true);
    });
  }
  it("holds with BILLING_ENFORCE_QUOTA off: that flag protects customers, not strangers", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    expect((await creditGate(anonClient().client, ANON, "ideas")).refusal).not.toBeNull();
  });
  it("refuses without reading the ledger or the meter", async () => {
    const { client, reads } = anonClient();
    await creditGate(client, ANON, "hooks");
    expect(reads).not.toContain("reading_events");
    expect(service.calls).toBe(0);
  });
  it("lets the free Test through, then refuses the second one", async () => {
    expect((await creditGate(anonClient({ priorRuns: 0 }).client, ANON, "score")).refusal).toBeNull();
    const second = await creditGate(anonClient({ priorRuns: 1 }).client, ANON, "score");
    expect((await second.refusal!.json()).reason).toBe("demo_used");
  });
  it("no amount of recorded spend can foreclose the free Test", async () => {
    service.spend = 999;
    expect((await creditGate(anonClient({ priorRuns: 0 }).client, ANON, "score")).refusal).toBeNull();
  });
  it("fails CLOSED when the run count breaks", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { refusal } = await creditGate(anonClient({ priorRuns: "boom" }).client, ANON, "score");
    expect((await refusal!.json()).reason).toBe("demo_used");
    errors.mockRestore();
  });
  it("an anonymous visitor who has PAID is a customer on the trial pool, metered and enforced", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    const row = { virtuna_tier: "starter", trial_started_at: "2026-01-01T00:00:00Z", trial_ends_at: "2099-01-04T00:00:00Z" };
    service.spend = 0.75;
    const { refusal, verdict } = await creditGate(anonClient({ row }).client, ANON, "simulate");
    expect(verdict).toMatchObject({ isDemo: false, inTrial: true, enforced: true, allowed: false });
    expect(refusal?.status).toBe(402);
  });
});

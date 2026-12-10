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
import type { CreditQuotaVerdict, UsdQuotaVerdict } from "../quota";
import { isCreditQuotaExceeded } from "../quota-error";

/** The wall under BILLING_METER=usd: the same 402 slug, a percentage and a reset instant, never dollars or credits. */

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

const base: UsdQuotaVerdict = {
  meter: "usd",
  enforced: true,
  allowed: false,
  tier: "starter",
  inTrial: false,
  reason: "allowance",
  isDemo: false,
  periodStart: new Date("2026-12-07T00:00:00Z"),
  percentUsed: 100,
  resetsAt: new Date("2026-12-14T00:00:00Z"),
};

/** No credits, and no dollar amount but the trial's own price. */
const noMoney = (s: string) => {
  expect(s.toLowerCase()).not.toContain("credit");
  expect(s.replaceAll("$1 ", "").replaceAll("$1.", "")).not.toMatch(/\$\d/);
};

beforeEach(() => {
  vi.stubEnv("BILLING_METER", "usd");
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
  service.spend = 0;
  service.calls = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("the usd 402 body", () => {
  it("keeps the slug, adds percentUsed + resetsAt, and drops used / limit / cost", () => {
    const body = quotaRefusalBody(base, 10);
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
    const walls: UsdQuotaVerdict[] = [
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
  it("a credit verdict's body is exactly the credit shape: no meter, percentUsed or resetsAt leaks in", () => {
    const credit: CreditQuotaVerdict = {
      meter: "credits",
      enforced: true,
      allowed: false,
      tier: "starter",
      used: 500,
      limit: 500,
      inTrial: false,
      reason: "allowance",
      isDemo: false,
      periodStart: new Date("2026-12-01T00:00:00Z"),
      renewsAt: new Date("2027-01-01T00:00:00Z"),
    };
    expect(quotaRefusalBody(credit, 10)).toEqual({
      error: "credit_quota_exceeded",
      message: "You've used all 500 credits on your plan this month.",
      tier: "starter",
      inTrial: false,
      reason: "allowance",
      used: 500,
      limit: 500,
      cost: 10,
    });
  });
});

describe("creditGate under usd", () => {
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

describe("chatGate — plain chat turns are metered under usd only", () => {
  it("credits (default): free, and not one database read", async () => {
    vi.stubEnv("BILLING_METER", "");
    const { client, from } = userClient({ virtuna_tier: "starter" });
    expect(await chatGate(client, U1, false)).toBeNull();
    expect(from).not.toHaveBeenCalled();
    expect(service.calls).toBe(0);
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

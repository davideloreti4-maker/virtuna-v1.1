import { db, lastRequest, post, script, signInAnonymously, textRound } from "./turn-harness";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Under BILLING_METER=usd a plain chat turn is metered (spec rule 1): a user at their budget is refused with the
 * 402 BEFORE anything is written or any model is called. Under credits, chat stays free with no meter read. Real:
 * the route, the gate, the quota and the meter. Faked: the database (the harness store + the spend rpc).
 */

let spend = 0;
let rpcCalls = 0;
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  spend = 0;
  rpcCalls = 0;
  // The harness runs with no Upstash: the rate limiter says so once per file. Nothing else may warn.
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  (createServiceClient as Mock).mockReturnValue({
    from: (t: string) => db().client.from(t),
    rpc: async () => {
      rpcCalls += 1;
      return { data: spend, error: null };
    },
  });
  db().tables.user_subscriptions = [{ user_id: "u1", virtuna_tier: "starter" }];
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
});
afterEach(() => {
  for (const [line] of warn.mock.calls) expect(String(line)).toMatch(/^\[rate-limit\] UPSTASH_REDIS_REST_URL/);
  warn.mockRestore();
});

describe("chat under BILLING_METER=usd", () => {
  it("a Creator at the budget: 402 before the ask is saved or the model is called", async () => {
    vi.stubEnv("BILLING_METER", "usd");
    spend = 2.5;
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    const res = await post({ ask: "what should I post today?" });
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ error: "credit_quota_exceeded", reason: "allowance", percentUsed: 100 });
    expect(lastRequest()).toBeUndefined();
    expect(db().tables.messages).toEqual([]);
    // The route's own logger names the refusal.
    const refused = logs.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("chat_gate_refused"));
    logs.mockRestore();
    expect(refused).toHaveLength(1);
    expect(refused[0]).toContain('"module":"tools.chat"');
    expect(refused[0]).toContain('"reason":"allowance"');
  });
  it("under the budget: the turn runs", async () => {
    vi.stubEnv("BILLING_METER", "usd");
    spend = 1;
    script([textRound("Post the night-shift story.")]);
    const res = await post({ ask: "what should I post today?" });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("night-shift");
    expect(rpcCalls).toBe(1);
  });
  it("an anonymous buyer (a $1 trial, no email yet) is metered: 402 at the budget, nothing saved", async () => {
    vi.stubEnv("BILLING_METER", "usd");
    signInAnonymously("anon-paid");
    const now = Date.now();
    db().tables.user_subscriptions = [
      {
        user_id: "anon-paid",
        virtuna_tier: "starter",
        trial_started_at: new Date(now - 60_000).toISOString(),
        trial_ends_at: new Date(now + 3 * 86_400_000).toISOString(),
      },
    ];
    spend = 999;
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    const res = await post({ ask: "what should I post today?" });
    logs.mockRestore();
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ error: "credit_quota_exceeded", percentUsed: 100 });
    expect(lastRequest()).toBeUndefined();
    expect(db().tables.messages).toEqual([]);
    expect(rpcCalls).toBe(1);
  });
  it("a sealed anonymous visitor's turn (no plan) is never gated, whatever the ledger says", async () => {
    vi.stubEnv("BILLING_METER", "usd");
    signInAnonymously();
    spend = 999;
    script([textRound("Hi!")]);
    const res = await post({ ask: "hi" });
    expect(res.status).toBe(200);
    expect(rpcCalls).toBe(0);
  });
});

describe("chat under credits (the default)", () => {
  it("is free: no meter read, the turn runs", async () => {
    spend = 999;
    script([textRound("Post the night-shift story.")]);
    const res = await post({ ask: "what should I post today?" });
    expect(res.status).toBe(200);
    expect(rpcCalls).toBe(0);
  });
});

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TRIAL_BUDGET_USD, WEEKLY_BUDGET_USD } from "../budgets";
import { USAGE_MULTIPLE } from "@/lib/pricing";
import {
  billingMeter,
  budgetFor,
  meterEnv,
  meterWindow,
  percentUsed,
  readSpentFromLedger,
  spentUsd,
  usageVerdict,
  weekWindow,
} from "../meter";

/**
 * The weekly meter's math (spec 2026-12-08 §3, §4.5; phase 2 plan Task 2). Pure: no database, no clock but
 * the `now` each test passes.
 */

const at = (iso: string) => new Date(iso);
const NO_TRIAL = { trialStartedAt: null, trialEndsAt: null };

// The budgets depend on these; never let the shell running the suite decide them. A test that needs another
// value stubs it inside itself, which overrides this.
beforeEach(() => {
  vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
  vi.stubEnv("VERCEL_ENV", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("weekWindow — Monday 00:00 UTC to the next Monday", () => {
  it("a Tuesday afternoon belongs to the week that began on Monday", () => {
    expect(weekWindow(at("2026-12-08T16:19:00Z"))).toEqual({
      start: at("2026-12-07T00:00:00Z"),
      end: at("2026-12-14T00:00:00Z"),
    });
  });
  it("Monday 00:00:00.000 starts a new week", () => {
    expect(weekWindow(at("2026-12-14T00:00:00.000Z")).start).toEqual(at("2026-12-14T00:00:00Z"));
  });
  it("Sunday 23:59:59.999 is still the old week", () => {
    expect(weekWindow(at("2026-12-13T23:59:59.999Z")).start).toEqual(at("2026-12-07T00:00:00Z"));
  });
  it("crosses a year edge", () => {
    expect(weekWindow(at("2026-01-01T12:00:00Z"))).toEqual({
      start: at("2025-12-29T00:00:00Z"),
      end: at("2026-01-05T00:00:00Z"),
    });
  });
  it("crosses a leap day", () => {
    expect(weekWindow(at("2028-02-29T08:00:00Z"))).toEqual({
      start: at("2028-02-28T00:00:00Z"),
      end: at("2028-03-06T00:00:00Z"),
    });
  });
  it("is exactly seven days across a European DST change (UTC has none)", () => {
    const w = weekWindow(at("2026-03-29T01:30:00Z"));
    expect(w.start).toEqual(at("2026-03-23T00:00:00Z"));
    expect(w.end.getTime() - w.start.getTime()).toBe(7 * 86_400_000);
  });
});

describe("budgetFor — the owner-locked budgets", () => {
  it("prices each plan per week, and free at zero", () => {
    expect(WEEKLY_BUDGET_USD).toEqual({ free: 0, starter: 1.75, pro: 8.75, studio: 35 });
    expect(budgetFor({ tier: "starter", inTrial: false })).toBe(1.75);
    expect(budgetFor({ tier: "pro", inTrial: false })).toBe(8.75);
    expect(budgetFor({ tier: "studio", inTrial: false })).toBe(35);
    expect(budgetFor({ tier: "free", inTrial: false })).toBe(0);
  });
  it("keeps the plan cards' promise: each budget is Creator's times the plan's usage multiple (1× / 5× / 20×)", () => {
    for (const id of ["starter", "pro", "studio"] as const) {
      expect(WEEKLY_BUDGET_USD[id]).toBeCloseTo(WEEKLY_BUDGET_USD.starter * USAGE_MULTIPLE[id], 10);
    }
  });
  it("the trial is one $0.75 pool on every plan, Studio included", () => {
    expect(TRIAL_BUDGET_USD).toBe(0.75);
    expect(budgetFor({ tier: "studio", inTrial: true })).toBe(0.75);
    expect(budgetFor({ tier: "starter", inTrial: true })).toBe(0.75);
  });
  it("an unknown tier string from the database has no budget", () => {
    expect(budgetFor({ tier: "creator" as never, inTrial: false })).toBe(0);
  });
  it("USAGE_BUDGET_OVERRIDE_USD replaces every budget off production (the live check)", () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "0.01");
    expect(budgetFor({ tier: "studio", inTrial: false })).toBe(0.01);
    expect(budgetFor({ tier: "free", inTrial: false })).toBe(0.01);
    expect(budgetFor({ tier: "pro", inTrial: true })).toBe(0.01);
  });
  it("the override is ignored in production, and a malformed one is ignored anywhere", () => {
    vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "0.01");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(budgetFor({ tier: "studio", inTrial: false })).toBe(35);
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "lots");
    expect(budgetFor({ tier: "studio", inTrial: false })).toBe(35);
  });
});

describe("meterWindow — where spend counts from, and when it resets", () => {
  const NOW = at("2026-12-09T15:00:00Z"); // a Wednesday

  it("a paid week counts from Monday and resets next Monday", () => {
    expect(meterWindow({ tier: "starter", inTrial: false, trial: NO_TRIAL, now: NOW })).toEqual({
      budgetUsd: 1.75,
      since: at("2026-12-07T00:00:00Z"),
      resetsAt: at("2026-12-14T00:00:00Z"),
      inTrial: false,
    });
  });
  it("the trial counts from its start and 'resets' when it converts", () => {
    const trial = { trialStartedAt: at("2026-12-08T09:00:00Z"), trialEndsAt: at("2026-12-11T09:00:00Z") };
    expect(meterWindow({ tier: "pro", inTrial: true, trial, now: NOW })).toEqual({
      budgetUsd: 0.75,
      since: trial.trialStartedAt,
      resetsAt: trial.trialEndsAt,
      inTrial: true,
    });
  });
  it("the first paid week counts from the trial's end, so trial spend never eats it", () => {
    const trial = { trialStartedAt: at("2026-12-05T10:00:00Z"), trialEndsAt: at("2026-12-08T10:00:00Z") };
    const w = meterWindow({ tier: "starter", inTrial: false, trial, now: NOW });
    expect(w.since).toEqual(trial.trialEndsAt);
    expect(w.resetsAt).toEqual(at("2026-12-14T00:00:00Z"));
  });
  it("a trial that ended before this week leaves the week start alone", () => {
    const trial = { trialStartedAt: at("2026-11-20T10:00:00Z"), trialEndsAt: at("2026-11-23T10:00:00Z") };
    expect(meterWindow({ tier: "starter", inTrial: false, trial, now: NOW }).since).toEqual(at("2026-12-07T00:00:00Z"));
  });
  it("a trial end still in the future (not running: no start) never moves the window forward", () => {
    const trial = { trialStartedAt: null, trialEndsAt: at("2026-12-20T00:00:00Z") };
    expect(meterWindow({ tier: "starter", inTrial: false, trial, now: NOW }).since).toEqual(at("2026-12-07T00:00:00Z"));
  });
  it("no plan: no budget and nothing to reset", () => {
    expect(meterWindow({ tier: "free", inTrial: false, trial: NO_TRIAL, now: NOW })).toMatchObject({ budgetUsd: 0, resetsAt: null });
  });
});

describe("percentUsed — floored; 100 exactly when the next action is refused", () => {
  it("floors", () => {
    expect(percentUsed(0, 2.5)).toBe(0);
    expect(percentUsed(1.85, 2.5)).toBe(74);
    expect(percentUsed(0.006, 35)).toBe(0);
  });
  it("never reads 100 while spend is below the budget", () => {
    expect(percentUsed(2.4999, 2.5)).toBe(99);
    expect(percentUsed(0.749999, 0.75)).toBe(99);
  });
  it("reads 100 at and past the budget", () => {
    expect(percentUsed(2.5, 2.5)).toBe(100);
    expect(percentUsed(3.1, 2.5)).toBe(100);
  });
  it("no budget reads 100", () => {
    expect(percentUsed(0, 0)).toBe(100);
  });
});

describe("billingMeter and meterEnv", () => {
  it("credits unless BILLING_METER is exactly 'usd'", () => {
    vi.stubEnv("BILLING_METER", "");
    expect(billingMeter()).toBe("credits");
    vi.stubEnv("BILLING_METER", "USD");
    expect(billingMeter()).toBe("credits");
    vi.stubEnv("BILLING_METER", "usd");
    expect(billingMeter()).toBe("usd");
  });
  it("production reads production rows, whatever USAGE_METER_ENV says", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("USAGE_METER_ENV", "local");
    expect(meterEnv()).toBe("production");
  });
  it("elsewhere it reads its own rows, or USAGE_METER_ENV for the pre-flip probe", () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("USAGE_METER_ENV", "");
    expect(meterEnv()).toBe("local");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(meterEnv()).toBe("preview");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("USAGE_METER_ENV", "production");
    expect(meterEnv()).toBe("production");
  });
});

/** The database, faked: an rpc that answers `usage_usd_since` and records what it was asked. */
function rpcClient(answer: { data?: unknown; error?: { message: string } | null }) {
  const rpc = vi.fn(async (_fn: string, _args: Record<string, unknown>) => ({ data: answer.data ?? null, error: answer.error ?? null }));
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe("spentUsd — one aggregate in Postgres", () => {
  it("asks usage_usd_since for the user, the window start and the env", async () => {
    const { client, rpc } = rpcClient({ data: 1.85 });
    await expect(spentUsd(client, "u1", at("2026-12-07T00:00:00Z"), "production")).resolves.toBe(1.85);
    expect(rpc).toHaveBeenCalledWith("usage_usd_since", {
      p_user_id: "u1",
      p_since: "2026-12-07T00:00:00.000Z",
      p_env: "production",
    });
  });
  it("reads a numeric that arrives as a string", async () => {
    const { client } = rpcClient({ data: "0.019700" });
    await expect(spentUsd(client, "u1", at("2026-12-07T00:00:00Z"), "local")).resolves.toBeCloseTo(0.0197, 6);
  });
  it("defaults the env to the meter's own", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("USAGE_METER_ENV", "");
    const { client, rpc } = rpcClient({ data: 0 });
    await spentUsd(client, "u1", at("2026-12-07T00:00:00Z"));
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_env: "local" });
  });
  it("throws on a database error or a non-number, so the caller can fail open", async () => {
    await expect(spentUsd(rpcClient({ error: { message: "function missing" } }).client, "u1", at("2026-12-07T00:00:00Z"), "local")).rejects.toThrow(/usage_usd_since/);
    await expect(spentUsd(rpcClient({ data: "lots" }).client, "u1", at("2026-12-07T00:00:00Z"), "local")).rejects.toThrow();
  });
});

describe("usageVerdict — allowed while spend is below the budget", () => {
  const NOW = at("2026-12-09T15:00:00Z"); // Wednesday
  const MONDAY = at("2026-12-07T00:00:00Z");
  const NEXT_MONDAY = at("2026-12-14T00:00:00Z");
  /** The ledger, faked: answers a fixed spend and records the window it was asked for. */
  const ledger = (usd: number | Error) => {
    const asked: Array<{ userId: string; since: Date }> = [];
    const read = async (userId: string, since: Date) => {
      asked.push({ userId, since });
      if (usd instanceof Error) throw usd;
      return usd;
    };
    return { read, asked };
  };
  const creator = { userId: "u1", tier: "starter" as const, inTrial: false, trial: NO_TRIAL, now: NOW, enforced: true };

  it("Creator at $1.30 of $1.75: allowed, 74%, resets next Monday", async () => {
    const { read, asked } = ledger(1.3);
    expect(await usageVerdict(creator, read)).toEqual({
      enforced: true,
      allowed: true,
      percentUsed: 74,
      resetsAt: NEXT_MONDAY,
      inTrial: false,
      tier: "starter",
      reason: null,
      since: MONDAY,
    });
    expect(asked).toEqual([{ userId: "u1", since: MONDAY }]);
  });
  it("Creator at exactly $1.75: refused, 100%, the allowance wall", async () => {
    const v = await usageVerdict(creator, ledger(1.75).read);
    expect(v).toMatchObject({ allowed: false, percentUsed: 100, reason: "allowance" });
  });
  it("a single action may push past 100% — it was admitted below it", async () => {
    expect(await usageVerdict(creator, ledger(1.74).read)).toMatchObject({ allowed: true, percentUsed: 99 });
  });
  it("the trial pool: $0.74 of $0.75 counted from the trial's start", async () => {
    const trial = { trialStartedAt: at("2026-12-08T09:00:00Z"), trialEndsAt: at("2026-12-11T09:00:00Z") };
    const { read, asked } = ledger(0.74);
    const v = await usageVerdict({ ...creator, tier: "pro", inTrial: true, trial }, read);
    expect(v).toMatchObject({ allowed: true, percentUsed: 98, inTrial: true, resetsAt: trial.trialEndsAt });
    expect(asked[0]!.since).toEqual(trial.trialStartedAt);
  });
  it("no plan: refused without reading the ledger", async () => {
    const { read, asked } = ledger(0);
    const v = await usageVerdict({ ...creator, tier: "free" }, read);
    expect(v).toMatchObject({ allowed: false, percentUsed: 100, reason: "allowance", resetsAt: null });
    expect(asked).toEqual([]);
  });
  it("an upgrade lowers the percentage at once (same spend, Pro's budget)", async () => {
    expect(await usageVerdict({ ...creator, tier: "pro" }, ledger(2.6).read)).toMatchObject({ allowed: true, percentUsed: 29 });
  });
  it("a downgrade can leave a user above 100% until Monday", async () => {
    expect(await usageVerdict(creator, ledger(3).read)).toMatchObject({ allowed: false, percentUsed: 100 });
  });
  it("Studio has a weekly wall now, not a fair-use day", async () => {
    expect(await usageVerdict({ ...creator, tier: "studio" }, ledger(35).read)).toMatchObject({ allowed: false, reason: "allowance" });
  });
  it("a converted trial's first week counts from the trial's end", async () => {
    const trial = { trialStartedAt: at("2026-12-05T10:00:00Z"), trialEndsAt: at("2026-12-08T10:00:00Z") };
    const { read, asked } = ledger(0.1);
    await usageVerdict({ ...creator, trial }, read);
    expect(asked[0]!.since).toEqual(trial.trialEndsAt);
  });
  it("fails OPEN when the ledger cannot be read, and says so in the log", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await usageVerdict(creator, ledger(new Error("conn lost")).read)).toMatchObject({ allowed: true, percentUsed: 0, reason: null });
      expect(errors).toHaveBeenCalledOnce();
      const line = String(errors.mock.calls[0]?.[0]);
      expect(line).toContain("billing.meter");
      expect(line).toContain("conn lost");
    } finally {
      errors.mockRestore();
    }
  });
  it("the real reader fails open too when the service client cannot even be built", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await usageVerdict(creator)).toMatchObject({ allowed: true, percentUsed: 0, reason: null });
      expect(errors).toHaveBeenCalledOnce();
    } finally {
      errors.mockRestore();
    }
  });
  it("the real reader rejects, and never throws at the call, when the service client cannot be built", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    let pending: Promise<number> | undefined;
    expect(() => {
      pending = readSpentFromLedger("u1", MONDAY);
    }).not.toThrow();
    await expect(pending).rejects.toThrow();
  });
  it("reports the caller's enforcement, honestly, either way", async () => {
    expect(await usageVerdict({ ...creator, enforced: false }, ledger(9).read)).toMatchObject({ enforced: false, allowed: false });
  });
});

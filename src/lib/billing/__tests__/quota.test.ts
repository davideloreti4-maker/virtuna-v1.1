import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  checkCreditQuota,
  currentPeriodStart,
  currentUtcDayStart,
  isQuotaEnforced,
  isTrialActive,
  nextPeriodReset,
  type TrialWindow,
} from "../quota";
import { CREDIT_COSTS, DEMO_CREDITS, UNLIMITED_DAILY_CREDIT_CEILING } from "@/lib/pricing";

/**
 * The credit meter. The properties that matter:
 *   1. INERT until BILLING_ENFORCE_QUOTA=true (no Whop plans exist yet, so enforcing would
 *      lock out every existing user — all of whom are tier `free`),
 *   2. it FAILS OPEN — a flaky count must never cost a paying customer their action,
 *   3. the $1 TRIAL POOL (100 credits, every plan) wins over the plan's allowance — the leech
 *      guard. Without it $1 buys 1,500 Pro credits, or unlimited on Studio,
 *   4. admission is COST-AWARE: 3 credits left affords a 1-credit hooks pack, not a
 *      10-credit Reading, and
 *   5. "unlimited" (Studio) sits on a fair-use daily ceiling, not on nothing.
 */

const READING = CREDIT_COSTS.score; // 10
const HOOKS = CREDIT_COSTS.hooks; // 1

/**
 * A Supabase stub for the three meter paths:
 *   rpc            — `credits_used_since` (the real meter),
 *   readingEvents  — the ledger HEAD-count fallback (credits migration missing),
 *   analysisResults— the legacy count (ledger missing entirely).
 * "missing" = the relevant migration has not been applied; "boom" = a real error.
 */
function stubClient(opts: {
  rpc?: number | "missing" | "boom";
  readingEvents?: number | "missing" | "boom";
  analysisResults?: number;
  /** Delivered runs of the demo action — the ledger HEAD count `countActionRuns` awaits. */
  priorRuns?: number | "missing" | "boom";
}) {
  const rpc = vi.fn((_fn: string, _args: Record<string, unknown>) => {
    if (opts.rpc === "missing") {
      return Promise.resolve({
        data: null,
        error: { code: "PGRST202", message: "function credits_used_since not found" },
      });
    }
    if (opts.rpc === "boom") {
      return Promise.resolve({ data: null, error: { code: "08006", message: "conn lost" } });
    }
    return Promise.resolve({ data: opts.rpc ?? 0, error: null });
  });

  const calls: string[] = [];
  const builderFor = (table: string) => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    /**
     * The demo's run count has no terminal call — a HEAD count is awaited off the builder
     * itself — so the builder has to be a thenable.
     */
    then: vi.fn((resolve: (v: unknown) => void) => {
      if (opts.priorRuns === "missing") {
        return resolve({
          count: null,
          error: { code: "42P01", message: 'relation "reading_events" does not exist' },
        });
      }
      if (opts.priorRuns === "boom") {
        return resolve({ count: null, error: { code: "08006", message: "conn lost" } });
      }
      return resolve({ count: opts.priorRuns ?? 0, error: null });
    }),
    gte: vi.fn(() => {
      if (table === "reading_events") {
        if (opts.readingEvents === "missing") {
          return Promise.resolve({
            count: null,
            error: { code: "42P01", message: 'relation "reading_events" does not exist' },
          });
        }
        if (opts.readingEvents === "boom") {
          return Promise.resolve({ count: null, error: { code: "08006", message: "conn lost" } });
        }
        return Promise.resolve({ count: opts.readingEvents ?? 0, error: null });
      }
      return Promise.resolve({ count: opts.analysisResults ?? 0, error: null });
    }),
  });

  const builders: Record<string, ReturnType<typeof builderFor>> = {};
  const client = {
    rpc,
    from: vi.fn((table: string) => {
      calls.push(table);
      builders[table] ??= builderFor(table);
      return builders[table]!;
    }),
  } as unknown as SupabaseClient;

  return { client, rpc, calls, builders };
}

/**
 * The meter takes the USER, not a user id: `is_anonymous` decides which allowance applies, so
 * it travels with the identity instead of as an optional argument a route can forget (which is
 * exactly what eleven of twelve paid routes did).
 */
const U1 = { id: "u1" };
const ANON = { id: "anon", is_anonymous: true };

const NOW = new Date("2026-07-13T12:00:00Z");
/** A trial that started an hour ago and runs the full 7 days. */
const ACTIVE_TRIAL: TrialWindow = {
  trialStartedAt: new Date("2026-07-13T11:00:00Z"),
  trialEndsAt: new Date("2026-07-20T11:00:00Z"),
};
/** A trial that has already converted. */
const EXPIRED_TRIAL: TrialWindow = {
  trialStartedAt: new Date("2026-07-01T10:00:00Z"),
  trialEndsAt: new Date("2026-07-04T10:00:00Z"),
};
const NO_TRIAL: TrialWindow = { trialStartedAt: null, trialEndsAt: null };

const ORIGINAL_FLAG = process.env.BILLING_ENFORCE_QUOTA;

beforeEach(() => {
  process.env.BILLING_ENFORCE_QUOTA = "true"; // enforcement ON unless a test says otherwise
});
afterEach(() => {
  process.env.BILLING_ENFORCE_QUOTA = ORIGINAL_FLAG;
  vi.restoreAllMocks();
});

describe("the $1 trial pool — 100 credits, every plan (leech guard)", () => {
  it("caps a Creator trial at 100 credits, not the plan's 500", async () => {
    const { client: c1 } = stubClient({ rpc: 90 });
    const at90 = await checkCreditQuota(c1, U1, "starter", "score", READING, ACTIVE_TRIAL, NOW);
    expect(at90.limit).toBe(100);
    expect(at90.inTrial).toBe(true);
    expect(at90.allowed).toBe(true); // 90 + 10 fits exactly

    const { client: c2 } = stubClient({ rpc: 91 });
    const at91 = await checkCreditQuota(c2, U1, "starter", "score", READING, ACTIVE_TRIAL, NOW);
    expect(at91.allowed).toBe(false); // the 11th Reading of a $1 trial is refused
    expect(at91.reason).toBe("allowance");
  });

  it("caps a Pro trial at 100, not 1,500 — $1 must not buy ~$22 of engine spend", async () => {
    const { client } = stubClient({ rpc: 100 });
    const verdict = await checkCreditQuota(client, U1, "pro", "score", READING, ACTIVE_TRIAL, NOW);
    expect(verdict.limit).toBe(100);
    expect(verdict.allowed).toBe(false);
  });

  it("caps a STUDIO trial at 100 — 'unlimited' must never leak into a trial", async () => {
    // The nastiest hole: Studio's allowance is null (unlimited), and null routes to the
    // fair-use path. If the trial cap did not win, $1 would buy 300 credits every day.
    const { client } = stubClient({ rpc: 100 });
    const verdict = await checkCreditQuota(client, U1, "studio", "score", READING, ACTIVE_TRIAL, NOW);
    expect(verdict.limit).toBe(100);
    expect(verdict.inTrial).toBe(true);
    expect(verdict.allowed).toBe(false);
  });

  it("counts the trial pool from the TRIAL's start, not the 1st of the month", async () => {
    const { client, rpc } = stubClient({ rpc: 0 });
    await checkCreditQuota(client, U1, "pro", "score", READING, ACTIVE_TRIAL, NOW);
    expect(rpc).toHaveBeenCalledWith("credits_used_since", {
      p_user_id: "u1",
      p_since: ACTIVE_TRIAL.trialStartedAt!.toISOString(),
    });
  });

  it("hands back the FULL plan allowance once the trial has converted", async () => {
    const { client } = stubClient({ rpc: 600 });
    const verdict = await checkCreditQuota(client, U1, "pro", "score", READING, EXPIRED_TRIAL, NOW);
    expect(verdict.inTrial).toBe(false);
    expect(verdict.limit).toBe(1500); // not 100 — a paying Pro is not still on the trial pool
    expect(verdict.allowed).toBe(true);
  });

  it("restores Studio's unlimited (fair-use) after the trial converts", async () => {
    const { client } = stubClient({ rpc: 0 });
    const verdict = await checkCreditQuota(client, U1, "studio", "score", READING, EXPIRED_TRIAL, NOW);
    expect(verdict.limit).toBeNull();
    expect(verdict.allowed).toBe(true);
  });
});

describe("trial window", () => {
  it("is active only between its start and end", () => {
    expect(isTrialActive(ACTIVE_TRIAL, NOW)).toBe(true);
    expect(isTrialActive(EXPIRED_TRIAL, NOW)).toBe(false);
    expect(isTrialActive(NO_TRIAL, NOW)).toBe(false);
    // The instant it ends, it is over.
    expect(isTrialActive(ACTIVE_TRIAL, ACTIVE_TRIAL.trialEndsAt!)).toBe(false);
  });
});

describe("monthly allowances (outside a trial)", () => {
  it("allows a Creator their 500th credit and blocks the 501st", async () => {
    const { client: c1 } = stubClient({ rpc: 490 });
    const at490 = await checkCreditQuota(c1, U1, "starter", "score", READING, NO_TRIAL, NOW);
    expect(at490.allowed).toBe(true);
    expect(at490.limit).toBe(500);

    const { client: c2 } = stubClient({ rpc: 491 });
    const at491 = await checkCreditQuota(c2, U1, "starter", "score", READING, NO_TRIAL, NOW);
    expect(at491.allowed).toBe(false);
    expect(at491.reason).toBe("allowance");
  });

  it("is COST-AWARE: 3 credits left affords a hooks pack, not a Reading", async () => {
    const { client: c1 } = stubClient({ rpc: 497 });
    const hooks = await checkCreditQuota(c1, U1, "starter", "hooks", HOOKS, NO_TRIAL, NOW);
    expect(hooks.allowed).toBe(true); // 497 + 1 ≤ 500

    const { client: c2 } = stubClient({ rpc: 497 });
    const reading = await checkCreditQuota(c2, U1, "starter", "score", READING, NO_TRIAL, NOW);
    expect(reading.allowed).toBe(false); // 497 + 10 > 500
  });

  it("gives Pro 1,500", async () => {
    const { client: c1 } = stubClient({ rpc: 1490 });
    expect((await checkCreditQuota(c1, U1, "pro", "score", READING, NO_TRIAL, NOW)).allowed).toBe(true);
    const { client: c2 } = stubClient({ rpc: 1491 });
    expect((await checkCreditQuota(c2, U1, "pro", "score", READING, NO_TRIAL, NOW)).allowed).toBe(false);
  });

  it("blocks `free` at zero — there is no free plan to farm", async () => {
    const { client } = stubClient({ rpc: 0 });
    const verdict = await checkCreditQuota(client, U1, "free", "hooks", HOOKS, NO_TRIAL, NOW);
    expect(verdict.limit).toBe(0);
    expect(verdict.allowed).toBe(false);
  });
});

/**
 * SPEC 6a — the refusal a paywall catches. A signed-in user with no trial and no plan is refused
 * every paid action with `trial_required` (the funnel's `openPaywall` listens for exactly that
 * reason). It used to be `allowance` — a zero balance — which no paywall was listening for.
 */
describe("a signed-in user with no trial and no plan → trial_required (spec 6a)", () => {
  const PAID_ACTIONS = [
    ["score", READING],
    ["hooks", HOOKS],
    ["ideas", CREDIT_COSTS.ideas],
    ["script", CREDIT_COSTS.script],
    ["explore_scrape", CREDIT_COSTS.explore_scrape],
  ] as const;

  for (const [action, cost] of PAID_ACTIONS) {
    it(`refuses "${action}" with trial_required, used 0, limit 0`, async () => {
      const { client } = stubClient({ rpc: 0 });
      const verdict = await checkCreditQuota(client, U1, "free", action, cost, NO_TRIAL, NOW);
      expect(verdict.allowed).toBe(false);
      expect(verdict.reason).toBe("trial_required");
      expect(verdict.used).toBe(0);
      expect(verdict.limit).toBe(0);
      expect(verdict.isDemo).toBe(false);
      expect(verdict.inTrial).toBe(false);
    });
  }

  it("refuses whatever the action costs — even a zero-priced check", async () => {
    const { client } = stubClient({ rpc: 0 });
    const verdict = await checkCreditQuota(client, U1, "free", "hooks", 0, NO_TRIAL, NOW);
    expect(verdict.allowed).toBe(false);
    expect(verdict.reason).toBe("trial_required");
  });

  it("does not read the meter — it is a door, not a balance", async () => {
    // Recorded spend from an old trial must not turn this into a balance question (or put a
    // non-zero `used` on a wall that is about having no plan at all).
    const { client, rpc } = stubClient({ rpc: 250 });
    const verdict = await checkCreditQuota(client, U1, "free", "score", READING, NO_TRIAL, NOW);
    expect(rpc).not.toHaveBeenCalled();
    expect(verdict.used).toBe(0);
  });

  it("a user whose trial ended without a plan gets the same reason", async () => {
    const { client } = stubClient({ rpc: 40 });
    const verdict = await checkCreditQuota(client, U1, "free", "score", READING, EXPIRED_TRIAL, NOW);
    expect(verdict.reason).toBe("trial_required");
    expect(verdict.allowed).toBe(false);
    expect(verdict.used).toBe(0);
    expect(verdict.limit).toBe(0);
  });

  it("leaves a trial user on the trial pool", async () => {
    const { client } = stubClient({ rpc: 95 });
    const verdict = await checkCreditQuota(client, U1, "starter", "score", READING, ACTIVE_TRIAL, NOW);
    expect(verdict.inTrial).toBe(true);
    expect(verdict.limit).toBe(100);
    expect(verdict.reason).toBe("allowance");
  });

  it("leaves a paying user on their allowance", async () => {
    const { client } = stubClient({ rpc: 495 });
    const verdict = await checkCreditQuota(client, U1, "starter", "score", READING, NO_TRIAL, NOW);
    expect(verdict.limit).toBe(500);
    expect(verdict.used).toBe(495);
    expect(verdict.reason).toBe("allowance");
  });

  it("leaves the anonymous visitor on the demo", async () => {
    const { client } = stubClient({ rpc: 0, priorRuns: 0 });
    const test = await checkCreditQuota(client, ANON, "free", "score", READING, NO_TRIAL, NOW);
    expect(test.isDemo).toBe(true);
    expect(test.allowed).toBe(true);
    expect(test.limit).toBe(DEMO_CREDITS);

    const { client: c2 } = stubClient({ rpc: 0 });
    const other = await checkCreditQuota(c2, ANON, "free", "hooks", HOOKS, NO_TRIAL, NOW);
    expect(other.isDemo).toBe(true);
    expect(other.reason).toBe("trial_required");
    expect(other.limit).toBe(DEMO_CREDITS);
  });

  it("keeps enforcement as it is: flag off → enforced=false, so the route lets it through", async () => {
    process.env.BILLING_ENFORCE_QUOTA = "false";
    const { client } = stubClient({ rpc: 0 });
    const verdict = await checkCreditQuota(client, U1, "free", "score", READING, NO_TRIAL, NOW);
    expect(verdict.enforced).toBe(false);
    // The honest answer is still recorded, as for every other wall.
    expect(verdict.allowed).toBe(false);
    expect(verdict.reason).toBe("trial_required");
  });
});

describe("Studio 'unlimited' — the fair-use daily ceiling", () => {
  it("allows up to the ceiling and refuses past it, with reason=fair_use", async () => {
    const { client: c1 } = stubClient({ rpc: UNLIMITED_DAILY_CREDIT_CEILING - READING });
    const atCeiling = await checkCreditQuota(c1, U1, "studio", "score", READING, NO_TRIAL, NOW);
    expect(atCeiling.allowed).toBe(true); // 290 + 10 = 300 fits exactly
    expect(atCeiling.limit).toBeNull(); // still sold as unlimited

    const { client: c2 } = stubClient({ rpc: UNLIMITED_DAILY_CREDIT_CEILING - READING + 1 });
    const past = await checkCreditQuota(c2, U1, "studio", "score", READING, NO_TRIAL, NOW);
    expect(past.allowed).toBe(false);
    expect(past.reason).toBe("fair_use"); // the paywall says "resets at midnight UTC", not "upgrade"
  });

  it("measures TODAY (midnight UTC), not the billing period", async () => {
    const { client, rpc } = stubClient({ rpc: 0 });
    await checkCreditQuota(client, U1, "studio", "score", READING, NO_TRIAL, NOW);
    expect(rpc).toHaveBeenCalledWith("credits_used_since", {
      p_user_id: "u1",
      p_since: "2026-07-13T00:00:00.000Z",
    });
  });

  it("fails OPEN when the fair-use count blows up", async () => {
    const { client } = stubClient({ rpc: "boom" });
    const verdict = await checkCreditQuota(client, U1, "studio", "score", READING, NO_TRIAL, NOW);
    expect(verdict.allowed).toBe(true);
  });
});

describe("safety", () => {
  it("FAILS OPEN when the count blows up — a DB blip must not cost a paid action", async () => {
    const { client } = stubClient({ rpc: "boom" });
    const verdict = await checkCreditQuota(client, U1, "starter", "score", READING, NO_TRIAL, NOW);
    expect(verdict.allowed).toBe(true);
  });

  it("is INERT while the flag is off: it still measures, but reports enforced=false", async () => {
    process.env.BILLING_ENFORCE_QUOTA = "false";
    const { client } = stubClient({ rpc: 9999 });
    const verdict = await checkCreditQuota(client, U1, "starter", "score", READING, NO_TRIAL, NOW);
    expect(isQuotaEnforced()).toBe(false);
    expect(verdict.enforced).toBe(false); // → the route lets it through
    expect(verdict.allowed).toBe(false); // → but the truth is still recorded
    expect(verdict.used).toBe(9999);
  });
});

describe("billing period", () => {
  it("falls back to the 1st of the calendar month when there is no subscription to anchor to", () => {
    expect(currentPeriodStart(new Date("2026-07-13T09:41:00Z")).toISOString()).toBe(
      "2026-07-01T00:00:00.000Z"
    );
  });

  it("anchors on the BILLING date, not the 1st — subscribe on the 28th and you get one month", () => {
    // The bug this replaces: the period reset on the 1st, so someone who subscribed on the 28th
    // got a whole fresh allowance three days later, every month, for free.
    const renews = new Date("2026-08-28T14:30:00Z");

    // The 30th: this period began on the 28th of THIS month.
    expect(currentPeriodStart(new Date("2026-07-30T09:00:00Z"), renews).toISOString()).toBe(
      "2026-07-28T14:30:00.000Z"
    );

    // The 5th: the anchor has not come round yet this month, so the period began LAST month.
    expect(currentPeriodStart(new Date("2026-07-05T09:00:00Z"), renews).toISOString()).toBe(
      "2026-06-28T14:30:00.000Z"
    );
  });

  it("does not roll over early on the renewal day itself", () => {
    // Renewal at 14:00; at 09:00 that morning the period has NOT reset yet. Anchoring at
    // midnight would hand out the next allowance up to a day early.
    const renews = new Date("2026-07-28T14:00:00Z");
    expect(currentPeriodStart(new Date("2026-07-28T09:00:00Z"), renews).toISOString()).toBe(
      "2026-06-28T14:00:00.000Z"
    );
    // ...and at 14:00 sharp it does.
    expect(currentPeriodStart(new Date("2026-07-28T14:00:00Z"), renews).toISOString()).toBe(
      "2026-07-28T14:00:00.000Z"
    );
  });

  it("clamps a 31st anchor into short months instead of spilling into the next one", () => {
    const renews = new Date("2026-01-31T00:00:00Z");
    // February has no 31st: the period starts on the 28th, NOT on 3 March.
    expect(currentPeriodStart(new Date("2026-02-27T12:00:00Z"), renews).toISOString()).toBe(
      "2026-01-31T00:00:00.000Z"
    );
    expect(currentPeriodStart(new Date("2026-03-01T12:00:00Z"), renews).toISOString()).toBe(
      "2026-02-28T00:00:00.000Z"
    );
  });

  it("walks back to the most recent anchor even when current_period_end is stale", () => {
    // A row Whop hasn't refreshed. Naively doing "period end minus one month" would open a
    // window months wide and let a customer's usage accumulate against one allowance.
    const stale = new Date("2026-03-10T00:00:00Z");
    expect(currentPeriodStart(new Date("2026-07-13T00:00:00Z"), stale).toISOString()).toBe(
      "2026-07-10T00:00:00.000Z"
    );
  });

  it("counts the plan's allowance from the billing anchor", async () => {
    const { client, rpc } = stubClient({ rpc: 0 });
    await checkCreditQuota(
      client,
      U1,
      "starter",
      "score",
      READING,
      NO_TRIAL,
      NOW,
      new Date("2026-07-28T14:00:00Z")
    );
    expect(rpc).toHaveBeenCalledWith("credits_used_since", {
      p_user_id: "u1",
      p_since: "2026-06-28T14:00:00.000Z",
    });
  });

  it("tells an ANNUAL plan its next MONTHLY reset, not the yearly renewal", async () => {
    // Whop's renewal is a year out; the allowance resets on the same day-of-month every month.
    const yearOut = new Date("2027-06-28T14:00:00Z");
    const { client } = stubClient({ rpc: 0 });
    const verdict = await checkCreditQuota(client, U1, "starter", "score", READING, NO_TRIAL, NOW, yearOut);
    expect(verdict.periodStart.toISOString()).toBe("2026-06-28T14:00:00.000Z");
    expect(verdict.renewsAt?.toISOString()).toBe("2026-07-28T14:00:00.000Z");
  });

  it("keeps a MONTHLY plan's reset at its renewal (unchanged)", async () => {
    const renews = new Date("2026-07-28T14:00:00Z");
    const { client } = stubClient({ rpc: 0 });
    const verdict = await checkCreditQuota(client, U1, "starter", "score", READING, NO_TRIAL, NOW, renews);
    expect(verdict.renewsAt?.toISOString()).toBe(renews.toISOString());
  });

  it("keeps a TRIAL's reset at the day it converts (unchanged)", async () => {
    const { client } = stubClient({ rpc: 0 });
    const verdict = await checkCreditQuota(
      client,
      U1,
      "starter",
      "score",
      READING,
      ACTIVE_TRIAL,
      NOW,
      new Date("2027-07-20T11:00:00Z")
    );
    expect(verdict.renewsAt?.toISOString()).toBe(ACTIVE_TRIAL.trialEndsAt!.toISOString());
  });

  it("caps the next reset at the renewal, clamps short months, and is null with no row", () => {
    // The last month of an annual plan: the next anchor IS the renewal.
    expect(nextPeriodReset(new Date("2027-06-01T00:00:00Z"), new Date("2027-06-28T14:00:00Z"))?.toISOString()).toBe(
      "2027-06-28T14:00:00.000Z"
    );
    // A 31st anchor: January's period runs to 28 Feb, not 3 March.
    expect(nextPeriodReset(new Date("2027-02-05T00:00:00Z"), new Date("2027-12-31T00:00:00Z"))?.toISOString()).toBe(
      "2027-02-28T00:00:00.000Z"
    );
    // A stale renewal (already past) is returned as before.
    const stale = new Date("2026-03-10T00:00:00Z");
    expect(nextPeriodReset(new Date("2026-07-13T00:00:00Z"), stale)?.toISOString()).toBe(stale.toISOString());
    expect(nextPeriodReset(NOW, null)).toBeNull();
  });

  it("computes midnight UTC for the fair-use window", () => {
    expect(currentUtcDayStart(new Date("2026-07-13T23:59:59Z")).toISOString()).toBe(
      "2026-07-13T00:00:00.000Z"
    );
    expect(currentUtcDayStart(new Date("2026-07-13T00:00:00Z")).toISOString()).toBe(
      "2026-07-13T00:00:00.000Z"
    );
  });
});

describe("the meter's fallback chain — RPC → ledger count × 10 → legacy count × 10", () => {
  it("sums credits via the RPC and never touches a table when it answers", async () => {
    const { client, calls } = stubClient({ rpc: 37 });
    const verdict = await checkCreditQuota(client, U1, "starter", "score", READING, NO_TRIAL, NOW);
    expect(verdict.used).toBe(37);
    expect(calls).toEqual([]); // no table reads on the happy path
  });

  it("falls back to ledger COUNT × 10 when the credits migration is missing", async () => {
    // Every pre-credits ledger row was a full Reading, so count × 10 is exact, not a guess.
    const { client, calls, builders } = stubClient({ rpc: "missing", readingEvents: 3 });
    const verdict = await checkCreditQuota(client, U1, "starter", "score", READING, NO_TRIAL, NOW);
    expect(calls).toContain("reading_events");
    expect(calls).not.toContain("analysis_results");
    expect(builders.reading_events!.eq).toHaveBeenCalledWith("billed", true);
    expect(verdict.used).toBe(30);
  });

  it("falls back to the legacy analysis_results count × 10 when the ledger doesn't exist", async () => {
    const { client, calls } = stubClient({
      rpc: "missing",
      readingEvents: "missing",
      analysisResults: 12,
    });
    const verdict = await checkCreditQuota(client, U1, "starter", "score", READING, NO_TRIAL, NOW);
    expect(calls).toEqual(["reading_events", "analysis_results"]);
    expect(verdict.used).toBe(120);
    expect(verdict.allowed).toBe(true); // 120 + 10 ≤ 500
  });

  it("does NOT substitute a fallback for a real ledger error — it fails open instead", async () => {
    // Silently swapping in a different (higher) number could block a customer who is within
    // their plan. A transient error must cost us an action, never them.
    const { client, calls } = stubClient({ rpc: "missing", readingEvents: "boom" });
    const verdict = await checkCreditQuota(client, U1, "starter", "score", READING, NO_TRIAL, NOW);
    expect(calls).not.toContain("analysis_results");
    expect(verdict.allowed).toBe(true);
    expect(verdict.used).toBe(0);
  });
});

/**
 * THE DEMO ENTITLEMENT — the `/go` funnel's ONE free run.
 *
 * The funnel signs a cold visitor in anonymously and hands them the REAL platform, so the free
 * half of the wall is a genuine engine run we pay for. Owner: the demo is free, the trial
 * unlocks the platform. Three properties carry the money:
 *
 *   1. it is a RUN, not a wallet. It used to be DEMO_CREDITS (10 = one Test's price) checked as
 *      `used + cost <= limit`, so one 1-credit Ideas tap made it 11 > 10 and the free Test was
 *      refused permanently. Credits spent can no longer foreclose it — only a delivered Test.
 *   2. an anonymous visitor is tier `free` (allowance 0), so WITHOUT the entitlement the
 *      funnel's own free run is refused the instant enforcement flips on for the Whop launch.
 *   3. it holds whether or not BILLING_ENFORCE_QUOTA is set. That flag exists so real customers
 *      are not locked out before the plans are buyable — it says nothing about how much free
 *      engine spend an unauthenticated stranger may trigger, and anonymous users are unbounded
 *      in number.
 */
describe("the demo entitlement (/go funnel)", () => {
  it("gives an anonymous visitor one Reading, not tier free's zero", async () => {
    const { client } = stubClient({ priorRuns: 0 });
    const verdict = await checkCreditQuota(client, ANON, "free", "score", READING, NO_TRIAL, NOW);
    expect(verdict.limit).toBe(DEMO_CREDITS);
    expect(verdict.allowed).toBe(true);
    expect(verdict.isDemo).toBe(true);
    expect(verdict.used).toBe(0);
  });

  it("refuses the SECOND run — the free test is one, not unlimited", async () => {
    const { client } = stubClient({ priorRuns: 1 });
    const verdict = await checkCreditQuota(client, ANON, "free", "score", READING, NO_TRIAL, NOW);
    expect(verdict.allowed).toBe(false);
    expect(verdict.reason).toBe("demo_used");
    expect(verdict.used).toBe(DEMO_CREDITS); // the wall stays in credit units
  });

  it("counts DELIVERED runs of the demo action, billed, and nothing else", async () => {
    // `mode` + `billed` are the filter: a hooks pack (mode 'hooks') and an unbilled comp must
    // not read as the visitor's free Test.
    const { client, builders, calls } = stubClient({ priorRuns: 0 });
    await checkCreditQuota(client, ANON, "free", "score", READING, NO_TRIAL, NOW);
    expect(calls).toContain("reading_events");
    expect(builders.reading_events!.eq).toHaveBeenCalledWith("mode", "score");
    expect(builders.reading_events!.eq).toHaveBeenCalledWith("billed", true);
  });

  it("does not measure CREDITS at all — spend cannot foreclose the free test", async () => {
    // The headline bug, at the meter: 9,999 credits recorded and the Test still runs, because
    // the entitlement is a run count. The old wallet refused at 1.
    const { client, rpc } = stubClient({ rpc: 9_999, priorRuns: 0 });
    const verdict = await checkCreditQuota(client, ANON, "free", "score", READING, NO_TRIAL, NOW);
    expect(verdict.allowed).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses every OTHER action with trial_required, and without a count", async () => {
    const { client, rpc, calls } = stubClient({ priorRuns: 0 });
    const verdict = await checkCreditQuota(client, ANON, "free", "ideas", HOOKS, NO_TRIAL, NOW);
    expect(verdict.allowed).toBe(false);
    expect(verdict.reason).toBe("trial_required");
    expect(verdict.used).toBe(0); // a refused Ideas tap spends nothing
    expect(rpc).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it("CAPS the demo even with BILLING_ENFORCE_QUOTA off — the money guard", async () => {
    // The regression this whole block exists for. With the flag off (its state today), the
    // old code reported enforced:false and every caller let the request through, so a
    // stranger could trigger unbounded engine runs on the one page built to attract them.
    process.env.BILLING_ENFORCE_QUOTA = "false";
    const { client } = stubClient({ priorRuns: 1 });
    const verdict = await checkCreditQuota(client, ANON, "free", "score", READING, NO_TRIAL, NOW);
    expect(verdict.enforced).toBe(true);
    expect(verdict.allowed).toBe(false);
  });

  it("hands an anonymous visitor who has PAID the TRIAL pool, not the demo", async () => {
    // The funnel's post-checkout, pre-claim window: the subscription is stamped while the
    // session is still anonymous. Reading the demo onto them would refuse the verdict they
    // just bought, and refuse it at 10 credits instead of the trial's 100.
    const { client } = stubClient({ rpc: 0 });
    const verdict = await checkCreditQuota(
      client,
      ANON,
      "starter",
      "simulate",
      CREDIT_COSTS.simulate,
      ACTIVE_TRIAL,
      NOW
    );
    expect(verdict.isDemo).toBe(false);
    expect(verdict.inTrial).toBe(true);
    expect(verdict.limit).toBe(100);
    expect(verdict.allowed).toBe(true);
    // …and still metered, flag or no flag: $1 without an email must not buy the engine.
    expect(verdict.enforced).toBe(true);
  });

  it("leaves signed-up free-tier users alone — the entitlement is anonymous-only", async () => {
    // Blast-radius guard: every existing user is tier `free`. Widening the allowance in
    // creditAllowanceFor instead of keying on is_anonymous would have handed all of them
    // free engine runs.
    const { client } = stubClient({ rpc: 0 });
    const verdict = await checkCreditQuota(client, U1, "free", "score", READING, NO_TRIAL, NOW);
    expect(verdict.limit).toBe(0);
    expect(verdict.allowed).toBe(false);
    expect(verdict.isDemo).toBe(false);
  });

  it("fails CLOSED for the demo when the meter breaks (it fails OPEN for customers)", async () => {
    // Asymmetric on purpose: failing open here would hand EVERY visitor unlimited runs for
    // as long as the ledger is down. Losing conversions is the cheaper failure.
    const { client } = stubClient({ rpc: "boom", readingEvents: "boom", priorRuns: "boom" });
    const demo = await checkCreditQuota(client, ANON, "free", "score", READING, NO_TRIAL, NOW);
    expect(demo.allowed).toBe(false);
    expect(demo.reason).toBe("demo_used");

    const customer = await checkCreditQuota(client, U1, "starter", "score", READING, NO_TRIAL, NOW);
    expect(customer.allowed).toBe(true);
  });

  it("falls back to the legacy analysis count when the ledger table does not exist", async () => {
    // Pre-ledger migration state: one Reading = one analysis_results row. A visitor with a row
    // has had their run.
    const { client, calls } = stubClient({ priorRuns: "missing", analysisResults: 1 });
    const verdict = await checkCreditQuota(client, ANON, "free", "score", READING, NO_TRIAL, NOW);
    expect(calls).toEqual(["reading_events", "analysis_results"]);
    expect(verdict.allowed).toBe(false);
    expect(verdict.reason).toBe("demo_used");
  });
});

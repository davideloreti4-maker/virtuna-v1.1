import { describe, it, expect } from "vitest";

import {
  ACTIVATION_ACTION,
  BILLABLE_ACTIONS,
  DEMO_ACTION,
  PLANS,
  TRIAL,
  getPlan,
  isPaidPlanId,
  usageLabel,
} from "@/lib/pricing";

/**
 * The pricing SSOT is owner-locked. These tests are the contract: if someone changes a price, a
 * tier id, the trial, or the list of billable actions, they have to change this file too — which
 * is exactly the friction we want on what customers are charged.
 */
describe("pricing — owner-locked plans", () => {
  it("sells exactly three paid plans at $49 / $99 / $399", () => {
    expect(PLANS.map((p) => p.price)).toEqual(["$49", "$99", "$399"]);
    expect(PLANS.map((p) => p.monthlyPriceUsd)).toEqual([49, 99, 399]);
  });

  it("names them Creator · Pro · Studio (public names, not tier ids)", () => {
    expect(PLANS.map((p) => p.name)).toEqual(["Creator", "Pro", "Studio"]);
    // The persisted ids stay starter/pro/studio — `starter` IS "Creator".
    expect(PLANS.map((p) => p.id)).toEqual(["starter", "pro", "studio"]);
  });

  it("sells the `starter` id as 'Creator' — the one id whose name differs", () => {
    // The only place the id/name split can actually bite: a regression here means a
    // customer sees "Starter" on a $49 plan we market as Creator. (`pro` and `studio`
    // share their word with their id by design, so they need no such guard.)
    expect(getPlan("starter").name).toBe("Creator");
    expect(PLANS.map((p) => p.name)).not.toContain("Starter");
  });

  it("marks exactly one plan as the best value (one CTA dominates)", () => {
    const highlighted = PLANS.filter((p) => p.highlighted);
    expect(highlighted).toHaveLength(1);
    expect(highlighted[0]?.id).toBe("pro");
    expect(highlighted[0]?.badge).toBe("Best value");
  });

  it("every plan's first bullet is its usage, never credits", () => {
    for (const plan of PLANS) {
      expect(plan.bullets[0]).toBe(usageLabel(plan));
      expect(plan.bullets.join(" ")).not.toMatch(/credit|unlimited/i);
    }
  });

  it("includes the 1,000-viewer simulation in every plan (owner ruling 2026-12-04)", () => {
    // Creator, the entry plan, carries it; Pro and Studio inherit it ("Everything in …").
    const creator = getPlan("starter").bullets;
    expect(creator).toContain("The 1,000-viewer simulation");
    expect(creator).not.toContain("Your room of 10 personas reacts");
    // Pro no longer sells it as its own upgrade.
    expect(getPlan("pro").bullets.some((b) => /population depth/i.test(b))).toBe(false);
    expect(getPlan("pro").bullets).toContain("Everything in Creator");
    expect(getPlan("studio").bullets).toContain("Everything in Pro");
  });

  it("offers the $1 / 3-day trial (owner-locked: on ALL three plans)", () => {
    expect(TRIAL.price).toBe("$1");
    expect(TRIAL.days).toBe(3);
    // The microcopy must say what happens on day 4 — a trial that hides its
    // conversion is the thing customers file chargebacks over.
    expect(TRIAL.microcopy).toMatch(/then the plan price/i);
    expect(TRIAL.microcopy).toMatch(/cancel anytime/i);
    // No credit count since the weekly usage meter (phase 3): users never see credits or dollars.
    expect(TRIAL.microcopy).not.toMatch(/credit|\$\d+\.\d/i);
  });
});

describe("pricing — the paid plan ids", () => {
  it("recognises only the three paid ids", () => {
    expect(isPaidPlanId("starter")).toBe(true);
    expect(isPaidPlanId("pro")).toBe(true);
    expect(isPaidPlanId("studio")).toBe(true);
    expect(isPaidPlanId("free")).toBe(false);
    expect(isPaidPlanId("enterprise")).toBe(false);
    expect(isPaidPlanId(undefined)).toBe(false);
  });
});

describe("the billable actions (the ledger's `mode` values)", () => {
  it("lists every action a paid route records, once", () => {
    expect(new Set(BILLABLE_ACTIONS).size).toBe(BILLABLE_ACTIONS.length);
    expect(BILLABLE_ACTIONS).toEqual(
      expect.arrayContaining(["score", "remix", "hooks", "ideas", "script", "react", "explore", "explore_scrape", "account", "discover"]),
    );
  });
  it("the entitlements name billable actions", () => {
    expect(BILLABLE_ACTIONS).toContain(DEMO_ACTION);
    expect(BILLABLE_ACTIONS).toContain(ACTIVATION_ACTION);
  });
  it("no credit export is left", async () => {
    const mod = (await import("@/lib/pricing")) as Record<string, unknown>;
    for (const gone of ["CREDIT_COSTS", "creditCost", "CREDITS_PER_READING", "UNLIMITED_DAILY_CREDIT_CEILING", "DEMO_CREDITS", "ACTIVATION_CREDITS", "creditsLabel", "creditsRemainingLabel", "shownBalance", "creditAllowance", "creditAllowanceFor"]) {
      expect(mod, gone).not.toHaveProperty(gone);
    }
    expect(TRIAL).not.toHaveProperty("credits");
    for (const plan of PLANS) expect(plan).not.toHaveProperty("creditsPerMonth");
  });
});

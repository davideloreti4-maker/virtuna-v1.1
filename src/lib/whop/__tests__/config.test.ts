import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Whop plan map. The ids are read from env at module load, so every case stubs the env and
 * loads the module fresh. The plan ids below are made up.
 */

const FULL_STARTER = "plan_full_starter";
const TRIAL_STARTER = "plan_trial_starter";
const ANNUAL_STARTER = "plan_annual_starter";
const FULL_PRO = "plan_full_pro";
const TRIAL_PRO = "plan_trial_pro";

async function load(env: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v as string);
  vi.resetModules();
  return import("../config");
}

const ALL = {
  WHOP_PRODUCT_ID_STARTER: FULL_STARTER,
  WHOP_TRIAL_PLAN_ID_STARTER: TRIAL_STARTER,
  WHOP_ANNUAL_PLAN_ID_STARTER: ANNUAL_STARTER,
  WHOP_PRODUCT_ID_PRO: FULL_PRO,
  WHOP_TRIAL_PLAN_ID_PRO: TRIAL_PRO,
};

beforeEach(() => {
  // Start every case from nothing configured, whatever the machine's env holds.
  for (const k of [
    "WHOP_PRODUCT_ID_STARTER",
    "WHOP_PRODUCT_ID_PRO",
    "WHOP_PRODUCT_ID_STUDIO",
    "WHOP_TRIAL_PLAN_ID_STARTER",
    "WHOP_TRIAL_PLAN_ID_PRO",
    "WHOP_TRIAL_PLAN_ID_STUDIO",
    "WHOP_ANNUAL_PLAN_ID_STARTER",
  ]) {
    vi.stubEnv(k, undefined as unknown as string);
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("resolveWhopPlanId", () => {
  it("monthly by default: the full-price plan", async () => {
    const { resolveWhopPlanId } = await load(ALL);
    expect(resolveWhopPlanId("starter")).toBe(FULL_STARTER);
    expect(resolveWhopPlanId("starter", { billing: "monthly" })).toBe(FULL_STARTER);
  });

  it("monthly with the trial: the $1 trial plan", async () => {
    const { resolveWhopPlanId } = await load(ALL);
    expect(resolveWhopPlanId("starter", { trial: true })).toBe(TRIAL_STARTER);
    expect(resolveWhopPlanId("pro", { trial: true, billing: "monthly" })).toBe(TRIAL_PRO);
  });

  it("monthly trial with no trial plan set: falls back to full price", async () => {
    const { resolveWhopPlanId } = await load({ ...ALL, WHOP_TRIAL_PLAN_ID_STARTER: undefined });
    expect(resolveWhopPlanId("starter", { trial: true })).toBe(FULL_STARTER);
  });

  it("annual: the annual plan, and the trial is ignored (annual has no trial)", async () => {
    const { resolveWhopPlanId } = await load(ALL);
    expect(resolveWhopPlanId("starter", { billing: "annual" })).toBe(ANNUAL_STARTER);
    expect(resolveWhopPlanId("starter", { billing: "annual", trial: true })).toBe(ANNUAL_STARTER);
  });

  it("annual with no annual plan set: undefined (checkout unavailable), never the monthly plan", async () => {
    const { resolveWhopPlanId } = await load({ ...ALL, WHOP_ANNUAL_PLAN_ID_STARTER: undefined });
    expect(resolveWhopPlanId("starter", { billing: "annual" })).toBeUndefined();
    expect(resolveWhopPlanId("starter", { billing: "annual", trial: true })).toBeUndefined();
  });

  it("annual on a plan without one: undefined", async () => {
    const { resolveWhopPlanId } = await load(ALL);
    expect(resolveWhopPlanId("pro", { billing: "annual" })).toBeUndefined();
    expect(resolveWhopPlanId("studio", { billing: "annual" })).toBeUndefined();
  });

  it("nothing set: undefined", async () => {
    const { resolveWhopPlanId } = await load({});
    expect(resolveWhopPlanId("starter")).toBeUndefined();
    expect(resolveWhopPlanId("starter", { trial: true })).toBeUndefined();
  });
});

describe("the annual plan id, read back from a webhook", () => {
  it("grants Creator (starter)", async () => {
    const { mapWhopProductToTier } = await load(ALL);
    expect(mapWhopProductToTier(ANNUAL_STARTER)).toBe("starter");
    // The others are unchanged.
    expect(mapWhopProductToTier(FULL_STARTER)).toBe("starter");
    expect(mapWhopProductToTier(TRIAL_PRO)).toBe("pro");
    expect(mapWhopProductToTier("plan_unknown")).toBe("free");
  });

  it("is annual; every other id, and none, is monthly", async () => {
    const { billingCycleOf } = await load(ALL);
    expect(billingCycleOf(ANNUAL_STARTER)).toBe("annual");
    expect(billingCycleOf(FULL_STARTER)).toBe("monthly");
    expect(billingCycleOf(TRIAL_STARTER)).toBe("monthly");
    expect(billingCycleOf(FULL_PRO)).toBe("monthly");
    expect(billingCycleOf(null)).toBe("monthly");
    expect(billingCycleOf(undefined)).toBe("monthly");
    expect(billingCycleOf("")).toBe("monthly");
  });

  it("with the annual id unset, an empty product id is never taken for annual", async () => {
    const { billingCycleOf, mapWhopProductToTier } = await load({ ...ALL, WHOP_ANNUAL_PLAN_ID_STARTER: undefined });
    expect(billingCycleOf("")).toBe("monthly");
    expect(billingCycleOf(undefined)).toBe("monthly");
    expect(mapWhopProductToTier("")).toBe("free");
  });

  it("is never a trial plan", async () => {
    const { isTrialPlanId } = await load(ALL);
    expect(isTrialPlanId(ANNUAL_STARTER)).toBe(false);
    expect(isTrialPlanId(TRIAL_STARTER)).toBe(true);
  });
});

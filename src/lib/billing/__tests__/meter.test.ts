import { afterEach, describe, expect, it, vi } from "vitest";

import { TRIAL_BUDGET_USD, WEEKLY_BUDGET_USD } from "../budgets";
import { billingMeter, budgetFor, meterEnv, meterWindow, percentUsed, weekWindow } from "../meter";

/**
 * The weekly meter's math (spec 2026-12-08 §3, §4.5; phase 2 plan Task 2). Pure: no database, no clock but
 * the `now` each test passes.
 */

const at = (iso: string) => new Date(iso);
const NO_TRIAL = { trialStartedAt: null, trialEndsAt: null };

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
    expect(WEEKLY_BUDGET_USD).toEqual({ free: 0, starter: 2.5, pro: 7, studio: 35 });
    expect(budgetFor({ tier: "starter", inTrial: false })).toBe(2.5);
    expect(budgetFor({ tier: "pro", inTrial: false })).toBe(7);
    expect(budgetFor({ tier: "studio", inTrial: false })).toBe(35);
    expect(budgetFor({ tier: "free", inTrial: false })).toBe(0);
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
      budgetUsd: 2.5,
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

import { describe, expect, it } from "vitest";

import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { TRIAL, getPlan } from "@/lib/pricing";

import { wallView, type WallFacts } from "../wall-words";

/**
 * The wall's words (spec 2026-12-11 §2). Every wall says what happened in its title, what the door costs in its
 * body, and opens the right door: the $1 trial only for someone who never had it, a plan's upgrade at full price,
 * nothing at all inside a trial. Prices and days are read from pricing, never typed here.
 */
const quota = (over: Partial<CreditQuotaExceeded> = {}): CreditQuotaExceeded => ({
  message: "server sentence — never shown",
  tier: "starter",
  inTrial: false,
  reason: "allowance",
  percentUsed: 100,
  resetsAt: "2026-12-14T00:00:00.000Z",
  ...over,
});
const facts = (q: Partial<CreditQuotaExceeded> = {}, over: Partial<WallFacts> = {}): WallFacts => ({
  quota: quota(q),
  trialUsed: false,
  hasAudience: false,
  pickedPlan: null,
  timeZone: "Europe/Zurich",
  ...over,
});
const price = (plan: "starter" | "pro" | "studio") =>
  `${TRIAL.price} for ${TRIAL.days} days, then ${getPlan(plan).price} a month. Cancel anytime.`;

describe("wallView", () => {
  it("a spent Creator: this week's limit, the usage row, Pro with its usage and price", () => {
    const v = wallView(facts());
    expect(v).toMatchObject({
      kind: "planSpent",
      title: "You've hit this week's limit",
      dismiss: "Not now",
      body: "Pro has 5× Creator's usage, $99 a month.",
      primary: { label: "Upgrade to Pro", plan: "pro", trial: false },
    });
    expect(v.usage).toEqual({ label: "This week", when: "Resets Monday 1:00 AM", used: "100% used", percent: 100 });
  });

  it("a spent Pro: Studio at its usage and price", () => {
    expect(wallView(facts({ tier: "pro" })).body).toBe("Studio has 20× Creator's usage, $399 a month.");
  });

  it("a spent Studio: the usage row and Close, nothing to buy", () => {
    expect(wallView(facts({ tier: "studio" }))).toMatchObject({ kind: "planSpent", body: null, primary: null, dismiss: "Close" });
  });

  it("the trial's usage: the day the plan starts, never a checkout", () => {
    const v = wallView(facts({ inTrial: true, resetsAt: "2026-12-10T17:12:00.000Z" }));
    expect(v).toMatchObject({
      kind: "trialSpent",
      title: "You've used your trial's usage",
      primary: null,
      dismiss: "Close",
      body: "Your Creator plan starts Thursday 6:12 PM.",
      usage: null,
    });
    expect(wallView(facts({ inTrial: true, resetsAt: null })).body).toBe("Your Creator plan starts when the trial ends.");
    // A trialling Studio is not upsold either.
    expect(wallView(facts({ tier: "studio", inTrial: true })).primary).toBeNull();
  });

  it("no plan, the trial unused: the $1 door on the landing's pick, Creator without one", () => {
    expect(wallView(facts({ tier: "free", resetsAt: null }))).toMatchObject({
      kind: "trialDoor",
      title: "Start your trial to keep going",
      body: `Every skill, tested on your audience. ${price("starter")}`,
      primary: { label: `Start for ${TRIAL.price}`, plan: "starter", trial: true },
      dismiss: "Not now",
      usage: null,
      activation: false,
    });
    const pro = wallView(facts({ tier: "free" }, { pickedPlan: "pro" }));
    expect(pro.primary).toEqual({ label: `Start for ${TRIAL.price}`, plan: "pro", trial: true });
    expect(pro.body).toBe(`Every skill, tested on your audience. ${price("pro")}`);
  });

  it("the just-activated creator is the trial door, counted as activation; no claim about a card", () => {
    const v = wallView(facts({ tier: "free" }, { hasAudience: true }));
    expect(v).toMatchObject({ kind: "trialDoor", activation: true });
    expect(`${v.title} ${v.body} ${v.primary?.label}`).not.toMatch(/card|people|write for/i);
  });

  it("the /go doors: free test used, needs the trial, today's free builds; none is the activation wall", () => {
    expect(wallView(facts({ tier: "free", reason: "demo_used", resetsAt: null }, { hasAudience: true }))).toMatchObject({
      kind: "demoUsed",
      title: "That was your free test",
      activation: false,
      body: `Start your trial to see the full verdict and use every skill. ${price("starter")}`,
      primary: { trial: true },
    });
    expect(wallView(facts({ tier: "free", reason: "trial_required", resetsAt: null }, { hasAudience: true }))).toMatchObject({
      kind: "trialRequired",
      title: "This needs the trial",
      activation: false,
      body: `Every skill, tested on your audience. ${price("starter")}`,
    });
    expect(wallView(facts({ tier: "free", reason: "ip_daily_cap", resetsAt: null }, { hasAudience: true }))).toMatchObject({
      kind: "ipCap",
      title: "Today's free builds are used",
      activation: false,
      body: `Start your trial to build your audience now. ${price("starter")}`,
    });
  });

  it("no plan, the trial used before: Creator at full price, whatever was picked or asked", () => {
    for (const reason of ["allowance", "trial_required", "demo_used"] as const) {
      expect(wallView(facts({ tier: "free", reason, resetsAt: null }, { trialUsed: true, pickedPlan: "pro", hasAudience: true }))).toMatchObject({
        kind: "noPlan",
        title: "You don't have a plan",
        body: `${getPlan("starter").name} is ${getPlan("starter").price} a month. Cancel anytime.`,
        primary: { label: `Start ${getPlan("starter").name}`, plan: "starter", trial: false },
        activation: false,
      });
    }
  });

  it("never an em dash, an arrow, a credit, or the server's sentence", () => {
    const all = [
      facts(),
      facts({ tier: "pro" }),
      facts({ tier: "studio" }),
      facts({ inTrial: true }),
      facts({ tier: "free" }),
      facts({ tier: "free", reason: "demo_used" }),
      facts({ tier: "free", reason: "trial_required" }),
      facts({ tier: "free", reason: "ip_daily_cap" }),
      facts({ tier: "free" }, { trialUsed: true }),
    ].map(wallView);
    for (const v of all) {
      const words = [v.title, v.body, v.primary?.label, v.dismiss, v.usage?.when, v.usage?.used].join(" ");
      expect(words).not.toMatch(/—|→|credit|server sentence/i);
    }
  });
});

// src/components/marketing/attila/__tests__/price-words.test.ts
import { describe, expect, it } from "vitest";
import * as pricing from "@/lib/pricing";

import { buildPriceWords, priceWords, REMINDER_EMAIL_LIVE, type PricingSource } from "../price-words";

const realCreator = pricing.PLANS.find((p) => p.id === "starter")!;

describe("priceWords", () => {
  it("reads the trial and the Creator plan from pricing, never typed numbers", () => {
    const { TRIAL } = pricing;
    const w = priceWords();
    expect(w.trialPrice).toBe(TRIAL.price);
    expect(w.trialDays).toBe(TRIAL.days);
    expect(w.trialCredits).toBe(TRIAL.credits);
    expect(w.monthly).toBe(realCreator.price);
    expect(w.underClose).toBe(`Free to set up. Then ${TRIAL.price} for ${TRIAL.days} days.`);
    expect(w.headerAction).toBe(`Start for ${TRIAL.price}`);
    expect(w.offerTitle).toBe(`Get the cheat code for ${TRIAL.price}.`);
    expect(w.afterTrialQuestion).toBe(`What happens after ${TRIAL.days} days?`);
  });

  it("promises a reminder email only once one is sent", () => {
    const w = priceWords();
    const text = JSON.stringify(w);
    if (!REMINDER_EMAIL_LIVE) {
      expect(text).not.toMatch(/email/i);
      expect(w.reminder).toBeNull();
    } else {
      expect(w.reminder).not.toBeNull();
    }
  });

  it("offers the year only when pricing has an annual plan", () => {
    const hasAnnual = "ANNUAL" in pricing;
    expect(priceWords().plans.some((p) => p.id === "yearly")).toBe(hasAnnual);
    expect(priceWords().compare.columns.some((c) => c.id === "yearly")).toBe(hasAnnual);
  });
});

const COSTS = { score: 10, remix: 10, script: 2, hooks: 1 };
const PLANS = [
  { id: "starter", name: "Creator", price: "$49", monthlyPriceUsd: 49, creditsPerMonth: 500, tagline: "For the creator posting every week." },
  { id: "pro", name: "Pro", price: "$99", monthlyPriceUsd: 99, creditsPerMonth: 1500, badge: "Best value", tagline: "For the creator who posts daily and can’t afford a miss." },
  { id: "studio", name: "Studio", price: "$499", monthlyPriceUsd: 499, creditsPerMonth: null, tagline: "For agencies and teams running many accounts." },
];
const MAIN: PricingSource = { TRIAL: { price: "$1", days: 3, credits: 50 }, PLANS, CREDIT_COSTS: COSTS };
const BILLING: PricingSource = {
  TRIAL: { price: "$1", days: 7, credits: 100 },
  PLANS: PLANS.map((p) => ({ ...p, offered: p.id !== "studio" })),
  CREDIT_COSTS: COSTS,
  ANNUAL: { planId: "starter", price: "$399", yearlyPriceUsd: 399 },
  OFFERED_PLANS: PLANS.filter((p) => p.id !== "studio"),
};

describe("plan cards", () => {
  it("main today: Creator and Pro, 3 days, no Studio", () => {
    const w = buildPriceWords(MAIN);
    expect(w.plans.map((p) => p.id)).toEqual(["starter", "pro"]);
    expect(w.trialLine).toBe("Monthly plans start with 3 days for $1: 50 credits, then the plan price. Cancel anytime.");
  });

  it("after billing: Creator, Pro, Yearly; Pro in ink in the middle", () => {
    const w = buildPriceWords(BILLING);
    expect(w.plans.map((p) => p.id)).toEqual(["starter", "pro", "yearly"]);
    const [c, p, y] = w.plans;
    expect(w.trialLine).toBe("Monthly plans start with 7 days for $1: 100 credits, then the plan price. Cancel anytime.");
    expect(c).toMatchObject({ price: "$49", per: "a month", billing: "Billed monthly", billingAmount: null, action: "Start for $1", plan: "starter", annual: false, href: "/start?plan=starter", ink: false, includedTitle: "What’s included" });
    expect(c!.included).toEqual([
      "500 credits a month, about 50 full simulations",
      "Your video played to 1,000 viewers built from your account",
      "The second they scroll, and who leaves",
      "Hooks, scripts and remixes, tested on your audience",
      "Your strategist, 24/7",
    ]);
    expect(p).toMatchObject({ badge: "Best value", ink: true, plan: "pro", annual: false, href: "/start?plan=pro", includedTitle: "Everything in Creator, plus:" });
    expect(p!.included).toEqual(["3× the credits: 1,500 a month, about 150 full simulations", "Priority support"]);
    expect(y).toMatchObject({
      name: "Yearly", saving: "Save $189", tagline: "The Creator plan, paid once a year.", price: "$33", per: "a month",
      struck: "$49", billing: "$399 billed today", billingAmount: "$399", action: "Get the year",
      plan: "starter", annual: true, href: "/start?plan=starter&cycle=annual",
    });
    expect(y!.included).toEqual(["$189 less than twelve months of Creator", "Your 500 credits refill every month", "No trial: the year starts today"]);
  });

  it("compare table: values computed, Studio absent", () => {
    const w = buildPriceWords(BILLING);
    expect(w.compare.columns.map((c) => c.name)).toEqual(["Creator", "Pro", "Yearly"]);
    const credits = w.compare.groups[0]!.rows;
    expect(credits[0]).toEqual({ label: "Credits each month", cells: ["500", "1,500", "500"] });
    expect(credits[1]).toEqual({ label: "Full simulations each month", cells: ["About 50", "About 150", "About 50"] });
    expect(credits[2]).toEqual({ label: "How it starts", cells: ["7 days for $1, 100 credits", "7 days for $1, 100 credits", "No trial"] });
    expect(credits[3]).toEqual({ label: "Billing", cells: ["Monthly, cancel anytime", "Monthly, cancel anytime", "$399 once a year"] });
    const buy = w.compare.groups.at(-1)!;
    expect(buy.title).toBe("What credits buy, on every plan");
    expect(buy.rows).toEqual([
      { label: "A full simulation", all: "10 credits" },
      { label: "A remix of a viral video", all: "10 credits" },
      { label: "A script", all: "2 credits" },
      { label: "A hooks pack", all: "1 credit" },
      { label: "Chat with your strategist", all: "Included, no credits" },
    ]);
    expect(JSON.stringify(w)).not.toMatch(/Studio|\$499/);
  });

  it("the real module builds without throwing", () => {
    expect(priceWords().plans.length).toBeGreaterThanOrEqual(2);
  });

  it("sets pricing's taglines with the landing's curly apostrophe", () => {
    // pricing.ts has "can't" in Pro's tagline
    const pro = priceWords().plans.find((p) => p.id === "pro")!;
    expect(pro.tagline).toBe(pricing.PLANS.find((p) => p.id === "pro")!.tagline.replace(/'/g, "’"));
    for (const p of priceWords().plans) expect(p.tagline, p.id).not.toContain("'");
  });

  it("compare table: the groups in order, the yes/no rows and the account rows", () => {
    const w = buildPriceWords(BILLING);
    expect(w.compare.columns).toEqual([
      { id: "starter", name: "Creator", price: "$49 a month" },
      { id: "pro", name: "Pro", price: "$99 a month" },
      { id: "yearly", name: "Yearly", price: "$399 a year" },
    ]);
    expect(w.compare.groups.map((g) => g.title)).toEqual([
      "Credits and billing", "Test before you post", "Make the next one", "Account", "What credits buy, on every plan",
    ]);
    const [money, test, make, account] = w.compare.groups;
    expect(money!.rows).toHaveLength(4);
    const all = [true, true, true];
    expect(test!.rows).toEqual([
      { label: "Your video played to 1,000 viewers built from your account", cells: all },
      { label: "The second they scroll, and who leaves", cells: all },
      { label: "What holds attention, second by second", cells: all },
      { label: "Who your viewers are, in their own words", cells: all },
    ]);
    expect(make!.rows).toEqual([
      { label: "What’s blowing up in your niche", cells: all },
      { label: "Any viral video, made yours as a script", cells: all },
      { label: "Hooks tested on your audience", cells: all },
      { label: "Your strategist, 24/7", cells: all },
    ]);
    expect(account!.rows).toEqual([
      { label: "Seats", cells: ["1", "1", "1"] },
      { label: "Priority support", cells: [false, true, false] },
    ]);
  });

  it("main today: the table has the two monthly columns only", () => {
    const w = buildPriceWords(MAIN);
    expect(w.compare.columns).toEqual([
      { id: "starter", name: "Creator", price: "$49 a month" },
      { id: "pro", name: "Pro", price: "$99 a month" },
    ]);
    for (const g of w.compare.groups) for (const r of g.rows) if ("cells" in r) expect(r.cells, r.label).toHaveLength(2);
    expect(w.compare.groups[0]!.rows[2]).toEqual({ label: "How it starts", cells: ["3 days for $1, 50 credits", "3 days for $1, 50 credits"] });
    expect(w.compare.groups.find((g) => g.title === "Account")!.rows).toEqual([
      { label: "Seats", cells: ["1", "1"] },
      { label: "Priority support", cells: [false, true] },
    ]);
  });

  it("computes every number from the source, none typed", () => {
    // Values no real plan has, so a typed "500", "$33" or "3×" cannot pass.
    const w = buildPriceWords({
      TRIAL: { price: "$2", days: 14, credits: 250 },
      PLANS: [
        { id: "starter", name: "Solo", price: "$50", monthlyPriceUsd: 50, creditsPerMonth: 700, tagline: "a" },
        { id: "pro", name: "Max", price: "$120", monthlyPriceUsd: 120, creditsPerMonth: 2800, badge: "Top", tagline: "b" },
      ],
      CREDIT_COSTS: { score: 20, remix: 15, script: 3, hooks: 2 },
      ANNUAL: { planId: "starter", price: "$480", yearlyPriceUsd: 480 },
    });
    const [c, p, y] = w.plans;
    expect(w.trialLine).toBe("Monthly plans start with 14 days for $2: 250 credits, then the plan price. Cancel anytime.");
    expect(c).toMatchObject({ name: "Solo", action: "Start for $2" });
    expect(c!.included[0]).toBe("700 credits a month, about 35 full simulations");
    expect(p).toMatchObject({ name: "Max", badge: "Top", includedTitle: "Everything in Solo, plus:" });
    expect(p!.included[0]).toBe("4× the credits: 2,800 a month, about 140 full simulations");
    expect(y).toMatchObject({ saving: "Save $120", tagline: "The Solo plan, paid once a year.", price: "$40", struck: "$50", billing: "$480 billed today" });
    expect(y!.included).toEqual(["$120 less than twelve months of Solo", "Your 700 credits refill every month", "No trial: the year starts today"]);
    expect(w.compare.groups[0]!.rows[1]).toEqual({ label: "Full simulations each month", cells: ["About 35", "About 140", "About 35"] });
    expect(w.compare.groups.at(-1)!.rows.slice(0, 4)).toEqual([
      { label: "A full simulation", all: "20 credits" },
      { label: "A remix of a viral video", all: "15 credits" },
      { label: "A script", all: "3 credits" },
      { label: "A hooks pack", all: "2 credits" },
    ]);
  });

  it("refuses a year on a plan the landing does not sell", () => {
    expect(() => buildPriceWords({ ...BILLING, ANNUAL: { planId: "studio", price: "$4,990", yearlyPriceUsd: 4990 } })).toThrow(/does not sell/);
  });

  it("shows only the offered plans once pricing lists them", () => {
    const w = buildPriceWords({ ...BILLING, OFFERED_PLANS: BILLING.PLANS.filter((p) => p.id === "starter") });
    expect(w.plans.map((p) => p.id)).toEqual(["starter", "yearly"]);
  });
});

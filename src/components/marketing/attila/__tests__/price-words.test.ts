// src/components/marketing/attila/__tests__/price-words.test.ts
import { describe, expect, it } from "vitest";
import * as pricing from "@/lib/pricing";

import { buildPriceWords, priceWords, REMINDER_EMAIL_LIVE, TEAM_SEATS_LIVE, type PlanCard, type PricingSource } from "../price-words";
import { count, SCALE, short } from "../scale";
import { WORDS } from "../words";

const realCreator = pricing.PLANS.find((p) => p.id === "starter")!;
/** What pricing sells today: its `OFFERED_PLANS` once billing (#589) exports it, every plan until then. */
const realOffered = ((pricing as Record<string, unknown>).OFFERED_PLANS as readonly pricing.Plan[] | undefined) ?? pricing.PLANS;
const realMonthly = [...realOffered].sort((a, b) => a.monthlyPriceUsd - b.monthlyPriceUsd);

describe("priceWords", () => {
  it("reads the trial and the Creator plan from pricing, never typed numbers", () => {
    const { TRIAL } = pricing;
    const w = priceWords();
    expect(w.trialPrice).toBe(TRIAL.price);
    expect(w.trialDays).toBe(TRIAL.days);
    expect(w.trialCredits).toBe(TRIAL.credits);
    expect(w.monthly).toBe(realCreator.price);
    // the offer is said as what the trial's credits buy: videos tested
    const tests = Math.floor(TRIAL.credits / pricing.CREDIT_COSTS.score);
    expect(w.trialTests).toBe(tests);
    expect(w.headerAction).toBe(`Try Attila for ${TRIAL.price}`);
    expect(w.offerTitle).toBe(`Test ${tests} videos for ${TRIAL.price}.`);
    // under the hero's and the close's action: the free part first, then the dollar
    expect(w.actionTerms).toBe(
      `${WORDS.offer.setup} ${TRIAL.price} at your first test: ${tests} tests over ${TRIAL.days} days, then ${realCreator.price} a month. Cancel anytime.`,
    );
    expect(w.actionTerms.startsWith("Free setup:")).toBe(true);
    expect(w.underClose).toBe(w.actionTerms); // the close says the long terms
    // the hero says the same facts in three beats a phone reads at a glance
    expect(w.heroTerms).toBe(`No card to start · ${TRIAL.price} for ${TRIAL.days} days, then ${realCreator.price} a month · Cancel anytime`);
    expect(w.afterTrialQuestion).toBe(`What happens after ${TRIAL.days} days?`);
    // the answer names every monthly plan pricing offers, cheapest first, and what a cancelled trial has cost
    const prices = realMonthly.map((p, i) => (i === 0 ? `${p.price} a month for ${p.name}` : `${p.price} for ${p.name}`)).join(", ");
    expect(w.afterTrialAnswer).toContain(`The plan you picked starts: ${prices}.`);
    expect(w.afterTrialAnswer.endsWith(`Cancel before then and you’ve paid ${TRIAL.price}, nothing more.`)).toBe(true);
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

  it("promises seats only once seats work in the app", () => {
    const text = JSON.stringify(priceWords());
    if (!TEAM_SEATS_LIVE) expect(text).not.toMatch(/seats?\b/i);
    else expect(text).toMatch(/seats for your team/);
  });

  it("offers the year only when pricing has an annual plan", () => {
    const hasAnnual = "ANNUAL" in pricing;
    expect(priceWords().plans.some((p) => p.id === "yearly")).toBe(hasAnnual);
    expect(priceWords().compare.columns.some((c) => c.id === "yearly")).toBe(hasAnnual);
  });

  it("shows one card per monthly plan pricing offers, cheapest first, each to its own plan", () => {
    const monthly = priceWords().plans.filter((c) => !c.annual);
    expect(monthly.map((c) => c.id)).toEqual(realMonthly.map((p) => p.id));
    expect(monthly.map((c) => c.href)).toEqual(realMonthly.map((p) => `/start?plan=${p.id}`));
    expect(monthly.map((c) => c.price)).toEqual(realMonthly.map((p) => p.price));
    // main today (no OFFERED_PLANS yet): all three, Studio back on the page
    if (!("OFFERED_PLANS" in pricing)) expect(monthly.map((c) => c.id)).toEqual(["starter", "pro", "studio"]);
  });

  it("says Studio's unlimited with its daily limit from pricing, while pricing offers Studio", () => {
    const studio = priceWords().plans.find((c) => c.id === "studio");
    if (!realOffered.some((p) => p.id === "studio")) return expect(studio).toBeUndefined();
    const perDay = pricing.UNLIMITED_DAILY_CREDIT_CEILING;
    const tests = Math.floor(perDay / pricing.CREDIT_COSTS.score);
    expect(studio!.price).toBe(pricing.getPlan("studio").price);
    expect(studio!.allowance.figure).toBe("Unlimited");
    expect(studio!.allowance.unit).toBe(`videos tested, up to ${tests} a day`);
    expect(studio!.allowance.credits).toBe(`No monthly limit. Up to ${perDay} credits a day for tests, remixes, scripts and hooks.`);
    expect(studio!.terms).toBe(`${pricing.TRIAL.price} today, then ${pricing.getPlan("studio").price} a month. Cancel anytime.`);
  });

  it("the real module builds without throwing", () => {
    expect(priceWords().plans.length).toBeGreaterThanOrEqual(2);
  });
});

const COSTS = { score: 10, remix: 10, script: 2, hooks: 1 };
const PLANS = [
  { id: "starter", name: "Creator", price: "$49", monthlyPriceUsd: 49, creditsPerMonth: 500, seats: 1 },
  { id: "pro", name: "Pro", price: "$99", monthlyPriceUsd: 99, creditsPerMonth: 1500, seats: 1, badge: "Best value", highlighted: true },
  { id: "studio", name: "Studio", price: "$499", monthlyPriceUsd: 499, creditsPerMonth: null, seats: 5 },
];
/** main today: three plans, all sold, no year. The numbers are pricing.ts's of 2026-12-06. */
const MAIN: PricingSource = { TRIAL: { price: "$1", days: 3, credits: 50 }, PLANS, CREDIT_COSTS: COSTS, UNLIMITED_DAILY_CREDIT_CEILING: 300 };
/** after billing (#589): a longer trial, the year, Studio not offered. */
const BILLING: PricingSource = {
  TRIAL: { price: "$1", days: 7, credits: 100 },
  PLANS: PLANS.map((p) => ({ ...p, offered: p.id !== "studio" })),
  CREDIT_COSTS: COSTS,
  UNLIMITED_DAILY_CREDIT_CEILING: 300,
  ANNUAL: { planId: "starter", price: "$399", yearlyPriceUsd: 399 },
  OFFERED_PLANS: PLANS.filter((p) => p.id !== "studio"),
};
/** Values no real plan has, so a typed "500", "$33", "3×" or "30 a day" cannot pass. */
const ODD: PricingSource = {
  TRIAL: { price: "$2", days: 14, credits: 250 },
  PLANS: [
    { id: "starter", name: "Solo", price: "$50", monthlyPriceUsd: 50, creditsPerMonth: 700 },
    { id: "pro", name: "Max", price: "$120", monthlyPriceUsd: 120, creditsPerMonth: 2800, badge: "Top" },
    { id: "studio", name: "Team", price: "$600", monthlyPriceUsd: 600, creditsPerMonth: null, seats: 8 },
  ],
  CREDIT_COSTS: { score: 20, remix: 15, script: 3, hooks: 2 },
  UNLIMITED_DAILY_CREDIT_CEILING: 440,
  ANNUAL: { planId: "starter", price: "$480", yearlyPriceUsd: 480 },
};

/** What a card's example costs, in the credits of `costs`: its counts back through the price list. */
function mixCost(card: PlanCard, costs: PricingSource["CREDIT_COSTS"]): number {
  const price: Record<string, number> = { test: costs.score, tests: costs.score, remix: costs.remix, remixes: costs.remix, script: costs.script, scripts: costs.script };
  return card.allowance.mix.reduce((sum, part) => {
    expect(price[part.what], part.what).toBeDefined();
    return sum + Number(part.count.replace(/,/g, "")) * price[part.what]!;
  }, 0);
}

describe("plan cards", () => {
  it("main today: Creator, Pro and Studio in order of price, the trial said once above them", () => {
    const w = buildPriceWords(MAIN);
    expect(w.plans.map((p) => p.id)).toEqual(["starter", "pro", "studio"]);
    expect(w.plans.map((p) => p.href)).toEqual(["/start?plan=starter", "/start?plan=pro", "/start?plan=studio"]);
    expect(w.offerTitle).toBe("Test 5 videos for $1.");
    expect(w.trialLine).toBe(
      "$1 gets you 3 days and 50 credits, enough to test 5 videos. After that, the plan you picked below. Cancel before the 3 days end and you’ve paid $1, nothing more.",
    );
    expect(w.actionTerms).toBe("Free setup: 3 questions, about 2 minutes, no card. $1 at your first test: 5 tests over 3 days, then $49 a month. Cancel anytime.");
    expect(w.afterTrialAnswer).toBe("The plan you picked starts: $49 a month for Creator, $99 for Pro, $499 for Studio. Cancel before then and you’ve paid $1, nothing more.");
    expect(w.underCards).toBe("Setting up is free: your audience is built before you pay. The $1 starts with your first test.");
  });

  it("orders the cards by price, whatever order pricing lists them in", () => {
    const w = buildPriceWords({ ...MAIN, PLANS: [PLANS[2]!, PLANS[0]!, PLANS[1]!] });
    expect(w.plans.map((p) => p.name)).toEqual(["Creator", "Pro", "Studio"]);
    expect(w.compare.columns.map((c) => c.name)).toEqual(["Creator", "Pro", "Studio"]);
    // "Everything in <the card before>" follows the order shown
    expect(w.plans.map((p) => p.includedTitle)).toEqual(["What’s included", "Everything in Creator, plus:", "Everything in Pro, plus:"]);
  });

  it("what the dollar buys: the trial's own contents, the counts from pricing and scale.ts", () => {
    const w = buildPriceWords(MAIN);
    expect(w.stack.title).toBe("What $1 gets you");
    expect(w.stack.rows).toEqual([
      { what: "Your 1,000 simulated viewers, built from your account", note: "Free. Look at your viewers before you pay anything." },
      { what: "5 of your videos tested on them", note: "Who leaves, at which second, and why" },
      { what: `The library: ${count(SCALE.videos)} viral videos`, note: `${short(SCALE.views)} views between them` },
      { what: "Scripts, hooks and remixes", note: "Paid from the same 50 credits" },
      { what: "Strategist chat", note: "Doesn’t use credits" },
    ]);
    const odd = buildPriceWords(ODD).stack;
    expect(odd.title).toBe("What $2 gets you");
    expect(odd.rows[1]!.what).toBe("12 of your videos tested on them");
    expect(odd.rows[3]!.note).toBe("Paid from the same 250 credits");
  });

  it("Creator: who it is for, the price and when it bills, what it gives in videos tested, its terms, the whole list", () => {
    const [c] = buildPriceWords(MAIN).plans;
    expect(c).toMatchObject({
      id: "starter", name: "Creator", badge: null, saving: null, tagline: "For creators posting a few times a week.",
      price: "$49", per: "a month", struck: null, billing: "Billed monthly, after your $1 trial", billingAmount: null,
      action: "Try Attila for $1", plan: "starter", annual: false, href: "/start?plan=starter", ink: false,
      terms: "$1 today, then $49 a month. Cancel anytime.",
      includedTitle: "What’s included",
    });
    expect(c!.allowance).toEqual({
      figure: "50", unit: "videos tested a month",
      credits: "500 credits a month. Spend them on tests, remixes, scripts and hooks.",
      mixTitle: "One month could be",
      mix: [{ count: "30", what: "tests" }, { count: "15", what: "remixes" }, { count: "25", what: "scripts" }],
    });
    expect(c!.included).toEqual([
      "Your 1,000 simulated viewers",
      "Who leaves, at which second, and why",
      `The library of ${count(SCALE.videos)} viral videos`,
      "Scripts, hooks and remixes",
      "Strategist chat, no credits",
    ]);
  });

  it("Pro: highlighted, three times Creator, and only what it adds", () => {
    const p = buildPriceWords(MAIN).plans[1]!;
    expect(p).toMatchObject({
      id: "pro", badge: "Best value", ink: true, tagline: "For creators who post every day.", price: "$99",
      billing: "Billed monthly, after your $1 trial", href: "/start?plan=pro", terms: "$1 today, then $99 a month. Cancel anytime.",
      includedTitle: "Everything in Creator, plus:",
    });
    expect(p.allowance).toEqual({
      figure: "150", unit: "videos tested a month",
      credits: "1,500 credits a month. Spend them on tests, remixes, scripts and hooks.",
      mixTitle: "One month could be",
      mix: [{ count: "90", what: "tests" }, { count: "45", what: "remixes" }, { count: "75", what: "scripts" }],
    });
    expect(p.included).toEqual(["3× the videos tested: 150 a month", "Priority support"]);
  });

  it("Studio: unlimited said with its daily limit, a day of it as the example, and no seats or API it cannot give", () => {
    const s = buildPriceWords(MAIN).plans[2]!;
    expect(s).toMatchObject({
      id: "studio", name: "Studio", badge: null, ink: false, tagline: "For agencies and creators running several accounts.",
      price: "$499", per: "a month", billing: "Billed monthly, after your $1 trial",
      action: "Try Attila for $1", plan: "studio", annual: false, href: "/start?plan=studio",
      terms: "$1 today, then $499 a month. Cancel anytime.",
      includedTitle: "Everything in Pro, plus:",
    });
    expect(s.allowance).toEqual({
      figure: "Unlimited", unit: "videos tested, up to 30 a day",
      credits: "No monthly limit. Up to 300 credits a day for tests, remixes, scripts and hooks.",
      mixTitle: "One day could be",
      mix: [{ count: "18", what: "tests" }, { count: "9", what: "remixes" }, { count: "15", what: "scripts" }],
    });
    // the step up from Pro, in the same unit as Pro's own figure
    expect(s.included).toEqual(["Up to 30 videos tested a day. Pro has 150 a month.", "Dedicated support"]);
    expect(JSON.stringify(buildPriceWords(MAIN))).not.toMatch(/seats?\b|\bAPI\b/i);
  });

  it("says seats only when they are switched on: Studio's card and the table's row", () => {
    const on = buildPriceWords(MAIN, { seatsLive: true });
    expect(on.plans[2]!.included).toEqual(["Up to 30 videos tested a day. Pro has 150 a month.", "5 seats for your team", "Dedicated support"]);
    expect(on.plans[1]!.included).toEqual(["3× the videos tested: 150 a month", "Priority support"]); // Pro adds no seat
    expect(on.compare.groups.find((g) => g.title === "Account")!.rows).toEqual([
      { label: "Seats", cells: ["1", "1", "5"] },
      { label: "Support", cells: ["Standard", "Priority", "Dedicated"] },
    ]);
    const off = buildPriceWords(MAIN, { seatsLive: false });
    expect(off.compare.groups.find((g) => g.title === "Account")!.rows).toEqual([{ label: "Support", cells: ["Standard", "Priority", "Dedicated"] }]);
  });

  it("computes every number from the source, none typed", () => {
    const w = buildPriceWords(ODD);
    const [c, p, s, y] = w.plans;
    expect(w.plans.map((x) => x.id)).toEqual(["starter", "pro", "studio", "yearly"]);
    expect(w.trialLine).toBe(
      "$2 gets you 14 days and 250 credits, enough to test 12 videos. After that, the plan you picked below. Cancel before the 14 days end and you’ve paid $2, nothing more.",
    );
    expect(w.offerTitle).toBe("Test 12 videos for $2.");
    expect(w.actionTerms).toBe("Free setup: 3 questions, about 2 minutes, no card. $2 at your first test: 12 tests over 14 days, then $50 a month. Cancel anytime.");
    expect(w.afterTrialAnswer).toBe("The plan you picked starts: $50 a month for Solo, $120 for Max, $600 for Team. Cancel before then and you’ve paid $2, nothing more.");

    expect(c).toMatchObject({ name: "Solo", action: "Try Attila for $2", billing: "Billed monthly, after your $2 trial", terms: "$2 today, then $50 a month. Cancel anytime." });
    expect(c!.allowance).toEqual({
      figure: "35", unit: "videos tested a month",
      credits: "700 credits a month. Spend them on tests, remixes, scripts and hooks.",
      mixTitle: "One month could be",
      mix: [{ count: "21", what: "tests" }, { count: "14", what: "remixes" }, { count: "23", what: "scripts" }],
    });
    expect(mixCost(c!, ODD.CREDIT_COSTS)).toBe(699); // one credit short of the 700: never over

    expect(p).toMatchObject({ name: "Max", badge: "Top", includedTitle: "Everything in Solo, plus:", terms: "$2 today, then $120 a month. Cancel anytime." });
    expect(p!.allowance.figure).toBe("140");
    expect(p!.allowance.mix).toEqual([{ count: "84", what: "tests" }, { count: "56", what: "remixes" }, { count: "93", what: "scripts" }]);
    expect(p!.included).toEqual(["4× the videos tested: 140 a month", "Priority support"]);

    expect(s).toMatchObject({ name: "Team", includedTitle: "Everything in Max, plus:", href: "/start?plan=studio", terms: "$2 today, then $600 a month. Cancel anytime." });
    expect(s!.allowance).toEqual({
      figure: "Unlimited", unit: "videos tested, up to 22 a day",
      credits: "No monthly limit. Up to 440 credits a day for tests, remixes, scripts and hooks.",
      mixTitle: "One day could be",
      mix: [{ count: "13", what: "tests" }, { count: "8", what: "remixes" }, { count: "20", what: "scripts" }],
    });
    expect(s!.included).toEqual(["Up to 22 videos tested a day. Max has 140 a month.", "Dedicated support"]);

    expect(y).toMatchObject({ saving: "Save $120", tagline: "The Solo plan, paid once a year.", price: "$40", struck: "$50", billing: "$480 billed today" });
    expect(y!.allowance).toEqual(c!.allowance); // the year gives the plan's own month
    expect(y!.included).toEqual(["$120 less than twelve months of Solo", "Your 700 credits refill every month"]);

    const money = w.compare.groups[0]!.rows;
    expect(money[0]).toEqual({ label: "Credits each month", cells: ["700", "2,800", "Unlimited, up to 440 a day", "700"] });
    expect(money[1]).toEqual({ label: "Videos tested each month", cells: ["Up to 35", "Up to 140", "Up to 22 a day", "Up to 35"] });
    expect(money[2]).toEqual({ label: "How it starts", cells: ["14 days for $2, 250 credits", "14 days for $2, 250 credits", "14 days for $2, 250 credits", "No trial"] });
    expect(w.compare.groups.at(-1)!.rows.slice(0, 4)).toEqual([
      { label: "A video tested", all: "20 credits" },
      { label: "A remix of a viral video", all: "15 credits" },
      { label: "A script", all: "3 credits" },
      { label: "A hooks pack", all: "2 credits" },
    ]);
  });

  it("an example never costs more than the credits it spends, whatever the plan and the price list", () => {
    const lists = [COSTS, ODD.CREDIT_COSTS, { score: 7, remix: 13, script: 4, hooks: 1 }, { score: 25, remix: 9, script: 1, hooks: 1 }];
    for (const costs of lists) {
      for (let credits = 1; credits <= 4000; credits += 37) {
        const w = buildPriceWords({
          ...MAIN,
          CREDIT_COSTS: costs,
          UNLIMITED_DAILY_CREDIT_CEILING: credits,
          PLANS: [{ ...PLANS[0]!, creditsPerMonth: credits }, { ...PLANS[2]! }],
        });
        const [counted, unlimited] = w.plans;
        expect(mixCost(counted!, costs), `${credits} credits a month`).toBeLessThanOrEqual(credits);
        expect(mixCost(unlimited!, costs), `${credits} credits a day`).toBeLessThanOrEqual(credits);
        // and a count of zero is left out, never printed
        for (const part of [...counted!.allowance.mix, ...unlimited!.allowance.mix]) expect(part.count).not.toBe("0");
      }
    }
    // the real numbers spend their credits exactly
    const [c, p, s] = buildPriceWords(MAIN).plans;
    expect([mixCost(c!, COSTS), mixCost(p!, COSTS), mixCost(s!, COSTS)]).toEqual([500, 1500, 300]);
  });

  it("says the difference in videos when a plan is not a whole multiple of the one before it", () => {
    const w = buildPriceWords({ ...MAIN, PLANS: [PLANS[0]!, { ...PLANS[1]!, creditsPerMonth: 1300 }] });
    expect(w.plans[1]!.included).toEqual(["80 more videos tested a month than Creator", "Priority support"]);
  });

  it("after billing: Creator, Pro, Yearly; Studio gone from every word once pricing stops offering it", () => {
    const w = buildPriceWords(BILLING);
    expect(w.plans.map((p) => p.id)).toEqual(["starter", "pro", "yearly"]);
    const [c, p, y] = w.plans;
    expect(w.trialLine).toBe(
      "$1 gets you 7 days and 100 credits, enough to test 10 videos. After that, the plan you picked below. Cancel before the 7 days end and you’ve paid $1, nothing more.",
    );
    expect(w.offerTitle).toBe("Test 10 videos for $1.");
    expect(w.actionTerms).toBe("Free setup: 3 questions, about 2 minutes, no card. $1 at your first test: 10 tests over 7 days, then $49 a month. Cancel anytime.");
    expect(w.afterTrialAnswer).toBe("The plan you picked starts: $49 a month for Creator, $99 for Pro. Cancel before then and you’ve paid $1, nothing more.");
    expect(c).toMatchObject({ price: "$49", per: "a month", billing: "Billed monthly, after your $1 trial", billingAmount: null, action: "Try Attila for $1", plan: "starter", annual: false, href: "/start?plan=starter", ink: false, includedTitle: "What’s included" });
    expect(p).toMatchObject({ badge: "Best value", ink: true, plan: "pro", annual: false, href: "/start?plan=pro", includedTitle: "Everything in Creator, plus:" });
    expect(y).toMatchObject({
      name: "Yearly", saving: "Save $189", tagline: "The Creator plan, paid once a year.", price: "$33", per: "a month",
      struck: "$49", billing: "$399 billed today", billingAmount: "$399", action: "Pay yearly",
      plan: "starter", annual: true, href: "/start?plan=starter&cycle=annual", ink: false,
      terms: "No trial. The year starts today.", includedTitle: "Everything in Creator, plus:",
    });
    expect(y!.allowance).toEqual(c!.allowance);
    expect(y!.included).toEqual(["$189 less than twelve months of Creator", "Your 500 credits refill every month"]);
    expect(JSON.stringify(w)).not.toMatch(/Studio|\$499|Unlimited|Dedicated/);
  });

  it("with all three plans and the year: the three monthly cards first, then the year", () => {
    const w = buildPriceWords({ ...MAIN, ANNUAL: BILLING.ANNUAL });
    expect(w.plans.map((p) => p.id)).toEqual(["starter", "pro", "studio", "yearly"]);
    expect(w.compare.columns.map((c) => c.id)).toEqual(["starter", "pro", "studio", "yearly"]);
  });

  it("shows only the offered plans once pricing lists them", () => {
    const w = buildPriceWords({ ...BILLING, OFFERED_PLANS: BILLING.PLANS.filter((p) => p.id === "starter") });
    expect(w.plans.map((p) => p.id)).toEqual(["starter", "yearly"]);
    // and Studio alone again, if pricing offers it again
    const back = buildPriceWords({ ...BILLING, OFFERED_PLANS: BILLING.PLANS });
    expect(back.plans.map((p) => p.id)).toEqual(["starter", "pro", "studio", "yearly"]);
  });

  it("refuses a year on a plan pricing does not have, and on one the landing does not sell", () => {
    expect(() => buildPriceWords({ ...BILLING, ANNUAL: { planId: "enterprise", price: "$4,990", yearlyPriceUsd: 4990 } })).toThrow(/not in PLANS/);
    const withTeam = { ...BILLING, PLANS: [...BILLING.PLANS, { id: "team", name: "Team", price: "$900", monthlyPriceUsd: 900, creditsPerMonth: 9000 }] };
    expect(() => buildPriceWords({ ...withTeam, ANNUAL: { planId: "team", price: "$9,000", yearlyPriceUsd: 9000 } })).toThrow(/does not sell/);
  });

  it("uses one unit and plain words: no full simulations, no jargon, no em dash, no typed apostrophe", () => {
    /** every string a visitor can read (the values, not the field names) */
    const said = (v: unknown): string[] =>
      typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(said) : [];
    for (const src of [MAIN, BILLING, ODD]) {
      const lines = said(buildPriceWords(src, { seatsLive: true }));
      expect(lines.length).toBeGreaterThan(60); // the walk reaches the cards and the table
      for (const line of lines) {
        expect(line).not.toMatch(/simulations?\b|allowance|fair.use|ceiling|converts/i);
        expect(line).not.toMatch(/—|'/);
      }
    }
  });
});

describe("the compare table", () => {
  it("main today: a column per plan, Studio's read off a plan with no credit count", () => {
    const w = buildPriceWords(MAIN);
    expect(w.compare.columns).toEqual([
      { id: "starter", name: "Creator", price: "$49 a month" },
      { id: "pro", name: "Pro", price: "$99 a month" },
      { id: "studio", name: "Studio", price: "$499 a month" },
    ]);
    for (const g of w.compare.groups) for (const r of g.rows) if ("cells" in r) expect(r.cells, r.label).toHaveLength(3);
    expect(w.compare.groups[0]!.rows).toEqual([
      { label: "Credits each month", cells: ["500", "1,500", "Unlimited, up to 300 a day"] },
      { label: "Videos tested each month", cells: ["Up to 50", "Up to 150", "Up to 30 a day"] },
      { label: "How it starts", cells: ["3 days for $1, 50 credits", "3 days for $1, 50 credits", "3 days for $1, 50 credits"] },
      { label: "Billing", cells: ["Monthly, cancel anytime", "Monthly, cancel anytime", "Monthly, cancel anytime"] },
    ]);
    expect(w.compare.groups.find((g) => g.title === "Account")!.rows).toEqual([{ label: "Support", cells: ["Standard", "Priority", "Dedicated"] }]);
  });

  it("builds every row for a source whose only plans have no credit count: nothing throws", () => {
    const unlimited = PLANS.map((p) => ({ ...p, creditsPerMonth: null }));
    const w = buildPriceWords({ ...MAIN, PLANS: unlimited, ANNUAL: BILLING.ANNUAL });
    expect(w.compare.groups[0]!.rows[0]).toEqual({ label: "Credits each month", cells: Array(4).fill("Unlimited, up to 300 a day") });
    expect(w.plans.map((p) => p.allowance.figure)).toEqual(Array(4).fill("Unlimited"));
    // an unlimited plan after an unlimited one has no count to compare with
    expect(w.plans[1]!.included).toEqual(["No monthly limit: up to 30 videos tested a day", "Priority support"]);
    // a year of a plan with no count has nothing to refill
    expect(w.plans.at(-1)!.included).toEqual(["$189 less than twelve months of Creator"]);
  });

  it("after billing: Creator, Pro and the year; values computed, Studio absent", () => {
    const w = buildPriceWords(BILLING);
    expect(w.compare.columns).toEqual([
      { id: "starter", name: "Creator", price: "$49 a month" },
      { id: "pro", name: "Pro", price: "$99 a month" },
      { id: "yearly", name: "Yearly", price: "$399 a year" },
    ]);
    const money = w.compare.groups[0]!.rows;
    expect(money[0]).toEqual({ label: "Credits each month", cells: ["500", "1,500", "500"] });
    expect(money[1]).toEqual({ label: "Videos tested each month", cells: ["Up to 50", "Up to 150", "Up to 50"] });
    expect(money[2]).toEqual({ label: "How it starts", cells: ["7 days for $1, 100 credits", "7 days for $1, 100 credits", "No trial"] });
    expect(money[3]).toEqual({ label: "Billing", cells: ["Monthly, cancel anytime", "Monthly, cancel anytime", "$399 once a year"] });
    const buy = w.compare.groups.at(-1)!;
    expect(buy.title).toBe("What credits buy, on every plan");
    expect(buy.rows).toEqual([
      { label: "A video tested", all: "10 credits" },
      { label: "A remix of a viral video", all: "10 credits" },
      { label: "A script", all: "2 credits" },
      { label: "A hooks pack", all: "1 credit" },
      { label: "Chat with your strategist", all: "Included, no credits" },
    ]);
  });

  it("the groups in order, the yes/no rows and the account rows", () => {
    const w = buildPriceWords(BILLING);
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
    // the year is the Creator plan: its support is Creator's
    expect(account!.rows).toEqual([{ label: "Support", cells: ["Standard", "Priority", "Standard"] }]);
  });
});

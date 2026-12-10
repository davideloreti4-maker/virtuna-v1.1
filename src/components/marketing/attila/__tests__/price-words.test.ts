// src/components/marketing/attila/__tests__/price-words.test.ts
import { describe, expect, it } from "vitest";
import * as pricing from "@/lib/pricing";

import { buildPriceWords, priceWords, REMINDER_EMAIL_LIVE, USAGE_MULTIPLE, type PricingSource } from "../price-words";
import { count, SCALE } from "../scale";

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
    expect(w.monthly).toBe(realCreator.price);
    expect(w.headerAction).toBe(`Try for ${TRIAL.price}`);
    // the offer's headline names no count (owner 2026-12-08): the promise, then the price
    expect(w.offerTitle).toBe("Know before you post.");
    expect(w.offerTitleEnd).toBe(`Start for ${TRIAL.price}.`);
    // no "free setup" or "built before you pay" line in any price word (owner 2026-12-08: only true once funnel v2 is live)
    expect(JSON.stringify(w)).not.toMatch(/free|before you pay|no card/i);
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

  it("shows one card per monthly plan pricing offers, cheapest first", () => {
    const monthly = priceWords().card.plans;
    expect(monthly.map((c) => c.id)).toEqual(realMonthly.map((p) => p.id));
    expect(monthly.map((c) => c.price)).toEqual(realMonthly.map((p) => p.price));
    // main today (no OFFERED_PLANS yet): all three, Studio back on the page
    if (!("OFFERED_PLANS" in pricing)) expect(monthly.map((c) => c.id)).toEqual(["starter", "pro", "studio"]);
  });

  it("the real module builds without throwing", () => {
    expect(priceWords().card.plans.length).toBeGreaterThanOrEqual(2);
  });
});

const PLANS = [
  { id: "starter", name: "Creator", price: "$49", monthlyPriceUsd: 49 },
  { id: "pro", name: "Pro", price: "$99", monthlyPriceUsd: 99, badge: "Best value", highlighted: true },
  { id: "studio", name: "Studio", price: "$499", monthlyPriceUsd: 499 },
];
/** main today: three plans, all sold. The numbers are pricing.ts's of 2026-12-06. */
const MAIN: PricingSource = { TRIAL: { price: "$1", days: 3 }, PLANS };
/** after billing (#589): a longer trial, Studio not offered. */
const BILLING: PricingSource = {
  TRIAL: { price: "$1", days: 7 },
  PLANS: PLANS.map((p) => ({ ...p, offered: p.id !== "studio" })),
  OFFERED_PLANS: PLANS.filter((p) => p.id !== "studio"),
};
/** Values no real plan has, so a typed "$1", "$49", "3 days" or "Creator" cannot pass. */
const ODD: PricingSource = {
  TRIAL: { price: "$2", days: 14 },
  PLANS: [
    { id: "starter", name: "Solo", price: "$50", monthlyPriceUsd: 50 },
    { id: "pro", name: "Max", price: "$120", monthlyPriceUsd: 120, badge: "Top" },
    { id: "studio", name: "Team", price: "$600", monthlyPriceUsd: 600 },
  ],
};

describe("plan cards", () => {
  it("main today: Creator, Pro and Studio in order of price, and the trial's words around them", () => {
    const w = buildPriceWords(MAIN);
    expect(w.card.plans.map((p) => p.id)).toEqual(["starter", "pro", "studio"]);
    expect(w.headerAction).toBe("Try for $1");
    expect(w.barAction).toBe("Try Attila for $1");
    expect(w.offerTitleEnd).toBe("Start for $1.");
    expect(w.costLast).toBe("$1 for 3 days");
    expect(w.afterTrialQuestion).toBe("What happens after 3 days?");
    expect(w.afterTrialAnswer).toBe("The plan you picked starts: $49 a month for Creator, $99 for Pro, $499 for Studio. Cancel before then and you’ve paid $1, nothing more.");
  });

  it("orders the cards by price, whatever order pricing lists them in", () => {
    const w = buildPriceWords({ ...MAIN, PLANS: [PLANS[2]!, PLANS[0]!, PLANS[1]!] });
    expect(w.card.plans.map((p) => p.name)).toEqual(["Creator", "Pro", "Studio"]);
    // the answer after the trial lists them in the same order
    expect(w.afterTrialAnswer).toContain("$49 a month for Creator, $99 for Pro, $499 for Studio.");
  });

  it("the offer's plan cards: who each is for, its price, its own short $1 button and terms, its list led by its usage", () => {
    const w = buildPriceWords(MAIN);
    // the buttons short, the price's words (owner 2026-12-08: "Try for $1"); "Cancel anytime" inside, the renewal under
    expect(w.card.pick).toBe("Plans");
    expect(w.card.plans.map((p) => [p.name, p.badge, p.who, p.price, p.per, p.action, p.sub, p.terms, p.lead])).toEqual([
      ["Creator", null, "For creators posting a few times a week", "$49", "/month", "Try Creator for $1", "Cancel anytime", "$1 for 3 days, then $49/month", false],
      ["Pro", "Best value", "For creators who post every day", "$99", "/month", "Try Pro for $1", "Cancel anytime", "$1 for 3 days, then $99/month", true],
      ["Studio", null, "For agencies running several accounts", "$499", "/month", "Try Studio for $1", "Cancel anytime", "$1 for 3 days, then $499/month", false],
    ]);
    // usage as a multiple of Creator's, as Claude's plans say theirs (owner 2026-12-08: 1x 5x 20x), the list's first line
    expect(USAGE_MULTIPLE).toEqual({ starter: 1, pro: 5, studio: 20 });
    expect(w.card.plans.map((p) => p.usage)).toEqual([
      { figure: "1×", what: "usage" },
      { figure: "5×", what: "more usage than Creator" },
      { figure: "20×", what: "more usage than Creator" },
    ]);
    // then what every plan has, then the plan's own support as pricing lists it
    const every = [
      `Your ${count(SCALE.viewersPerTest)} viewers, built from your account`,
      "See where they scroll away, before you post",
      `${Math.floor(SCALE.dataset / 1e6)}M+ viral videos to steal from`,
      "Remixes, hooks and scripts",
    ];
    expect(w.card.plans.map((p) => p.gets)).toEqual([every, [...every, "Priority support"], [...every, "Dedicated support"]]);
    expect(JSON.stringify(w.card)).not.toMatch(/credit|\d[\d,]* (video )?tests?\b|tested a (month|day)/i);
    const odd = buildPriceWords(ODD).card;
    expect(odd.plans.map((p) => [p.usage.figure, p.usage.what, p.action, p.terms])).toEqual([
      ["1×", "usage", "Try Solo for $2", "$2 for 14 days, then $50/month"],
      ["5×", "more usage than Solo", "Try Max for $2", "$2 for 14 days, then $120/month"],
      ["20×", "more usage than Solo", "Try Team for $2", "$2 for 14 days, then $600/month"],
    ]);
  });

  it("leads with the plan pricing highlights, else Pro, else the first", () => {
    const lead = (src: PricingSource) => buildPriceWords(src).card.plans.filter((p) => p.lead).map((p) => p.id);
    expect(lead(MAIN)).toEqual(["pro"]);
    expect(lead({ ...MAIN, PLANS: MAIN.PLANS.map((p) => ({ ...p, highlighted: p.id === "studio" })) })).toEqual(["studio"]);
    expect(lead({ ...MAIN, PLANS: MAIN.PLANS.filter((p) => p.id !== "pro").map((p) => ({ ...p, highlighted: false })) })).toEqual(["starter"]);
  });

  it("computes every number from the source, none typed", () => {
    const w = buildPriceWords(ODD);
    expect(w).toMatchObject({
      trialPrice: "$2", trialDays: 14, monthly: "$50", headerAction: "Try for $2", barAction: "Try Attila for $2",
      costLast: "$2 for 14 days", afterTrialQuestion: "What happens after 14 days?",
    });
    expect(w.offerTitleEnd).toBe("Start for $2.");
    expect(w.afterTrialAnswer).toBe("The plan you picked starts: $50 a month for Solo, $120 for Max, $600 for Team. Cancel before then and you’ve paid $2, nothing more.");
    // the offer's plan cards: the monthly plans, their prices from the source
    expect(w.card.plans.map((p) => p.price)).toEqual(["$50", "$120", "$600"]);
  });

  it("after billing: Creator and Pro; Studio gone from every word once pricing stops offering it", () => {
    const w = buildPriceWords(BILLING);
    expect(w.card.plans.map((p) => p.id)).toEqual(["starter", "pro"]);
    expect(w.offerTitleEnd).toBe("Start for $1.");
    expect(w.costLast).toBe("$1 for 7 days");
    expect(w.afterTrialAnswer).toBe("The plan you picked starts: $49 a month for Creator, $99 for Pro. Cancel before then and you’ve paid $1, nothing more.");
    expect(JSON.stringify(w)).not.toMatch(/Studio|\$499|Unlimited|Dedicated/);
  });

  it("shows only the offered plans once pricing lists them", () => {
    const w = buildPriceWords({ ...BILLING, OFFERED_PLANS: BILLING.PLANS.filter((p) => p.id === "starter") });
    expect(w.card.plans.map((p) => p.id)).toEqual(["starter"]);
    // and Studio again, if pricing offers it again
    const back = buildPriceWords({ ...BILLING, OFFERED_PLANS: BILLING.PLANS });
    expect(back.card.plans.map((p) => p.id)).toEqual(["starter", "pro", "studio"]);
  });

  it("uses one unit and plain words: no full simulations, no jargon, no em dash, no typed apostrophe", () => {
    /** every string a visitor can read (the values, not the field names) */
    const said = (v: unknown): string[] =>
      typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(said) : [];
    for (const src of [MAIN, BILLING, ODD]) {
      const lines = said(buildPriceWords(src));
      expect(lines.length).toBeGreaterThan(30); // the walk reaches the plan cards' lists
      for (const line of lines) {
        expect(line).not.toMatch(/simulations?\b|allowance|fair.use|ceiling|converts/i);
        // no seats or API the app cannot give (said by the Studio card's case until the credit cards went)
        expect(line).not.toMatch(/seats?\b|\bAPI\b/i);
        expect(line).not.toMatch(/—|'/);
      }
    }
  });
});

describe("the offer's plan cards across sources", () => {
  it("after billing: Creator and Pro cards, Studio absent", () => {
    const w = buildPriceWords(BILLING);
    expect(w.card.plans.map((p) => [p.id, p.price, p.usage.figure, p.lead])).toEqual([
      ["starter", "$49", "1×", false],
      ["pro", "$99", "5×", true],
    ]);
  });
});

describe("no credits behind the page", () => {
  it("the words are built from the trial, the plans and the usage multiples alone", () => {
    const w = buildPriceWords(MAIN);
    expect(Object.keys(w).sort()).toEqual(
      ["afterTrialAnswer", "afterTrialQuestion", "barAction", "card", "costLast", "headerAction", "monthly", "offerTitle", "offerTitleEnd", "reminder", "trialDays", "trialPrice"].sort(),
    );
    expect(JSON.stringify(w)).not.toMatch(/credit/i);
  });
  it("the live words say no credit either", () => {
    expect(JSON.stringify(priceWords())).not.toMatch(/credit/i);
  });
});

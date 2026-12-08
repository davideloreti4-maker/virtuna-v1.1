// src/components/marketing/attila/price-words.ts
import * as pricing from "@/lib/pricing";

import { count, SCALE, short } from "./scale";
import { WORDS } from "./words";

/**
 * True once the app emails a trial reminder before the first charge (funnel part 5: the day-N
 * reminder on Resend). Until then the page promises no email anywhere. Flip it in the same pull
 * request that ships the email.
 */
export const REMINDER_EMAIL_LIVE = false;

/**
 * True once a plan's seats work in the app. On 2026-12-06 they do not: an invite is a row nobody can accept
 * (`/api/team/invite` sends nothing, nothing turns "invited" into "active"), a teammate's credits are read off their
 * own subscription (`lib/billing/quota.ts`), and the Settings page production draws has no Team part. Until then the
 * page promises no seats, on a card or in the table. Flip it in the pull request that makes seats work.
 */
export const TEAM_SEATS_LIVE = false;

/** What the landing's prices are built from: `@/lib/pricing` (see priceWords), or a fixture in a test. */
export type PricingSource = {
  TRIAL: { price: string; days: number; credits: number };
  PLANS: readonly {
    id: string; name: string; price: string; monthlyPriceUsd: number; creditsPerMonth: number | null;
    badge?: string; highlighted?: boolean; offered?: boolean; seats?: number;
  }[];
  CREDIT_COSTS: { score: number; remix: number; script: number; hooks: number };
  /** What a plan with no monthly count (`creditsPerMonth: null`) may spend in a day: its fair-use limit. */
  UNLIMITED_DAILY_CREDIT_CEILING: number;
  /** Billing (#589) adds these two; main has neither yet. */
  ANNUAL?: { planId: string; price: string; yearlyPriceUsd: number };
  OFFERED_PLANS?: readonly { id: string }[];
};

/** The monthly plans the landing sells: every paid plan in pricing, while pricing offers it. */
export type LandingPlanId = "starter" | "pro" | "studio";

/** One count of a card's example ("30" over "tests"). */
export type MixPart = { count: string; what: string };

/** What a plan gives, in the creator's unit: the card's main figure after the price. */
export type Allowance = {
  /** "50", or "Unlimited" */
  figure: string;
  /** "videos tested a month"; an unlimited plan: "videos tested, up to 30 a day" */
  unit: string;
  /** the credits behind it ("500 credits a month. Spend them on …"); an unlimited plan: what it may spend in a day */
  credits: string;
  /** one way to spend them that never costs more than there are: a month's credits, or an unlimited plan's day */
  mixTitle: string;
  mix: readonly MixPart[];
};

export type PlanCard = {
  id: LandingPlanId | "yearly";
  name: string; badge: string | null; saving: string | null; tagline: string;
  price: string; per: string; struck: string | null;
  /** The note under the price; `billingAmount`, when set, is its opening words, shown in bold ("$399" billed today). */
  billing: string; billingAmount: string | null;
  allowance: Allowance;
  /** The button: its words, the plan it starts (the year: the plan paid yearly) and `startHref(plan, annual)`. */
  action: string; plan: LandingPlanId; annual: boolean; href: string;
  /** Under the button: this plan's terms in one line ("$1 today, then $49 a month. Cancel anytime."). */
  terms: string;
  ink: boolean;
  /** The whole list on the first card ("What's included"); on a later one what it adds to the card before it. */
  includedTitle: string; included: readonly string[];
};

/** The plan a phone shows first (its switcher's pick before anyone touches it): Pro, or the first card without Pro. */
export function firstPick(ids: readonly string[]): string {
  return ids.includes("pro") ? "pro" : (ids[0] ?? "pro");
}

/** Where a start button goes: the funnel, told which plan (and the yearly cycle) was picked when one was. */
export function startHref(plan?: LandingPlanId, annual = false): string {
  return plan ? `/start?plan=${plan}${annual ? "&cycle=annual" : ""}` : "/start";
}

/** A compare-table cell: words, or true = ✓ / false = —. */
export type CompareCell = string | boolean;
/** One value per column (`cells`), or one value for every plan (`all`). */
export type CompareRow = { label: string; cells: readonly CompareCell[] } | { label: string; all: string };
export type CompareGroup = { title: string; rows: readonly CompareRow[] };

/** One line of what the dollar buys: the thing, and the short note beside it. */
export type StackRow = { what: string; note: string };

export type PriceWords = {
  trialPrice: string; trialDays: number; trialCredits: number; monthly: string;
  /** How many videos the trial's credits test: the offer is said in these ("Test 5 videos for $1."). */
  trialTests: number;
  headerAction: string; offerTitle: string; underClose: string; underCards: string;
  /** The line under the close's action: the free part first, then the dollar, what follows, the way out. */
  actionTerms: string;
  /** The hero's shorter line under its action, for a phone's first screen: the same facts in three beats. */
  heroTerms: string;
  /** What the dollar gets, above the cards: the trial's own contents. */
  stack: { title: string; rows: readonly StackRow[] };
  reminder: { title: string; line: string } | null;
  costLast: string; afterTrialQuestion: string; afterTrialAnswer: string;
  /** The trial terms, said once above the cards. */
  trialLine: string;
  /** The monthly plans pricing offers, cheapest first (Creator, Pro, Studio), then Yearly while pricing has ANNUAL. */
  plans: readonly PlanCard[];
  /** The offer card (offer.tsx): the trial said first, then the monthly plans as rows to pick from. */
  card: OfferCardWords;
  compare: { columns: readonly { id: PlanCard["id"]; name: string; price: string }[]; groups: readonly CompareGroup[] };
};

/** One plan row of the offer card: its name, "Best value" when pricing marks it, its price, what it gives, its terms. */
export type OfferRow = { id: LandingPlanId; name: string; badge: string | null; price: string; per: string; allowance: string; then: string };
export type OfferCardWords = {
  /** "$1", "for 3 days", "5 video tests · 50 credits" */
  price: string; forDays: string; inside: string;
  /** what the dollar gets: the audience and the tests (the library's line is said with the live count, offer.tsx) */
  gets: readonly string[];
  pick: string;
  rows: readonly OfferRow[];
  /** the row picked before anyone touches it: Pro, or the first */
  first: LandingPlanId;
};

type SourcePlan = PricingSource["PLANS"][number];
type MonthlyPlan = SourcePlan & { id: LandingPlanId };

const isLandingPlan = (p: SourcePlan): p is MonthlyPlan => p.id === "starter" || p.id === "pro" || p.id === "studio";

/** 1500 → "1,500", as pricing.ts prints credit counts. */
const num = (n: number) => n.toLocaleString("en-US");
const usd = (n: number) => `$${num(n)}`;

/**
 * The example's shares of a credit pool, in tenths: six to tests, three to remixes, what is left to scripts. Each count
 * is rounded down, so the example never costs more than the pool (500 credits: 30 tests, 15 remixes, 25 scripts).
 */
const MIX_TENTHS = { tests: 6, remixes: 3 } as const;

/** Every word on the landing that carries a price, a trial term or a credit count, from `src` alone. */
export function buildPriceWords(src: PricingSource, { seatsLive = TEAM_SEATS_LIVE }: { seatsLive?: boolean } = {}): PriceWords {
  const { TRIAL, CREDIT_COSTS, ANNUAL, UNLIMITED_DAILY_CREDIT_CEILING: perDay } = src;
  const { plans: pw, compare: cw, stack: sw, cancel, setup } = WORDS.offer;

  const creator = src.PLANS.find((p) => p.id === "starter");
  if (!creator) throw new Error("pricing: the Creator plan (id starter) is missing");
  const monthly = creator.price;
  /** how many videos a pool of credits tests */
  const testsOf = (credits: number) => Math.floor(credits / CREDIT_COSTS.score);
  const headerAction = `Try Attila for ${TRIAL.price}`;
  const trialTests = testsOf(TRIAL.credits);

  const offered = new Set((src.OFFERED_PLANS ?? src.PLANS).map((p) => p.id));
  const shown = src.PLANS.filter(isLandingPlan)
    .filter((p) => offered.has(p.id))
    .sort((a, b) => a.monthlyPriceUsd - b.monthlyPriceUsd);

  function mixOf(pool: number): MixPart[] {
    const tests = Math.floor((pool * MIX_TENTHS.tests) / (10 * CREDIT_COSTS.score));
    const remixes = Math.floor((pool * MIX_TENTHS.remixes) / (10 * CREDIT_COSTS.remix));
    const scripts = Math.floor((pool - tests * CREDIT_COSTS.score - remixes * CREDIT_COSTS.remix) / CREDIT_COSTS.script);
    return [
      { n: tests, what: pw.mix.tests(tests) },
      { n: remixes, what: pw.mix.remixes(remixes) },
      { n: scripts, what: pw.mix.scripts(scripts) },
    ].filter((part) => part.n > 0).map((part) => ({ count: num(part.n), what: part.what }));
  }

  /** A counted plan: its month. A plan with no count: unlimited, said with what a day of it may spend. */
  function allowanceOf(p: SourcePlan): Allowance {
    if (p.creditsPerMonth === null) {
      return {
        figure: pw.unlimited, unit: pw.testedUpTo(num(testsOf(perDay))),
        credits: pw.creditsADay(num(perDay)),
        mixTitle: pw.mixDay, mix: mixOf(perDay),
      };
    }
    return {
      figure: num(testsOf(p.creditsPerMonth)), unit: pw.tested,
      credits: pw.credits(num(p.creditsPerMonth)),
      mixTitle: pw.mixMonth, mix: mixOf(p.creditsPerMonth),
    };
  }

  /** What every plan includes: the first card's list. */
  const everyPlan = [
    pw.everyPlan.audience(count(SCALE.viewersPerTest)),
    pw.everyPlan.tests,
    pw.everyPlan.library(count(SCALE.videos)),
    pw.everyPlan.make,
    pw.everyPlan.strategist,
  ];

  /** What `p` adds to `prev`, the card before it: more tests, then (once real) its seats, then its support. */
  function plusOf(p: MonthlyPlan, prev: MonthlyPlan): string[] {
    const lines: string[] = [];
    if (p.creditsPerMonth === null) {
      lines.push(
        prev.creditsPerMonth === null
          ? pw.noLimit(num(testsOf(perDay)))
          : pw.noLimitVs(num(testsOf(perDay)), prev.name, num(testsOf(prev.creditsPerMonth))),
      );
    } else if (prev.creditsPerMonth !== null && p.creditsPerMonth > prev.creditsPerMonth) {
      const times = p.creditsPerMonth / prev.creditsPerMonth;
      lines.push(
        Number.isInteger(times)
          ? pw.moreTimes(times, num(testsOf(p.creditsPerMonth)))
          : pw.moreTests(num(testsOf(p.creditsPerMonth) - testsOf(prev.creditsPerMonth)), prev.name),
      );
    }
    if (seatsLive && (p.seats ?? 1) > (prev.seats ?? 1)) lines.push(pw.seats(num(p.seats ?? 1)));
    if (p.id === "pro") lines.push(pw.prioritySupport);
    if (p.id === "studio") lines.push(pw.dedicatedSupport);
    return lines;
  }

  const cards: PlanCard[] = shown.map((p, i) => {
    const prev = shown[i - 1];
    return {
      id: p.id, name: p.name, badge: p.badge ?? null, saving: null, tagline: pw.who[p.id],
      price: p.price, per: pw.per, struck: null, billing: pw.afterTrial(TRIAL.price), billingAmount: null,
      allowance: allowanceOf(p),
      action: headerAction, plan: p.id, annual: false, href: startHref(p.id),
      terms: `${pw.terms(TRIAL.price, p.price)} ${cancel}.`,
      ink: p.highlighted ?? p.id === "pro",
      ...(prev
        ? { includedTitle: pw.plusTitle(prev.name), included: plusOf(p, prev) }
        : { includedTitle: pw.includedTitle, included: everyPlan }),
    };
  });

  // The year: one plan (ANNUAL.planId) paid at once, no trial.
  const base = ANNUAL && src.PLANS.find((p) => p.id === ANNUAL.planId);
  if (ANNUAL && !base) throw new Error(`pricing: ANNUAL names plan ${ANNUAL.planId}, which is not in PLANS`);
  if (base && !isLandingPlan(base)) throw new Error(`pricing: ANNUAL names plan ${base.id}, which the landing does not sell`);
  if (ANNUAL && base && isLandingPlan(base)) {
    const saving = usd(base.monthlyPriceUsd * 12 - ANNUAL.yearlyPriceUsd);
    cards.push({
      id: "yearly", name: pw.yearly.name, badge: null, saving: pw.yearly.saving(saving), tagline: pw.yearly.tagline(base.name),
      price: usd(Math.floor(ANNUAL.yearlyPriceUsd / 12)), per: pw.per, struck: base.price,
      billing: pw.yearly.billedToday(ANNUAL.price), billingAmount: ANNUAL.price,
      allowance: allowanceOf(base),
      action: pw.yearly.action, plan: base.id, annual: true, href: startHref(base.id, true),
      terms: pw.yearly.terms,
      ink: false,
      includedTitle: pw.plusTitle(base.name),
      included: [
        pw.yearly.less(saving, base.name),
        // a plan with no monthly count has nothing to refill
        ...(base.creditsPerMonth === null ? [] : [pw.yearly.refill(num(base.creditsPerMonth))]),
      ],
    });
  }

  // The compare table: one column per card, each read off the plan it sells.
  const columns = [
    ...shown.map((p) => ({ id: p.id, name: p.name, price: `${p.price} ${pw.per}`, plan: p, yearly: false })),
    ...(ANNUAL && base && isLandingPlan(base)
      ? [{ id: "yearly" as const, name: pw.yearly.name, price: `${ANNUAL.price} ${cw.perYear}`, plan: base, yearly: true }]
      : []),
  ];
  const row = (label: string, cell: (c: (typeof columns)[number]) => CompareCell): CompareRow => ({ label, cells: columns.map(cell) });
  const trialTerms = cw.money.trial(TRIAL.days, TRIAL.price, num(TRIAL.credits));

  const groups: CompareGroup[] = [
    {
      title: cw.money.title,
      rows: [
        // a plan with no monthly count says so, with its fair-use limit: never a made-up number
        row(cw.money.credits, ({ plan: { creditsPerMonth: c } }) => (c === null ? cw.money.unlimited(num(perDay)) : num(c))),
        row(cw.money.tests, ({ plan: { creditsPerMonth: c } }) =>
          c === null ? cw.money.upToADay(num(testsOf(perDay))) : cw.money.upTo(num(testsOf(c))),
        ),
        row(cw.money.starts, (c) => (c.yearly ? cw.money.noTrial : trialTerms)),
        row(cw.money.billing, (c) => (c.yearly && ANNUAL ? cw.money.yearly(ANNUAL.price) : cw.money.monthly)),
      ],
    },
    { title: cw.test.title, rows: cw.test.rows.map((label) => row(label, () => true)) },
    { title: cw.make.title, rows: cw.make.rows.map((label) => row(label, () => true)) },
    {
      title: cw.account.title,
      rows: [
        // seats only once they work (TEAM_SEATS_LIVE); a source without them (a test fixture) means one
        ...(seatsLive ? [row(cw.account.seats, (c) => num(c.plan.seats ?? 1))] : []),
        row(cw.account.support, (c) => cw.account.supportLevel[c.plan.id]),
      ],
    },
    {
      title: cw.buy.title,
      rows: [
        { label: cw.buy.score, all: cw.buy.cost(CREDIT_COSTS.score) },
        { label: cw.buy.remix, all: cw.buy.cost(CREDIT_COSTS.remix) },
        { label: cw.buy.script, all: cw.buy.cost(CREDIT_COSTS.script) },
        { label: cw.buy.hooks, all: cw.buy.cost(CREDIT_COSTS.hooks) },
        // chat is not on pricing's price list: free by product decision (pricing.ts, "NOT here = free: open chat")
        { label: cw.buy.chat, all: cw.buy.chatCost },
      ],
    },
  ];

  // the free part first (words.ts `offer.setup`), then the dollar: a visitor's first money fact is "free"
  const actionTerms = `${setup} ${TRIAL.price} at your first test: ${trialTests} tests over ${TRIAL.days} days, then ${monthly} a month. ${cancel}.`;
  /** the monthly plans as the answer after the trial lists them: "$49 a month for Creator, $99 for Pro" */
  const planPrices = (shown.length ? shown : [creator])
    .map((p, i) => (i === 0 ? `${p.price} ${pw.per} for ${p.name}` : `${p.price} for ${p.name}`))
    .join(", ");
  const paidOnly = `Cancel before then and you’ve paid ${TRIAL.price}, nothing more.`;

  const cw2 = WORDS.offer.card;
  const rows: OfferRow[] = shown.map((p) => ({
    id: p.id, name: p.name, badge: p.badge ?? null, price: p.price, per: cw2.per,
    allowance: p.creditsPerMonth === null ? cw2.unlimited(num(testsOf(perDay))) : cw2.perMonth(num(testsOf(p.creditsPerMonth))),
    then: cw2.then(p.price, p.name, TRIAL.price),
  }));
  const card: OfferCardWords = {
    price: TRIAL.price, forDays: cw2.forDays(TRIAL.days), inside: cw2.inside(num(trialTests), num(TRIAL.credits)),
    gets: [cw2.audience(count(SCALE.viewersPerTest)), cw2.tests(num(trialTests))],
    pick: cw2.pick(TRIAL.days),
    rows,
    first: (firstPick(rows.map((r) => r.id)) as LandingPlanId),
  };

  return {
    card,
    trialPrice: TRIAL.price, trialDays: TRIAL.days, trialCredits: TRIAL.credits, monthly,
    trialTests,
    headerAction,
    offerTitle: `Test ${trialTests} videos for ${TRIAL.price}.`,
    actionTerms,
    // three beats a phone reads at a glance: no card, the dollar and what follows, the way out
    heroTerms: `${WORDS.offer.noCard} · ${TRIAL.price} for ${TRIAL.days} days, then ${monthly} a month · ${cancel}`,
    underClose: actionTerms,
    underCards: `Setting up is free: your audience is built before you pay. The ${TRIAL.price} starts with your first test.`,
    trialLine: `${TRIAL.price} gets you ${TRIAL.days} days and ${num(TRIAL.credits)} credits, enough to test ${trialTests} videos. After that, the plan you picked below. Cancel before the ${TRIAL.days} days end and you’ve paid ${TRIAL.price}, nothing more.`,
    stack: {
      title: sw.title(TRIAL.price),
      rows: [
        { what: sw.audience(count(SCALE.viewersPerTest)), note: sw.audienceNote },
        { what: sw.tests(num(trialTests)), note: sw.testsNote },
        { what: sw.library(count(SCALE.videos)), note: sw.libraryNote(short(SCALE.views)) },
        { what: sw.make, note: sw.makeNote(num(TRIAL.credits)) },
        { what: sw.strategist, note: sw.strategistNote },
      ],
    },

    plans: cards,
    compare: { columns: columns.map(({ id, name, price }) => ({ id, name, price })), groups },
    reminder: REMINDER_EMAIL_LIVE
      ? { title: "We remind you before you pay.", line: "We email you two days before you pay. Cancel anytime." }
      : null,
    costLast: `${TRIAL.price} for ${TRIAL.days} days`,
    afterTrialQuestion: `What happens after ${TRIAL.days} days?`,
    afterTrialAnswer: REMINDER_EMAIL_LIVE
      ? `The plan you picked starts: ${planPrices}. We email you two days before. ${paidOnly}`
      : `The plan you picked starts: ${planPrices}. ${paidOnly}`,
  };
}

/**
 * The live page's price words, from `@/lib/pricing`. ANNUAL and OFFERED_PLANS are read off the module at run time:
 * main does not export them yet, and the page shows the year (and drops what is not offered) by itself once billing
 * (#589) merges. That pull request marks Studio `offered: false`: its card and column leave the page with that merge.
 */
export function priceWords(): PriceWords {
  const mod = pricing as Record<string, unknown>;
  return buildPriceWords({
    TRIAL: pricing.TRIAL,
    PLANS: pricing.PLANS,
    CREDIT_COSTS: pricing.CREDIT_COSTS,
    UNLIMITED_DAILY_CREDIT_CEILING: pricing.UNLIMITED_DAILY_CREDIT_CEILING,
    ANNUAL: mod.ANNUAL as PricingSource["ANNUAL"],
    OFFERED_PLANS: mod.OFFERED_PLANS as PricingSource["OFFERED_PLANS"],
  });
}

// src/components/marketing/attila/price-words.ts
import * as pricing from "@/lib/pricing";

import { WORDS } from "./words";

/**
 * True once the app emails a trial reminder before the first charge (funnel part 5: the day-N
 * reminder on Resend). Until then the page promises no email anywhere. Flip it in the same pull
 * request that ships the email.
 */
export const REMINDER_EMAIL_LIVE = false;

/** What the landing's prices are built from: `@/lib/pricing` (see priceWords), or a fixture in a test. */
export type PricingSource = {
  TRIAL: { price: string; days: number; credits: number };
  PLANS: readonly {
    id: string; name: string; price: string; monthlyPriceUsd: number; creditsPerMonth: number | null;
    badge?: string; tagline: string; offered?: boolean; seats?: number;
  }[];
  CREDIT_COSTS: { score: number; remix: number; script: number; hooks: number };
  /** Billing (#589) adds these two; main has neither yet. */
  ANNUAL?: { planId: string; price: string; yearlyPriceUsd: number };
  OFFERED_PLANS?: readonly { id: string }[];
};

/** The monthly plans the landing sells (Studio never). */
export type LandingPlanId = "starter" | "pro";

export type PlanCard = {
  id: LandingPlanId | "yearly";
  name: string; badge: string | null; saving: string | null; tagline: string;
  price: string; per: string; struck: string | null;
  /** The note above the button; `billingAmount`, when set, is its opening words, shown in bold ("$399" billed today). */
  billing: string; billingAmount: string | null;
  /** The button: its words, the plan it starts (the year: the plan paid yearly) and `startHref(plan, annual)`. */
  action: string; plan: LandingPlanId; annual: boolean; href: string;
  ink: boolean;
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

export type PriceWords = {
  trialPrice: string; trialDays: number; trialCredits: number; monthly: string;
  headerAction: string; offerTitle: string; underClose: string; underCards: string;
  reminder: { title: string; line: string } | null;
  costLast: string; afterTrialQuestion: string; afterTrialAnswer: string;
  /** The trial terms, said once above the cards. */
  trialLine: string;
  /** Creator, Pro, then Yearly while pricing has ANNUAL. Studio never. */
  plans: readonly PlanCard[];
  compare: { columns: readonly { id: PlanCard["id"]; name: string; price: string }[]; groups: readonly CompareGroup[] };
};

type SourcePlan = PricingSource["PLANS"][number];
type MonthlyPlan = SourcePlan & { id: LandingPlanId };

/** The monthly plans the landing sells: Creator and Pro. Studio never. */
const isLandingPlan = (p: SourcePlan): p is MonthlyPlan => p.id === "starter" || p.id === "pro";

/** 1500 → "1,500", as pricing.ts prints credit counts. */
const num = (n: number) => n.toLocaleString("en-US");
const usd = (n: number) => `$${num(n)}`;
/** pricing.ts writes "can't"; the landing's words use the curly apostrophe. */
const curly = (s: string) => s.replace(/'/g, "’");

function creditsOf(p: SourcePlan): number {
  if (p.creditsPerMonth === null) throw new Error(`pricing: plan ${p.id} has no credit count; the landing cannot show it`);
  return p.creditsPerMonth;
}

/** Every word on the landing that carries a price, a trial term or a credit count, from `src` alone. */
export function buildPriceWords(src: PricingSource): PriceWords {
  const { TRIAL, CREDIT_COSTS, ANNUAL } = src;
  const { plans: pw, compare: cw } = WORDS.offer;

  const creator = src.PLANS.find((p) => p.id === "starter");
  if (!creator) throw new Error("pricing: the Creator plan (id starter) is missing");
  const monthly = creator.price;
  const simulations = (p: SourcePlan) => Math.floor(creditsOf(p) / CREDIT_COSTS.score);
  const headerAction = `Start for ${TRIAL.price}`;

  const offered = new Set((src.OFFERED_PLANS ?? src.PLANS).map((p) => p.id));
  const shown = src.PLANS.filter(isLandingPlan).filter((p) => offered.has(p.id));

  const cards: PlanCard[] = shown.map((p) => ({
    id: p.id, name: p.name, badge: p.badge ?? null, saving: null, tagline: curly(p.tagline),
    price: p.price, per: pw.per, struck: null, billing: pw.billedMonthly, billingAmount: null,
    action: headerAction, plan: p.id, annual: false, href: startHref(p.id), ink: p.id === "pro",
    ...(p.id === "starter"
      ? {
          includedTitle: pw.includedTitle,
          included: [pw.creditsLine(num(creditsOf(p)), num(simulations(p))), ...pw.everyPlan],
        }
      : {
          includedTitle: pw.plusTitle(creator.name),
          included: [
            pw.moreCredits(Math.round(creditsOf(p) / creditsOf(creator)), num(creditsOf(p)), num(simulations(p))),
            pw.prioritySupport,
          ],
        }),
  }));

  // The year: one plan (ANNUAL.planId) paid at once, no trial.
  const base = ANNUAL && src.PLANS.find((p) => p.id === ANNUAL.planId);
  if (ANNUAL && !base) throw new Error(`pricing: ANNUAL names plan ${ANNUAL.planId}, which is not in PLANS`);
  if (base && !isLandingPlan(base)) throw new Error(`pricing: ANNUAL names plan ${base.id}, which the landing does not sell`);
  if (ANNUAL && base) {
    const saving = usd(base.monthlyPriceUsd * 12 - ANNUAL.yearlyPriceUsd);
    cards.push({
      id: "yearly", name: pw.yearly.name, badge: null, saving: pw.yearly.saving(saving), tagline: pw.yearly.tagline(base.name),
      price: usd(Math.floor(ANNUAL.yearlyPriceUsd / 12)), per: pw.per, struck: base.price,
      billing: pw.yearly.billedToday(ANNUAL.price), billingAmount: ANNUAL.price, action: pw.yearly.action,
      plan: base.id, annual: true, href: startHref(base.id, true), ink: false,
      includedTitle: pw.plusTitle(base.name),
      included: [pw.yearly.less(saving, base.name), pw.yearly.refill(num(creditsOf(base))), pw.yearly.noTrial],
    });
  }

  // The compare table: one column per card, each read off the plan it sells.
  const columns = [
    ...shown.map((p) => ({ id: p.id, name: p.name, price: `${p.price} ${pw.per}`, plan: p, yearly: false })),
    ...(ANNUAL && base
      ? [{ id: "yearly" as const, name: pw.yearly.name, price: `${ANNUAL.price} ${cw.perYear}`, plan: base, yearly: true }]
      : []),
  ];
  const row = (label: string, cell: (c: (typeof columns)[number]) => CompareCell): CompareRow => ({ label, cells: columns.map(cell) });
  const trialTerms = cw.money.trial(TRIAL.days, TRIAL.price, num(TRIAL.credits));

  const groups: CompareGroup[] = [
    {
      title: cw.money.title,
      rows: [
        row(cw.money.credits, (c) => num(creditsOf(c.plan))),
        row(cw.money.simulations, (c) => cw.money.about(num(simulations(c.plan)))),
        row(cw.money.starts, (c) => (c.yearly ? cw.money.noTrial : trialTerms)),
        row(cw.money.billing, (c) => (c.yearly && ANNUAL ? cw.money.yearly(ANNUAL.price) : cw.money.monthly)),
      ],
    },
    { title: cw.test.title, rows: cw.test.rows.map((label) => row(label, () => true)) },
    { title: cw.make.title, rows: cw.make.rows.map((label) => row(label, () => true)) },
    {
      title: cw.account.title,
      rows: [
        // pricing.ts gives every plan its seats; a source without them (a test fixture) means one
        row(cw.account.seats, (c) => num(c.plan.seats ?? 1)),
        row(cw.account.support, (c) => c.plan.id === "pro"),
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

  return {
    trialPrice: TRIAL.price, trialDays: TRIAL.days, trialCredits: TRIAL.credits, monthly,
    headerAction,
    offerTitle: `Get the cheat code for ${TRIAL.price}.`,
    underClose: `Free to set up. Then ${TRIAL.price} for ${TRIAL.days} days.`,
    underCards: "Free to set up. You only pay when you use it.",
    trialLine: `Monthly plans start with ${TRIAL.days} days for ${TRIAL.price}: ${num(TRIAL.credits)} credits, then the plan price. Cancel anytime.`,
    plans: cards,
    compare: { columns: columns.map(({ id, name, price }) => ({ id, name, price })), groups },
    reminder: REMINDER_EMAIL_LIVE
      ? { title: "We remind you before you pay.", line: "We email you two days before you pay. Cancel anytime." }
      : null,
    costLast: `${TRIAL.price} for ${TRIAL.days} days`,
    afterTrialQuestion: `What happens after ${TRIAL.days} days?`,
    afterTrialAnswer: REMINDER_EMAIL_LIVE
      ? `${monthly} a month unless you cancel. We email you two days before. Cancel anytime.`
      : `${monthly} a month unless you cancel. Cancel anytime.`,
  };
}

/**
 * The live page's price words, from `@/lib/pricing`. ANNUAL and OFFERED_PLANS are read off the module at run time:
 * main does not export them yet, and the page shows the year (and drops what is not offered) by itself once billing
 * (#589) merges.
 */
export function priceWords(): PriceWords {
  const mod = pricing as Record<string, unknown>;
  return buildPriceWords({
    TRIAL: pricing.TRIAL,
    PLANS: pricing.PLANS,
    CREDIT_COSTS: pricing.CREDIT_COSTS,
    ANNUAL: mod.ANNUAL as PricingSource["ANNUAL"],
    OFFERED_PLANS: mod.OFFERED_PLANS as PricingSource["OFFERED_PLANS"],
  });
}

// src/components/marketing/attila/price-words.ts
import * as pricing from "@/lib/pricing";

import { count, SCALE } from "./scale";
import { WORDS } from "./words";

/**
 * True once the app emails a trial reminder before the first charge (funnel part 5: the day-N
 * reminder on Resend). Until then the page promises no email anywhere. Flip it in the same pull
 * request that ships the email.
 */
export const REMINDER_EMAIL_LIVE = false;

/** What the landing's prices are built from: `@/lib/pricing` (see priceWords), or a fixture in a test. */
export type PricingSource = {
  TRIAL: { price: string; days: number };
  PLANS: readonly {
    id: string; name: string; price: string; monthlyPriceUsd: number;
    badge?: string; highlighted?: boolean; offered?: boolean;
  }[];
  /** Billing (#589) adds this; main does not have it yet. */
  OFFERED_PLANS?: readonly { id: string }[];
};

/** The monthly plans the landing sells: every paid plan in pricing, while pricing offers it. */
export type LandingPlanId = "starter" | "pro" | "studio";

/** The plan the page leads with when pricing highlights none: Pro, or the first plan without Pro. */
export function firstPick(ids: readonly string[]): string {
  return ids.includes("pro") ? "pro" : (ids[0] ?? "pro");
}

/** Where a start button goes: the funnel, told which plan (and the yearly cycle) was picked when one was. */
export function startHref(plan?: LandingPlanId, annual = false): string {
  return plan ? `/start?plan=${plan}${annual ? "&cycle=annual" : ""}` : "/start";
}

export type PriceWords = {
  trialPrice: string; trialDays: number; monthly: string;
  headerAction: string;
  /** The action in the bar over the header (top-bar.tsx): the page's action with the product named ("Try Attila for $1"). */
  barAction: string;
  /** the offer's headline (owner 2026-12-08: no counts in it), its second half in the quiet grey */
  offerTitle: string; offerTitleEnd: string;
  reminder: { title: string; line: string } | null;
  costLast: string; afterTrialQuestion: string; afterTrialAnswer: string;
  /** The offer (offer.tsx, offer-card.tsx): pills over a card per monthly plan, each with its own $1 button and list. */
  card: OfferCardWords;
};

/**
 * The plans' usage, as multiples of Creator's (owner 2026-12-08: "usage based same as the claude subscriptions 1x 5x
 * 20x"). The page says only these multiples, never tests or credits; the weekly budgets behind them are the usage-meter
 * session's (docs/superpowers/specs/2026-12-08-usage-meter-design.md), server-only, and must give what this says.
 */
export const USAGE_MULTIPLE = pricing.USAGE_MULTIPLE;

/**
 * One plan card of the offer (offer-card.tsx, Opus Clip's card): its name, "Best value" when pricing marks it, who it is
 * for, its monthly price, its button and the terms under it, then what it gets, its usage first.
 */
export type OfferPlan = {
  id: LandingPlanId; name: string; badge: string | null; who: string;
  /** "$99", "/month" */
  price: string; per: string;
  /** "Try Pro for $1", and under it, inside the button, "Cancel anytime" */
  action: string; sub: string;
  /** under the button: "$1 for 3 days, then $99/month" */
  terms: string;
  /** the list's first line, its figure in bold: "5×", "more usage than Creator" */
  usage: { figure: string; what: string };
  /** the rest of the list, a check each: what every plan has, then the plan's own support */
  gets: readonly string[];
  /** the plan pricing marks (Pro): the card the pills start on, lit by its ring */
  lead: boolean;
};
export type OfferCardWords = {
  /** the pills' name for a screen reader ("Plans") */
  pick: string;
  /** the monthly plans pricing offers, cheapest first */
  plans: readonly OfferPlan[];
};

type SourcePlan = PricingSource["PLANS"][number];
type MonthlyPlan = SourcePlan & { id: LandingPlanId };

const isLandingPlan = (p: SourcePlan): p is MonthlyPlan => p.id === "starter" || p.id === "pro" || p.id === "studio";

/**
 * Every word on the landing that carries a price or a trial term, from `src` alone. No credits: the plans are sold in
 * usage multiples (USAGE_MULTIPLE).
 */
export function buildPriceWords(src: PricingSource): PriceWords {
  const { TRIAL } = src;
  const { plans: pw } = WORDS.offer;

  const creator = src.PLANS.find((p) => p.id === "starter");
  if (!creator) throw new Error("pricing: the Creator plan (id starter) is missing");
  const monthly = creator.price;
  const headerAction = `Try for ${TRIAL.price}`;
  const barAction = `Try Attila for ${TRIAL.price}`;

  const offered = new Set((src.OFFERED_PLANS ?? src.PLANS).map((p) => p.id));
  const shown = src.PLANS.filter(isLandingPlan)
    .filter((p) => offered.has(p.id))
    .sort((a, b) => a.monthlyPriceUsd - b.monthlyPriceUsd);

  /** the monthly plans as the answer after the trial lists them: "$49 a month for Creator, $99 for Pro" */
  const planPrices = (shown.length ? shown : [creator])
    .map((p, i) => (i === 0 ? `${p.price} ${pw.per} for ${p.name}` : `${p.price} for ${p.name}`))
    .join(", ");
  const paidOnly = `Cancel before then and you’ve paid ${TRIAL.price}, nothing more.`;

  const cw2 = WORDS.offer.card;
  /** the plan the page leads with: the one pricing highlights, else Pro, else the first */
  const lead = shown.find((p) => p.highlighted)?.id ?? firstPick(shown.map((p) => p.id));
  /** what every plan has, after its usage: the 1,000 viewers, the scroll-away, the library, the making */
  const everyCard = [
    cw2.audience(count(SCALE.viewersPerTest)),
    cw2.scroll,
    // the dataset in whole millions, rounded down ("10M+"), so the card never overstates the hero's live count
    cw2.library(`${Math.floor(SCALE.dataset / 1e6)}M+`),
    cw2.make,
  ];
  /** a plan's own support, as pricing lists it: Pro's priority, Studio's dedicated */
  const support: Partial<Record<LandingPlanId, string>> = { pro: pw.prioritySupport, studio: pw.dedicatedSupport };
  const card: OfferCardWords = {
    pick: cw2.pick,
    plans: shown.map((p) => ({
      id: p.id, name: p.name, badge: p.badge ?? null, who: cw2.who[p.id],
      price: p.price, per: cw2.per,
      action: cw2.action(p.name, TRIAL.price), sub: cw2.sub,
      terms: cw2.terms(TRIAL.price, TRIAL.days, p.price),
      usage: { figure: `${USAGE_MULTIPLE[p.id]}×`, what: cw2.usage(USAGE_MULTIPLE[p.id], creator.name) },
      gets: [...everyCard, support[p.id]].filter((g): g is string => g !== undefined),
      lead: p.id === lead,
    })),
  };

  return {
    card,
    trialPrice: TRIAL.price, trialDays: TRIAL.days, monthly,
    headerAction,
    barAction,
    offerTitle: WORDS.offer.title,
    offerTitleEnd: WORDS.offer.titleEnd(TRIAL.price),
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
 * The live page's price words, from `@/lib/pricing`. OFFERED_PLANS is read off the module at run time: main does not
 * export it yet, and the page drops what is not offered by itself once billing (#589) merges.
 */
export function priceWords(): PriceWords {
  const mod = pricing as Record<string, unknown>;
  return buildPriceWords({
    TRIAL: pricing.TRIAL,
    PLANS: pricing.PLANS,
    OFFERED_PLANS: mod.OFFERED_PLANS as PricingSource["OFFERED_PLANS"],
  });
}

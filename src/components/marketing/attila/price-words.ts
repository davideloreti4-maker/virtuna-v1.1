// src/components/marketing/attila/price-words.ts
import * as pricing from "@/lib/pricing";
import { PLANS, TRIAL } from "@/lib/pricing";

/**
 * True once the app emails a trial reminder before the first charge (funnel part 5: the day-N
 * reminder on Resend). Until then the page promises no email anywhere. Flip it in the same pull
 * request that ships the email.
 */
export const REMINDER_EMAIL_LIVE = false;

export type TimelineRow = { when: string; what: string };
export type YearlyWords = {
  label: string; perMonth: string; struck: string; billed: string; saving: string; action: string;
  timeline: readonly TimelineRow[];
};
export type PriceWords = {
  trialPrice: string; trialDays: number; trialCredits: number; monthly: string;
  headerAction: string; offerTitle: string; underClose: string; underCards: string;
  monthlyLabel: string; trialFor: string; then: string; monthlyTimeline: readonly TimelineRow[];
  yearly: YearlyWords | null; reminder: { title: string; line: string } | null;
  costLast: string; afterTrialQuestion: string; afterTrialAnswer: string;
};

type Annual = { price: string; yearlyPriceUsd: number };

export function priceWords(): PriceWords {
  const creator = PLANS.find((p) => p.id === "starter");
  if (!creator) throw new Error("pricing: the Creator plan (id starter) is missing");
  const monthly = creator.price;
  const rows: TimelineRow[] = [{ when: "Today", what: `${TRIAL.price}. The whole app and ${TRIAL.credits} credits.` }];
  if (REMINDER_EMAIL_LIVE) rows.push({ when: `Day ${TRIAL.days - 2}`, what: "We email you the date and the amount." });
  rows.push({ when: `Day ${TRIAL.days + 1}`, what: `${monthly} a month starts. Cancel anytime before.` });

  const annual = (pricing as Record<string, unknown>).ANNUAL as Annual | undefined;
  const yearly: YearlyWords | null = annual
    ? {
        label: "Yearly",
        perMonth: `$${Math.floor(annual.yearlyPriceUsd / 12)}`,
        struck: monthly,
        billed: `${annual.price} billed today`,
        saving: `Save $${creator.monthlyPriceUsd * 12 - annual.yearlyPriceUsd}`,
        action: "Get the year",
        timeline: [
          { when: "Today", what: `${annual.price} for the whole year.` },
          { when: "Every month", what: "Your credits refill." },
          ...(REMINDER_EMAIL_LIVE ? [{ when: "Before it renews", what: "We email you the date and the amount." }] : []),
        ],
      }
    : null;

  return {
    trialPrice: TRIAL.price, trialDays: TRIAL.days, trialCredits: TRIAL.credits, monthly,
    headerAction: `Start for ${TRIAL.price}`,
    offerTitle: `Get the cheat code for ${TRIAL.price}.`,
    underClose: `Free to set up. Then ${TRIAL.price} for ${TRIAL.days} days.`,
    underCards: "Free to set up. You only pay when you use it.",
    monthlyLabel: "Monthly", trialFor: `for ${TRIAL.days} days`, then: `then ${monthly} a month`,
    monthlyTimeline: rows, yearly,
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

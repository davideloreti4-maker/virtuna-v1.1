// src/components/marketing/attila/__tests__/price-words.test.ts
import { describe, expect, it } from "vitest";
import { PLANS, TRIAL } from "@/lib/pricing";
import { priceWords, REMINDER_EMAIL_LIVE } from "../price-words";

const creator = PLANS.find((p) => p.id === "starter")!;

describe("priceWords", () => {
  it("reads the trial and the Creator plan from pricing, never typed numbers", () => {
    const w = priceWords();
    expect(w.trialPrice).toBe(TRIAL.price);
    expect(w.trialDays).toBe(TRIAL.days);
    expect(w.trialCredits).toBe(TRIAL.credits);
    expect(w.monthly).toBe(creator.price);
    expect(w.underClose).toBe(`Free to set up. Then ${TRIAL.price} for ${TRIAL.days} days.`);
    expect(w.headerAction).toBe(`Start for ${TRIAL.price}`);
    expect(w.offerTitle).toBe(`Get the cheat code for ${TRIAL.price}.`);
    expect(w.afterTrialQuestion).toBe(`What happens after ${TRIAL.days} days?`);
  });

  it("puts the plan's start on the day after the trial", () => {
    const rows = priceWords().monthlyTimeline;
    expect(rows[0]).toEqual({ when: "Today", what: `${TRIAL.price}. The whole app and ${TRIAL.credits} credits.` });
    expect(rows.at(-1)).toEqual({
      when: `Day ${TRIAL.days + 1}`,
      what: `${creator.price} a month starts. Cancel anytime before.`,
    });
  });

  it("promises a reminder email only once one is sent", () => {
    const w = priceWords();
    const text = JSON.stringify(w);
    if (!REMINDER_EMAIL_LIVE) {
      expect(text).not.toMatch(/email/i);
      expect(w.reminder).toBeNull();
      expect(w.monthlyTimeline).toHaveLength(2);
    } else {
      expect(w.reminder).not.toBeNull();
      expect(w.monthlyTimeline).toHaveLength(3);
    }
  });

  it("offers the year only when pricing has an annual plan", async () => {
    const pricing = await import("@/lib/pricing");
    const hasAnnual = "ANNUAL" in pricing;
    expect(priceWords().yearly === null).toBe(!hasAnnual);
  });
});

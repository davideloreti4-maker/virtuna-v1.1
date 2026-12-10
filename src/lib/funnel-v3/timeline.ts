import { TRIAL, type Plan } from "@/lib/pricing";
import { V3_WORDS } from "./words";

const W = V3_WORDS.checkout;

export function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

const day = (d: Date, locale?: string) => d.toLocaleDateString(locale, { month: "short", day: "numeric" });

/** Step 1's dated timeline: today, the reminder the day before the trial ends, the first charge. */
export function trialTimeline(now: Date, plan: Plan, noAccount: boolean, locale?: string) {
  return [
    { when: W.today, title: W.todayTitle, line: W.todayLine(noAccount) },
    { when: day(addDays(now, TRIAL.days - 1), locale), title: W.reminderTitle, line: W.reminderLine },
    { when: day(addDays(now, TRIAL.days), locale), title: W.chargeTitle(plan), line: W.chargeLine },
  ];
}

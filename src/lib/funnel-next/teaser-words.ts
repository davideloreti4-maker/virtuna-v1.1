import { TRIAL } from "@/lib/pricing";
import { audienceOf } from "@/lib/result/curve";
import { OPENING_S, VIEWERS, formatCount, pastOpening } from "@/lib/result/count";
import type { ResultRow } from "@/lib/result/types";

const clock = (s: number) => `0:${String(s).padStart(2, "0")}`;

/** "334 of 1,000 viewers left by 0:03", from the stored Test only; null without a simulated audience. */
export function teaserLine(row: ResultRow): string | null {
  const audience = audienceOf(row);
  if (!audience) return null;
  const left = VIEWERS - pastOpening(audience);
  return `${formatCount(left)} of ${formatCount(VIEWERS)} viewers left by ${clock(OPENING_S)}`;
}

/** Card 4's line. */
export function feedLine(count: number, label: string): string {
  return `${formatCount(count)} ${count === 1 ? "outlier" : "outliers"} in ${label}`;
}

/** Card 5's button, in the price's words. */
export function teaserAction(): string {
  return `See it for your audience — ${TRIAL.price}`;
}

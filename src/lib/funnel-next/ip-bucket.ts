import { Ratelimit } from "@upstash/ratelimit";

import { CREDIT_QUOTA_EXCEEDED, type CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { upstashRedis } from "@/lib/http/rate-limit";

/** Free builds per IP per day before payment (spec 2026-12-07 handle-first; the owner may change it). */
export const FREE_BUILDS_PER_IP_PER_DAY = 3;

/** free: under the cap · over: the cap is reached · open: not counted (no store, no IP, a store error). */
export type IpBucketAnswer = "free" | "over" | "open";

/** The part of Upstash's Ratelimit the bucket uses. */
export interface IpLimiter {
  limit(id: string): Promise<{ success: boolean }>;
  getRemaining(id: string): Promise<{ remaining: number }>;
}

/**
 * The 402 a build over the cap gets: the credit wall's body (the shape `freeBuildRefusal` sends), reason
 * `ip_daily_cap`. The funnel shows its pay-first card on any 402; every other screen that reads the build's 402
 * (`/audience/new`, Read again, the old flows) raises the wall through `reportCredit402`, never a sentence that
 * blames the handle. Its sentence types no number and no price.
 */
export const PAY_FIRST_REFUSAL = {
  error: CREDIT_QUOTA_EXCEEDED,
  message: "Today's free builds from this connection are used. Your audience builds the moment you start.",
  tier: "free",
  used: 0,
  limit: 0,
  inTrial: false,
  reason: "ip_daily_cap",
  cost: 0,
} as const satisfies CreditQuotaExceeded & { error: string };

let shared: Ratelimit | null = null;

/** Rate-limit's one Upstash client (and its fail-open guard, #675), counted in a fixed UTC-day window. */
function bucket(): IpLimiter | null {
  if (shared) return shared;
  const redis = upstashRedis();
  if (!redis) return null;
  shared = new Ratelimit({
    redis,
    limiter: Ratelimit.fixedWindow(FREE_BUILDS_PER_IP_PER_DAY, "1 d"),
    prefix: "rl:funnel:free-build-ip",
    analytics: false,
  });
  return shared;
}

/** Spends one of the IP's free builds (the build route, before a pre-payment build). */
export async function spendFreeBuild(ip: string | null, limiter?: IpLimiter | null): Promise<IpBucketAnswer> {
  if (!ip) return "open";
  try {
    const store = limiter === undefined ? bucket() : limiter;
    if (!store) return "open";
    return (await store.limit(ip)).success ? "free" : "over";
  } catch (e) {
    console.error("[funnel] free-build bucket unreachable, failing open", e);
    return "open";
  }
}

/** How long the facts wait for a peek. `getRemaining` has no timeout of its own (`limit` has 5 s) and
 *  @upstash/redis retries a failed fetch, so a hung store would hold the funnel's state route until it times out. */
export const PEEK_TIMEOUT_MS = 1_500;

/** Reads without spending (the server facts: the cards show pay-first before any build). */
export async function peekFreeBuild(ip: string | null, limiter?: IpLimiter | null): Promise<IpBucketAnswer> {
  if (!ip) return "open";
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const store = limiter === undefined ? bucket() : limiter;
    if (!store) return "open";
    const late = new Promise<"late">((resolve) => {
      timer = setTimeout(() => resolve("late"), PEEK_TIMEOUT_MS);
    });
    const answer = await Promise.race([store.getRemaining(ip), late]);
    if (answer === "late") {
      console.error(`[funnel] free-build bucket did not answer in ${PEEK_TIMEOUT_MS} ms, failing open`);
      return "open";
    }
    return answer.remaining > 0 ? "free" : "over";
  } catch (e) {
    console.error("[funnel] free-build bucket unreachable, failing open", e);
    return "open";
  } finally {
    clearTimeout(timer);
  }
}

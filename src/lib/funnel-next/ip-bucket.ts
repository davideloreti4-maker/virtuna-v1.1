import { Ratelimit } from "@upstash/ratelimit";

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

/** The 402 a build over the cap gets: the card shows the pay-first card (spec §3). Not the credit wall's body. */
export const PAY_FIRST_REFUSAL = {
  error: "free_build_cap",
  reason: "ip_daily_cap",
  message: "Today's free builds from this connection are used. Your audience builds the moment you start.",
} as const;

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

/** Reads without spending (the server facts: the cards show pay-first before any build). */
export async function peekFreeBuild(ip: string | null, limiter?: IpLimiter | null): Promise<IpBucketAnswer> {
  if (!ip) return "open";
  try {
    const store = limiter === undefined ? bucket() : limiter;
    if (!store) return "open";
    return (await store.getRemaining(ip)).remaining > 0 ? "free" : "over";
  } catch (e) {
    console.error("[funnel] free-build bucket unreachable, failing open", e);
    return "open";
  }
}

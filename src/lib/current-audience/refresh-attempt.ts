/**
 * The once-a-day mark on an account's refresh (plan 2026-12-11-home-stats-line, B2, review fix 1). The refresh route
 * claims it BEFORE it scrapes, so a second attempt within 24 hours (after a success or a failure, from another tab,
 * at the same moment) is refused without a scrape. One key per account in the app's Upstash store, set only if absent,
 * expiring after a day: `SET <key> 1 NX EX 86400`.
 *
 * FAIL-OPEN, as `rateLimitGuard` (the same store and client, `upstashRedis()`): no store configured, or the store
 * unreachable, lets the attempt through (today's snapshot still refuses a second read the same day).
 */
import { upstashRedis } from "@/lib/http/rate-limit";

/** A day, in seconds. */
export const REFRESH_ATTEMPT_TTL_S = 86_400;

/** The part of the Upstash client the mark uses. */
export interface AttemptStore {
  set(key: string, value: string, opts: { nx: true; ex: number }): Promise<unknown>;
}

export const refreshAttemptKey = (accountId: string) => `account-stats:refresh:${accountId}`;

/**
 * claimed: this call set the mark, go on. taken: an attempt in the last 24 hours, do not scrape. open: not counted (no
 * store, or a store error), go on.
 *
 * @param store the store; omitted: the app's Upstash client (null when not configured).
 */
export async function claimRefreshAttempt(
  accountId: string,
  store?: AttemptStore | null,
): Promise<"claimed" | "taken" | "open"> {
  try {
    const client = store === undefined ? upstashRedis() : store;
    if (!client) return "open";
    // "OK" when this call set it; null when the key was there.
    const answer = await client.set(refreshAttemptKey(accountId), "1", { nx: true, ex: REFRESH_ATTEMPT_TTL_S });
    return answer === null ? "taken" : "claimed";
  } catch (err) {
    console.error("[account-stats] refresh mark unreachable, failing open", err);
    return "open";
  }
}

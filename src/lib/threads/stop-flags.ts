/**
 * stop-flags.ts — "the creator pressed Stop on this turn", told from one serverless instance to
 * another (turn durability spec §4.2).
 *
 * The stop route and the streaming chat route usually run on different instances, so the flag lives
 * in Upstash Redis (`UPSTASH_REDIS_REST_URL` / `_TOKEN`, set in production). Local dev has no Upstash:
 * one dev server is one process, so a map stands in. In production without Upstash the map would be
 * one instance's, so the honest answer there is "unknown", which the route turns into a cut-off turn.
 */
import { Redis } from "@upstash/redis";

export const STOP_FLAG_TTL_S = 900;
const devFlags = new Map<string, number>();
let redis: Redis | null | undefined;
let warnedUnconfigured = false;

function client(): Redis | null {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  // Fail fast: the chat route reads the flag at every round, so the client's default retries
  // (5 more attempts, ~4.3 s of backoff) would stall each round while Upstash is down, and a
  // request that hangs without erroring would stall it for good. Each request gets a fresh 1 s
  // abort (a function, so the client calls it per request); an abort is final, never retried, and
  // lands in the catches below.
  if (!url || !token) {
    redis = null;
    return redis;
  }
  try {
    redis = new Redis({
      url,
      token,
      retry: { retries: 1, backoff: () => 50 },
      signal: () => AbortSignal.timeout(1000),
    });
  } catch (err) {
    // The client validates the values when it is built: a malformed one (a URL saved with literal
    // quotes took the chat route to 500 on 2026-12-07) throws here, outside every catch below.
    // Treat it as an unset store, which production answers with "unknown", and say so once.
    console.error(
      "[stop-flags] UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN rejected by the Upstash client — " +
        "treated as not set. Re-enter both values.",
      err,
    );
    redis = null;
  }
  return redis;
}

/** True in production without Upstash, where no answer can be trusted. Warns once per process. */
function unconfiguredInProduction(): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  if (!warnedUnconfigured) {
    console.warn(
      "[stop-flags] UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN not set in production — " +
        "a Stop cannot be told from leaving, so every interrupted turn ends as cut off.",
    );
    warnedUnconfigured = true;
  }
  return true;
}

const keyOf = (userId: string, turnId: string) => `chat:stop:${userId}:${turnId}`;

export async function setStopFlag(userId: string, turnId: string): Promise<boolean> {
  const r = client();
  if (!r) {
    if (unconfiguredInProduction()) return false;
    devFlags.set(keyOf(userId, turnId), Date.now() + STOP_FLAG_TTL_S * 1000);
    return true;
  }
  try {
    await r.set(keyOf(userId, turnId), "1", { ex: STOP_FLAG_TTL_S });
    return true;
  } catch (err) {
    console.warn("[stop-flags] Upstash write failed — this Stop is not stored.", err);
    return false;
  }
}

export async function readStopFlag(userId: string, turnId: string): Promise<"set" | "unset" | "unknown"> {
  const r = client();
  if (!r) {
    if (unconfiguredInProduction()) return "unknown";
    const until = devFlags.get(keyOf(userId, turnId));
    return until !== undefined && until > Date.now() ? "set" : "unset";
  }
  try {
    return (await r.get(keyOf(userId, turnId))) ? "set" : "unset";
  } catch (err) {
    console.warn("[stop-flags] Upstash read failed — cannot tell a Stop from leaving.", err);
    return "unknown";
  }
}

/** Tests only: forget the client (env may change between tests), the dev map, and the warn-once. */
export function __resetStopFlagsForTests(): void {
  redis = undefined;
  warnedUnconfigured = false;
  devFlags.clear();
}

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

function client(): Redis | null {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  redis = url && token ? new Redis({ url, token }) : null;
  return redis;
}

const keyOf = (userId: string, turnId: string) => `chat:stop:${userId}:${turnId}`;

export async function setStopFlag(userId: string, turnId: string): Promise<boolean> {
  const r = client();
  if (!r) {
    if (process.env.NODE_ENV === "production") return false;
    devFlags.set(keyOf(userId, turnId), Date.now() + STOP_FLAG_TTL_S * 1000);
    return true;
  }
  try {
    await r.set(keyOf(userId, turnId), "1", { ex: STOP_FLAG_TTL_S });
    return true;
  } catch {
    return false;
  }
}

export async function readStopFlag(userId: string, turnId: string): Promise<"set" | "unset" | "unknown"> {
  const r = client();
  if (!r) {
    if (process.env.NODE_ENV === "production") return "unknown";
    const until = devFlags.get(keyOf(userId, turnId));
    return until !== undefined && until > Date.now() ? "set" : "unset";
  }
  try {
    return (await r.get(keyOf(userId, turnId))) ? "set" : "unset";
  } catch {
    return "unknown";
  }
}

/** Tests only: forget the client (env may change between tests) and the dev map. */
export function __resetStopFlagsForTests(): void {
  redis = undefined;
  devFlags.clear();
}

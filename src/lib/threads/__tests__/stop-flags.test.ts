// src/lib/threads/__tests__/stop-flags.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const redis = vi.hoisted(() => ({ store: new Map<string, string>(), ttl: new Map<string, number>(), fail: false }));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async set(key: string, value: string, opts?: { ex?: number }) {
      if (redis.fail) throw new Error("upstash down");
      redis.store.set(key, value);
      if (opts?.ex !== undefined) redis.ttl.set(key, opts.ex);
      return "OK";
    }
    async get(key: string) {
      if (redis.fail) throw new Error("upstash down");
      return redis.store.get(key) ?? null;
    }
  },
}));

import { __resetStopFlagsForTests, readStopFlag, setStopFlag, STOP_FLAG_TTL_S } from "../stop-flags";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";

beforeEach(() => {
  redis.store.clear();
  redis.ttl.clear();
  redis.fail = false;
  __resetStopFlagsForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("stop flags on Upstash", () => {
  beforeEach(() => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t");
  });

  it("reads back a flag only for the same user and turn", async () => {
    expect(await setStopFlag("u1", TURN)).toBe(true);
    expect(await readStopFlag("u1", TURN)).toBe("set");
    expect(await readStopFlag("u2", TURN)).toBe("unset");
  });

  it("stores the flag with a TTL, so a Stop never outlives its turn in Redis", async () => {
    await setStopFlag("u1", TURN);
    expect([...redis.ttl.values()]).toEqual([STOP_FLAG_TTL_S]);
  });

  it("says it cannot tell when Upstash fails", async () => {
    redis.fail = true;
    expect(await setStopFlag("u1", TURN)).toBe(false);
    expect(await readStopFlag("u1", TURN)).toBe("unknown");
  });
});

describe("stop flags without Upstash", () => {
  // Hermetic: a shell that exports the Upstash vars must not turn these into Upstash tests.
  beforeEach(() => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  });

  it("uses the in-process map outside production", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await setStopFlag("u1", TURN);
    expect(await readStopFlag("u1", TURN)).toBe("set");
  });

  it("forgets the in-process flag after the TTL", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T10:00:00Z"));
    await setStopFlag("u1", TURN);
    vi.setSystemTime(Date.now() + STOP_FLAG_TTL_S * 1000 + 1);
    expect(await readStopFlag("u1", TURN)).toBe("unset");
  });

  it("cannot tell in production (one process's map is not the fleet's)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(await setStopFlag("u1", TURN)).toBe(false);
    expect(await readStopFlag("u1", TURN)).toBe("unknown");
  });
});

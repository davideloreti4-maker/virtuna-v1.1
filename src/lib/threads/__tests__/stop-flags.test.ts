// src/lib/threads/__tests__/stop-flags.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const redis = vi.hoisted(() => ({
  store: new Map<string, string>(),
  ttl: new Map<string, number>(),
  fail: false,
  config: undefined as undefined | { retry?: false | { retries?: number; backoff?: (n: number) => number } },
}));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    constructor(config: typeof redis.config) {
      redis.config = config;
    }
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
  redis.config = undefined;
  __resetStopFlagsForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const warnings = () => vi.spyOn(console, "warn").mockImplementation(() => {});

describe("stop flags on Upstash", () => {
  beforeEach(() => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t");
  });

  it("reads back a flag only for the same user and turn", async () => {
    expect(await setStopFlag("u1", TURN)).toBe(true);
    expect([...redis.store.keys()]).toEqual([`chat:stop:u1:${TURN}`]);
    expect(await readStopFlag("u1", TURN)).toBe("set");
    expect(await readStopFlag("u2", TURN)).toBe("unset");
  });

  it("stores the flag with a TTL, so a Stop never outlives its turn in Redis", async () => {
    await setStopFlag("u1", TURN);
    expect([...redis.ttl.values()]).toEqual([STOP_FLAG_TTL_S]);
  });

  it("fails fast: one retry, a short backoff (the chat route reads at every round)", async () => {
    await readStopFlag("u1", TURN);
    const retry = redis.config?.retry;
    expect(retry && retry.retries).toBe(1);
    expect(retry && retry.backoff?.(0)).toBe(50);
  });

  it("says it cannot tell when Upstash fails, and says so in the log", async () => {
    const warn = warnings();
    redis.fail = true;
    expect(await setStopFlag("u1", TURN)).toBe(false);
    expect(await readStopFlag("u1", TURN)).toBe("unknown");
    expect(warn).toHaveBeenCalledTimes(2);
    for (const [msg, err] of warn.mock.calls) {
      expect(msg).toMatch(/^\[stop-flags\] /);
      expect((err as Error).message).toBe("upstash down");
    }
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

  it("warns once per process when production has no Upstash", async () => {
    const warn = warnings();
    vi.stubEnv("NODE_ENV", "production");
    await setStopFlag("u1", TURN);
    await readStopFlag("u1", TURN);
    await readStopFlag("u1", TURN);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatch(/^\[stop-flags\] UPSTASH_REDIS_REST_URL/);
  });

  it("does not warn in local dev, where the map is the honest store", async () => {
    const warn = warnings();
    vi.stubEnv("NODE_ENV", "development");
    await setStopFlag("u1", TURN);
    await readStopFlag("u1", TURN);
    expect(warn).not.toHaveBeenCalled();
  });
});

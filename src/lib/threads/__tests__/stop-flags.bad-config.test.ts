import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A malformed Upstash value must never take the chat route down (2026-12-07: a URL saved in Vercel
 * with literal quotes made `new Redis()` throw inside the flag read, and every chat POST answered
 * 500). Runs the REAL @upstash/redis client: its constructor rejects the URL synchronously, no network.
 */
import { __resetStopFlagsForTests, readStopFlag, setStopFlag } from "../stop-flags";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";

describe("stop flags with a malformed Upstash URL in production", () => {
  beforeEach(() => {
    __resetStopFlagsForTests();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", '"https://example.upstash.io"');
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("answers like an unconfigured store (not stored, unknown) instead of throwing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(setStopFlag("u1", TURN)).resolves.toBe(false);
    await expect(readStopFlag("u1", TURN)).resolves.toBe("unknown");
  });

  it("logs the bad config once, naming the variable", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await setStopFlag("u1", TURN).catch(() => {});
    await readStopFlag("u1", TURN).catch(() => {});
    await readStopFlag("u1", TURN).catch(() => {});
    const badConfigLogs = error.mock.calls.filter((c) => String(c[0]).includes("UPSTASH_REDIS_REST_URL"));
    expect(badConfigLogs).toHaveLength(1);
  });
});

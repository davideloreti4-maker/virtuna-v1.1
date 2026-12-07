import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A malformed Upstash value must never take a route down (2026-12-07: a URL saved in Vercel with
 * literal quotes, `"https://…"`, made `new Redis()` throw and every chat POST answered 500).
 * Runs the REAL @upstash/redis client: its constructor rejects the URL synchronously, no network.
 */
describe("rateLimitGuard with a malformed Upstash URL", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("UPSTASH_REDIS_REST_URL", '"https://example.upstash.io"');
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("fails open and logs the bad config once, instead of throwing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { rateLimitGuard } = await import("../rate-limit");

    await expect(rateLimitGuard("u1", "chat")).resolves.toBeNull();
    await expect(rateLimitGuard("u1", "ideas")).resolves.toBeNull();
    const badConfigLogs = error.mock.calls.filter((c) => String(c[0]).includes("UPSTASH_REDIS_REST_URL"));
    expect(badConfigLogs).toHaveLength(1);
  });
});

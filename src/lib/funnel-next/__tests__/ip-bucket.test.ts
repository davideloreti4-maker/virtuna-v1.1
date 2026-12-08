import { afterEach, describe, expect, it, vi } from "vitest";
import { isCreditQuotaExceeded } from "@/lib/billing/quota-error";
import { FREE_BUILDS_PER_IP_PER_DAY, PAY_FIRST_REFUSAL, PEEK_TIMEOUT_MS, peekFreeBuild, spendFreeBuild, type IpLimiter } from "../ip-bucket";

/** Upstash's fixed window, in memory: `max` per id. */
function store(max = FREE_BUILDS_PER_IP_PER_DAY): IpLimiter & { used: Map<string, number> } {
  const used = new Map<string, number>();
  return {
    used,
    async limit(id) {
      const n = (used.get(id) ?? 0) + 1;
      used.set(id, n);
      return { success: n <= max };
    },
    async getRemaining(id) {
      return { remaining: Math.max(0, max - (used.get(id) ?? 0)) };
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the per-IP free-build bucket", () => {
  it("three builds a day per IP, the fourth is over; another IP is its own", async () => {
    const s = store();
    expect(FREE_BUILDS_PER_IP_PER_DAY).toBe(3);
    for (let i = 0; i < 3; i++) expect(await spendFreeBuild("203.0.113.7", s)).toBe("free");
    expect(await spendFreeBuild("203.0.113.7", s)).toBe("over");
    expect(await spendFreeBuild("198.51.100.1", s)).toBe("free");
  });
  it("peeking spends nothing", async () => {
    const s = store();
    await spendFreeBuild("203.0.113.7", s);
    await spendFreeBuild("203.0.113.7", s);
    expect(await peekFreeBuild("203.0.113.7", s)).toBe("free");
    expect(await peekFreeBuild("203.0.113.7", s)).toBe("free");
    await spendFreeBuild("203.0.113.7", s);
    expect(await peekFreeBuild("203.0.113.7", s)).toBe("over");
    expect(s.used.get("203.0.113.7")).toBe(3);
  });
  it("fails open: no IP, no store, a store error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await spendFreeBuild(null, store())).toBe("open");
    expect(await spendFreeBuild("203.0.113.7", null)).toBe("open");
    const down: IpLimiter = { limit: async () => { throw new Error("ECONNRESET"); }, getRemaining: async () => { throw new Error("ECONNRESET"); } };
    expect(await spendFreeBuild("203.0.113.7", down)).toBe("open");
    expect(await peekFreeBuild("203.0.113.7", down)).toBe("open");
  });
  it("a peek the store does not answer in time fails open (getRemaining has no timeout of its own), logged once", async () => {
    vi.useFakeTimers();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const hung: IpLimiter = { limit: async () => ({ success: true }), getRemaining: () => new Promise(() => {}) };
    let answer: string | undefined;
    void peekFreeBuild("203.0.113.7", hung).then((a) => (answer = a));
    await vi.advanceTimersByTimeAsync(PEEK_TIMEOUT_MS - 1);
    expect(answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toBe("open");
    expect(error).toHaveBeenCalledOnce();
    expect(PEEK_TIMEOUT_MS).toBe(1_500);

    // A store that answers leaves no timer behind.
    expect(await peekFreeBuild("203.0.113.7", store())).toBe("free");
    expect(vi.getTimerCount()).toBe(0);
  });
  /**
   * #675: a malformed Upstash value (2026-12-07, a URL saved with literal quotes) made `new Redis()` throw and
   * took chat to 500. The bucket builds on rate-limit's own client, so it inherits that guard: the REAL
   * @upstash/redis client rejects the URL synchronously (no network), the bucket fails open, and the bad config
   * is logged once for both of the store's users (one client construction, not two).
   */
  it("fails open on a malformed Upstash value, through rate-limit's one client", async () => {
    vi.resetModules();
    vi.stubEnv("UPSTASH_REDIS_REST_URL", '"https://example.upstash.io"');
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const bucket = await import("../ip-bucket");
    const { rateLimitGuard } = await import("@/lib/http/rate-limit");

    await expect(bucket.spendFreeBuild("203.0.113.7")).resolves.toBe("open");
    await expect(bucket.peekFreeBuild("203.0.113.7")).resolves.toBe("open");
    await expect(rateLimitGuard("u1", "chat")).resolves.toBeNull();
    const badConfigLogs = error.mock.calls.filter((c) => String(c[0]).includes("UPSTASH_REDIS_REST_URL"));
    expect(badConfigLogs).toHaveLength(1);
    vi.resetModules();
  });
});

describe("PAY_FIRST_REFUSAL: the credit wall's 402 body, so every screen that reads a 402 raises the wall", () => {
  it("is the credit 402 (not a failure that blames the handle), for the IP's cap and not the per-user gate", () => {
    expect(isCreditQuotaExceeded(PAY_FIRST_REFUSAL)).toBe(true);
    expect(PAY_FIRST_REFUSAL).toMatchObject({ error: "credit_quota_exceeded", reason: "ip_daily_cap", tier: "free", inTrial: false });
  });
  it("its sentence types no number and no price (prices come from TRIAL only)", () => {
    expect(PAY_FIRST_REFUSAL.message).not.toMatch(/\d|\$|€|£/);
  });
});

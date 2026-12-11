/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const upstash = vi.hoisted(() => ({ success: true, calls: [] as string[] }));
vi.mock("@upstash/redis", () => ({ Redis: class {} }));
vi.mock("@upstash/ratelimit", () => {
  class Ratelimit {
    static fixedWindow() { return {}; }
    static slidingWindow() { return {}; }
    async limit(id: string) {
      upstash.calls.push(id);
      return { success: upstash.success, limit: 3, remaining: 0, reset: 0, pending: Promise.resolve() };
    }
    async getRemaining() {
      return { remaining: upstash.success ? 1 : 0, reset: 0, limit: 3 };
    }
  }
  return { Ratelimit };
});

const db = vi.hoisted(() => ({ subscription: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "anon-1", is_anonymous: true } }, error: null }) },
    from() {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "is", "order", "limit"]) chain[m] = () => chain;
      chain.maybeSingle = async () => ({ data: db.subscription, error: null });
      return chain;
    },
  }),
}));
// The paid read itself (Apify + the model): out of scope for the gate; it ends the stream at once, as a thin read
// (a path the route does not log, so the gate's tests print nothing).
const calibrate = vi.hoisted(() => vi.fn(async (_input: unknown, _deps?: unknown): Promise<unknown> => ({ fallback: "general", reason: "thin" })));
vi.mock("@/lib/audience/calibration", () => ({ calibrateFromScrape: calibrate }));

import { POST } from "../route";
import { PAY_FIRST_REFUSAL } from "@/lib/funnel-next/ip-bucket";

const build = (cookie?: string) =>
  POST(
    new Request("https://attilalabs.com/api/audiences/calibrate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": "203.0.113.7", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ handle: "nia.tests", type: "personal", platform: "tiktok", goalIntent: "grow", name: "@nia.tests", nicheFallback: false }),
    }),
  );

beforeEach(() => {
  // Pinned, so a shell's own values cannot change what a test means: the funnel is off unless a test turns it on,
  // and the per-user free-build gate lets every build through, as in production before 2026-12-07.
  vi.stubEnv("FUNNEL_V2", "off");
  vi.stubEnv("FUNNEL_V3", "off");
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "false");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://upstash.example");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
  upstash.success = true;
  upstash.calls = [];
  db.subscription = null;
  calibrate.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("the funnel's per-IP cap in the build route", () => {
  it("funnel on, over the cap: the pay-first 402, and nothing is read", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    upstash.success = false;
    const res = await build();
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(body).toEqual(PAY_FIRST_REFUSAL);
    // The credit wall's body, told apart from the per-user free-build gate's (`trial_required`).
    expect(body).toMatchObject({ error: "credit_quota_exceeded", reason: "ip_daily_cap" });
    expect(calibrate).not.toHaveBeenCalled();
  });
  it("funnel on, under the cap: one of the IP's builds is spent and the read runs, asked for no niche stand-in", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    const res = await build("funnel_v2=1");
    expect(res.status).toBe(200);
    await res.text();
    expect(upstash.calls).toEqual(["203.0.113.7"]);
    expect(calibrate.mock.calls[0]![0]).toMatchObject({ handle: "nia.tests", nicheFallback: false });
  });
  it("funnel off (or not previewed here): the bucket is never touched", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    await (await build()).text();
    vi.stubEnv("FUNNEL_V2", "off");
    await (await build("funnel_v2=1")).text();
    expect(upstash.calls).toEqual([]);
  });
  it("a paying user is never capped", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    upstash.success = false;
    db.subscription = { virtuna_tier: "starter" };
    expect((await build()).status).toBe(200);
    expect(upstash.calls).toEqual([]);
  });
  // v2 answers off while v3 is on (switch.ts), so the cap must also hold for v3: a funnel_v3 cookie the client sets
  // itself must not be a way around it.
  it("v3 previewed here (v2 on): a build without payment still spends one of the IP's builds", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    vi.stubEnv("FUNNEL_V3", "preview");
    const res = await build("funnel_v3=1");
    expect(res.status).toBe(200);
    await res.text();
    expect(upstash.calls).toEqual(["203.0.113.7"]);
  });
  it("v3 on for everyone, no cookie: the build spends one, and over the cap it is the pay-first 402", async () => {
    vi.stubEnv("FUNNEL_V3", "on");
    upstash.success = false;
    const res = await build();
    expect(upstash.calls).toEqual(["203.0.113.7"]);
    expect(res.status).toBe(402);
    expect(await res.json()).toEqual(PAY_FIRST_REFUSAL);
    expect(calibrate).not.toHaveBeenCalled();
  });
});

describe("a thin read in the funnel is unreadable", () => {
  it("nicheFallback: false turns the thin fallback into the unreadable error frame; without it, today's fallback frame", async () => {
    calibrate.mockResolvedValueOnce({ fallback: "general", reason: "thin" } as never);
    const funnel = await (await build()).text();
    expect(funnel).toContain("event: error");
    expect(funnel).toContain('"unreadable":true');
    expect(funnel).not.toContain("event: fallback");
    calibrate.mockResolvedValueOnce({ fallback: "general", reason: "thin" } as never);
    const plain = await POST(
      new Request("https://attilalabs.com/api/audiences/calibrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handle: "nia.tests", type: "personal", platform: "tiktok", goalIntent: "grow", name: "@nia.tests" }),
      }),
    );
    const today = await plain.text();
    expect(today).toContain("event: fallback");
    expect(today).not.toContain("unreadable");
  });
});

describe("a synthesis failure read the account fine", () => {
  it("its error frame never carries unreadable, even when the kind its message carries is not_found_or_private", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    calibrate.mockResolvedValueOnce({ error: "synthesis_failed", message: "[apify:not_found_or_private] watch read nothing" });
    const text = await (await build()).text();
    const frame = text.split("\n\n").find((f) => f.startsWith("event: error"))!;
    const data = JSON.parse(frame.split("\n").find((l) => l.startsWith("data: "))!.slice(6));
    expect(data.message).toMatch(/^We read @nia\.tests fine/);
    expect(data).not.toHaveProperty("unreadable");
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[0])).toContain("synthesis_failed");
    warn.mockRestore();
  });
});

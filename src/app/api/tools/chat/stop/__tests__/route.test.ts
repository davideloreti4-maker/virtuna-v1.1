// src/app/api/tools/chat/stop/__tests__/route.test.ts
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
// The shared limiter's store (Upstash) is the boundary: its SDK is stood in, `rateLimitGuard` runs for
// real. Upstash env stays unset except in the rate-limit test, so the stop flags use the dev map.
const limiter = vi.hoisted(() => ({
  answer: { success: true, limit: 30, remaining: 29, reset: 0 },
  prefixes: [] as string[],
  calls: [] as string[],
  redisWrites: 0,
}));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async set() {
      limiter.redisWrites++;
    }
  },
}));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow() {
      return {};
    }
    constructor(opts: { prefix: string }) {
      limiter.prefixes.push(opts.prefix);
    }
    async limit(id: string) {
      limiter.calls.push(id);
      return limiter.answer;
    }
  },
}));
import { createClient } from "@/lib/supabase/server";
import { __resetStopFlagsForTests, readStopFlag } from "@/lib/threads/stop-flags";
import { POST } from "../route";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const req = (body: unknown) =>
  new Request("http://localhost/api/tools/chat/stop", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
const signedIn = (id: string | null) =>
  (createClient as Mock).mockResolvedValue({ auth: { getUser: async () => ({ data: { user: id ? { id } : null } }) } });

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  // Hermetic: no real Upstash from the shell; the in-process map stands in, as in local dev.
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  __resetStopFlagsForTests();
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/tools/chat/stop", () => {
  it("sets the flag for the signed-in user's turn", async () => {
    signedIn("u1");
    expect((await POST(req({ turnId: TURN }))).status).toBe(204);
    expect(await readStopFlag("u1", TURN)).toBe("set");
  });

  it("refuses a visitor and a malformed turnId", async () => {
    signedIn(null);
    expect((await POST(req({ turnId: TURN }))).status).toBe(401);
    signedIn("u1");
    expect((await POST(req({ turnId: "t1" }))).status).toBe(400);
  });

  it("refuses a null body as a bad request, not a crash", async () => {
    signedIn("u1");
    expect((await POST(req(null))).status).toBe(400);
  });

  it("is rate limited per user: a refused request gets 429 and stores no flag", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
    __resetStopFlagsForTests();
    limiter.answer = { success: false, limit: 30, remaining: 0, reset: Date.now() + 30_000 };
    signedIn("u1");
    const res = await POST(req({ turnId: TURN }));
    expect(res.status).toBe(429);
    expect(limiter.calls).toEqual(["u1"]);
    expect(limiter.prefixes).toEqual(["rl:tools:chat-stop"]);
    expect(limiter.redisWrites).toBe(0);
  });
});

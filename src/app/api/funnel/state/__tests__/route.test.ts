/** @vitest-environment node */
import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

let user: { id: string; is_anonymous: boolean } | null = null;
let authError: Error | null = null;
/** A table whose reads return an error, as supabase-js does (it returns errors, it does not throw). */
let failing: string | null = null;
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user }, error: authError }) },
    from(table: string) {
      const error = table === failing ? { code: "57014", message: "canceling statement due to statement timeout" } : null;
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "is", "order", "limit"]) chain[m] = () => chain;
      chain.maybeSingle = async () => ({ data: null, error });
      chain.then = (ok: (v: unknown) => void) => ok({ data: error ? null : [], error, count: 0 });
      return chain;
    },
  }),
}));

import { GET } from "../route";

const req = (cookie?: string) => new Request("https://attilalabs.com/api/funnel/state", cookie ? { headers: { cookie } } : undefined);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  user = null;
  authError = null;
  failing = null;
});

describe("GET /api/funnel/state", () => {
  it("404 while the funnel is off for this browser", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    expect((await GET(req())).status).toBe(404);
  });
  it("401 signed out, nothing logged", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await GET(req())).status).toBe(401);
    authError = new AuthSessionMissingError();
    expect((await GET(req())).status).toBe(401);
    expect(error).not.toHaveBeenCalled();
  });
  it("the sign-in service unreachable: 503 facts_unavailable, never cached, logged (not a confident signed-out)", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    authError = new AuthRetryableFetchError("fetch failed", 0);
    const res = await GET(req());
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "facts_unavailable" });
    expect(error).toHaveBeenCalledOnce();
    expect(String(error.mock.calls[0]?.[0])).toContain("[funnel/state]");
  });
  it("a token the service refused (a stale cookie, 4xx) is a plain 401, nothing logged", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    authError = new AuthApiError("invalid JWT: token is expired", 403, "bad_jwt");
    expect((await GET(req())).status).toBe(401);
    authError = new AuthApiError("User from sub claim in JWT does not exist", 401, "user_not_found");
    expect((await GET(req())).status).toBe(401);
    expect(error).not.toHaveBeenCalled();
  });
  it.each([
    ["a 5xx", 500, "unexpected_failure"],
    ["a 429 (busy, the session may be fine)", 429, "over_request_rate_limit"],
  ])("%s from the sign-in service is an outage: 503 facts_unavailable, never cached, logged", async (_label, status, code) => {
    vi.stubEnv("FUNNEL_V2", "on");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    authError = new AuthApiError("the service failed", status, code);
    const res = await GET(req());
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "facts_unavailable" });
    expect(error).toHaveBeenCalledOnce();
  });
  it("the facts, never cached", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    user = { id: "u1", is_anonymous: true };
    const res = await GET(req("funnel_v2=1"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ userId: "u1", anonymous: true, hasPlan: false, audience: null, freeBuild: "free" });
  });
  it.each(["user_subscriptions", "audiences", "analysis_results"])(
    "a failed %s read: 503 facts_unavailable, logged, never cached (never a confident nothing)",
    async (table) => {
      vi.stubEnv("FUNNEL_V2", "on");
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      user = { id: "u1", is_anonymous: false };
      failing = table;
      const res = await GET(req());
      expect(res.status).toBe(503);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({ error: "facts_unavailable" });
      expect(error).toHaveBeenCalledOnce();
    },
  );
});

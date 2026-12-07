/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from "vitest";

let user: { id: string; is_anonymous: boolean } | null = null;
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user } }) },
    from() {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "is", "order", "limit"]) chain[m] = () => chain;
      chain.maybeSingle = async () => ({ data: null, error: null });
      chain.then = (ok: (v: unknown) => void) => ok({ data: [], error: null, count: 0 });
      return chain;
    },
  }),
}));

import { GET } from "../route";

const req = (cookie?: string) => new Request("https://attilalabs.com/api/funnel/state", cookie ? { headers: { cookie } } : undefined);

afterEach(() => {
  vi.unstubAllEnvs();
  user = null;
});

describe("GET /api/funnel/state", () => {
  it("404 while the funnel is off for this browser", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    expect((await GET(req())).status).toBe(404);
  });
  it("401 signed out", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    expect((await GET(req())).status).toBe(401);
  });
  it("the facts, never cached", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    user = { id: "u1", is_anonymous: true };
    const res = await GET(req("funnel_v2=1"));
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ userId: "u1", anonymous: true, hasPlan: false, audience: null, freeBuild: "free" });
  });
});

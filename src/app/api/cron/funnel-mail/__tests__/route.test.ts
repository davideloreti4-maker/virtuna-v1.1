/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/funnel-v3/cron-jobs", () => ({
  FUNNEL_CRON_JOBS: [
    { name: "a", run: async () => 2 },
    { name: "b", run: async () => { throw new Error("boom"); } },
  ],
}));

import { GET } from "../route";

beforeEach(() => vi.stubEnv("CRON_SECRET", "s"));
afterEach(() => vi.unstubAllEnvs());

describe("cron/funnel-mail", () => {
  it("refuses without the bearer", async () => {
    expect((await GET(new Request("https://x/api/cron/funnel-mail"))).status).toBe(401);
  });
  it("runs every job; one failure does not stop the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await GET(new Request("https://x/api/cron/funnel-mail", { headers: { authorization: "Bearer s" } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ran: { a: 2, b: "failed" } });
  });
});

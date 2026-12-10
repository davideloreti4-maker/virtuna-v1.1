/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updates: Array<{ values: unknown; user: unknown }> = [];
let writeError: { message: string } | null = null;
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: () => ({
      update: (values: unknown) => ({ eq: (_c: string, user: unknown) => ({ is: async () => (updates.push({ values, user }), { error: writeError }) }) }),
    }),
  }),
}));

import { unsubscribeToken } from "@/lib/email/unsubscribe";
import { GET, POST } from "../route";

const U = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  updates.length = 0;
  writeError = null;
});
afterEach(() => vi.unstubAllEnvs());

describe("unsubscribe route", () => {
  it("GET with a valid token unsubscribes and says so", async () => {
    const res = await GET(new Request(`https://x/api/email/unsubscribe?t=${encodeURIComponent(unsubscribeToken(U))}`));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("You're unsubscribed");
    expect(updates).toEqual([{ values: { unsubscribed_at: expect.any(String) }, user: U }]);
  });
  it("one-click POST", async () => {
    const res = await POST(new Request(`https://x/api/email/unsubscribe?t=${encodeURIComponent(unsubscribeToken(U))}`, { method: "POST" }));
    expect(res.status).toBe(200);
    expect(updates).toHaveLength(1);
  });
  it("a bad token changes nothing", async () => {
    expect((await GET(new Request("https://x/api/email/unsubscribe?t=junk"))).status).toBe(400);
    expect((await POST(new Request("https://x/api/email/unsubscribe?t=junk", { method: "POST" }))).status).toBe(400);
    expect(updates).toEqual([]);
  });
  it("a failed write is never reported as done", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    writeError = { message: "db down" };
    const t = encodeURIComponent(unsubscribeToken(U));
    const res = await GET(new Request(`https://x/api/email/unsubscribe?t=${t}`));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("You're unsubscribed");
    expect((await POST(new Request(`https://x/api/email/unsubscribe?t=${t}`, { method: "POST" }))).status).toBe(500);
  });
});

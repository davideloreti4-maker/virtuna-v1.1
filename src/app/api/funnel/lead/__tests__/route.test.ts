/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Only the edges are faked: the two Supabase clients (auth server, database) and the Upstash-backed rate limit.
 * The route's own gates, the body rules (`parseLeadPatch`, `readHandle`, `cleanEmail`) and the row it builds run.
 */
let user: { id: string; email?: string | null; is_anonymous?: boolean } | null = { id: "u1", email: null, is_anonymous: true };
const upserts: Array<Record<string, unknown>> = [];
const upsertOptions: Array<unknown> = [];
let upsertError: { message: string } | null = null;
let limited: Response | null = null;

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user }, error: user ? null : { message: "no" } }) } }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: () => ({
      upsert: async (row: Record<string, unknown>, options?: unknown) => (upserts.push(row), upsertOptions.push(options), { error: upsertError }),
    }),
  }),
}));
vi.mock("@/lib/http/rate-limit", () => ({ rateLimitGuard: async () => limited }));

import { POST } from "../route";

const post = (body: unknown, headers: Record<string, string> = { "content-type": "application/json" }) =>
  POST(new Request("https://x/api/funnel/lead", { method: "POST", headers, body: JSON.stringify(body) }));

beforeEach(() => {
  user = { id: "u1", email: null, is_anonymous: true };
  upserts.length = 0;
  upsertOptions.length = 0;
  upsertError = null;
  limited = null;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/funnel/lead", () => {
  it("upserts the caller's row", async () => {
    const res = await post({ goal: "sell", platform: "instagram", handle: "bo" });
    expect(res.status).toBe(204);
    expect(upserts[0]).toMatchObject({ user_id: "u1", goal: "sell", platform: "instagram", handle: "bo", no_account: false });
    expect(upsertOptions[0]).toEqual({ onConflict: "user_id" });
  });
  it("writes only the keys the body carried, and stamps updated_at", async () => {
    await post({ goal: "grow" });
    expect(Object.keys(upserts[0]!).sort()).toEqual(["goal", "updated_at", "user_id"]);
    expect(Number.isNaN(Date.parse(String(upserts[0]!.updated_at)))).toBe(false);
  });
  it("stamps email_at with the email", async () => {
    await post({ email: "a@b.co" });
    expect(upserts[0]).toMatchObject({ user_id: "u1", email: "a@b.co" });
    expect(typeof upserts[0]!.email_at).toBe("string");
  });
  it("ignores an email for a signed-in account with its own", async () => {
    user = { id: "u2", email: "me@x.co", is_anonymous: false };
    const res = await post({ email: "other@b.co", goal: "grow" });
    expect(res.status).toBe(204);
    expect(upserts[0]).not.toHaveProperty("email");
    expect(upserts[0]).not.toHaveProperty("email_at");
  });
  it("takes the email of a signed-in account that has none", async () => {
    user = { id: "u3", email: null, is_anonymous: false };
    await post({ email: "a@b.co" });
    expect(upserts[0]).toMatchObject({ user_id: "u3", email: "a@b.co" });
  });
  it("the row is the session's: a user_id in the body is not an answer", async () => {
    expect((await post({ goal: "grow", user_id: "someone-else" })).status).toBe(204);
    expect(upserts[0]!.user_id).toBe("u1");
  });
  it("401 signed out, 400 on a bad body, 500 on a failed write", async () => {
    user = null;
    expect((await post({ goal: "grow" })).status).toBe(401);
    user = { id: "u1" };
    expect((await post({ goal: "x" })).status).toBe(400);
    upsertError = { message: "down" };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await post({ goal: "grow" })).status).toBe(500);
  });
  it("400 on a body that is not JSON", async () => {
    const res = await POST(new Request("https://x/api/funnel/lead", { method: "POST", headers: { "content-type": "application/json" }, body: "{" }));
    expect(res.status).toBe(400);
    expect(upserts).toHaveLength(0);
  });
  it("429 when the rate limit answers, before any write", async () => {
    limited = Response.json({ error: "slow" }, { status: 429 });
    expect((await post({ goal: "grow" })).status).toBe(429);
    expect(upserts).toHaveLength(0);
  });
  it("refuses a cross-origin or non-JSON post before any write", async () => {
    expect((await post({ goal: "grow" }, { "content-type": "text/plain" })).status).toBe(415);
    expect((await post({ goal: "grow" }, { "content-type": "application/json", origin: "https://evil.example" })).status).toBe(403);
    expect(upserts).toHaveLength(0);
  });
});

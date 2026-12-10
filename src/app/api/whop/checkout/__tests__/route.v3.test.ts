/** @vitest-environment node */
/**
 * POST /api/whop/checkout — funnel v3 (spec 2026-12-10 part 1). The v3 buyer is an anonymous visitor: Whop
 * returns them to Home's first run (`/home?funnel=paid`, a server literal), and the session's metadata carries
 * the email the funnel's step 1 kept (their own `funnel_leads` row) when the account has none. A failed lead
 * read never blocks the checkout and its log never holds the email.
 *
 * Real: the route, the plan resolver, the trial rule, the referrer lookup (no cookie, so it looks nothing up).
 * Stood in for: the session Supabase client and `fetch` toward Whop. Every id and email is made up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PRODUCT_STARTER = "prod_full_starter";
const TRIAL_STARTER = "plan_trial_starter";
let user: { id: string; email: string | null | undefined; is_anonymous: boolean } = { id: "u1", email: null, is_anonymous: true };
let leadRow: { email: string | null } | null = null;
let leadError: { message: string } | null = null;
// Every `funnel_leads` read's calls, so a test sees the read is the caller's own row and nothing else.
const leadReads: unknown[][][] = [];

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: vi.fn(async () => ({ data: { user }, error: null })) },
    from: vi.fn((table: string) => {
      const calls: unknown[][] = [];
      if (table === "funnel_leads") leadReads.push(calls);
      const chain = {
        select: vi.fn((...a: unknown[]) => (calls.push(["select", ...a]), chain)),
        eq: vi.fn((...a: unknown[]) => (calls.push(["eq", ...a]), chain)),
        maybeSingle: vi.fn(async () =>
          table === "funnel_leads" ? { data: leadError ? null : leadRow, error: leadError } : { data: null, error: null },
        ),
      };
      return chain;
    }),
  })),
}));
// Earn's referrer lookup runs for real: the request carries no referral cookie, so it looks nothing up (as in route.test.ts).

function mockWhopFetch() {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
      return Response.json({ id: "ch_v3" });
    }),
  );
  return calls;
}

// `lib/whop/config` reads the plan ids when it loads, so the route is imported after the env is stubbed.
async function post(body: unknown) {
  const { POST } = await import("../route");
  return POST(new Request("https://x/api/whop/checkout", { method: "POST", body: JSON.stringify(body) }));
}

const metadataOf = (call: { body: Record<string, unknown> }) => call.body.metadata as Record<string, unknown>;

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
  vi.stubEnv("WHOP_API_KEY", "k");
  vi.stubEnv("WHOP_TRIAL_PLAN_ID_STARTER", TRIAL_STARTER);
  vi.stubEnv("WHOP_PRODUCT_ID_STARTER", PRODUCT_STARTER);
  user = { id: "u1", email: null, is_anonymous: true };
  leadRow = null;
  leadError = null;
  leadReads.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("funnel v3", () => {
  it("returns to Home's first run and carries the lead's email", async () => {
    leadRow = { email: "lead@b.co" };
    const calls = mockWhopFetch();
    const res = await post({ planId: "starter", trial: true, funnel: "v3" });
    expect(res.status).toBe(200);
    expect(calls[0]!.body.redirect_url).toBe("https://attilalabs.com/home?funnel=paid");
    expect(metadataOf(calls[0]!).supabase_email).toBe("lead@b.co");
    expect(metadataOf(calls[0]!).supabase_user_id).toBe("u1");
    expect(calls[0]!.body.plan_id).toBe(TRIAL_STARTER);
    // The caller's own row, by their id; nothing from the request.
    expect(leadReads).toEqual([[["select", "email"], ["eq", "user_id", "u1"]]]);
  });

  it("a lead read failure never blocks the checkout, and its log never holds the email", async () => {
    leadRow = { email: "lead@b.co" };
    leadError = { message: "down" };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const calls = mockWhopFetch();
    const res = await post({ planId: "starter", trial: true, funnel: "v3" });
    expect(res.status).toBe(200);
    expect(calls[0]!.body.redirect_url).toBe("https://attilalabs.com/home?funnel=paid");
    // No email: the key is left out, as the route always sent it (never `null`).
    expect(metadataOf(calls[0]!)).not.toHaveProperty("supabase_email");
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("[checkout] funnel lead read failed"), "down");
    expect(JSON.stringify(logged.mock.calls)).not.toContain("lead@b.co");
  });

  it("no lead row (or a row without an email) leaves the email key out, and the checkout goes on", async () => {
    const calls = mockWhopFetch();
    await post({ planId: "starter", trial: true, funnel: "v3" });
    leadRow = { email: null };
    await post({ planId: "starter", trial: true, funnel: "v3" });
    user = { id: "u1", email: undefined, is_anonymous: true };
    await post({ planId: "starter", trial: true, funnel: "v3" });
    user = { id: "u1", email: "", is_anonymous: true };
    await post({ planId: "starter", trial: true, funnel: "v3" });
    expect(calls).toHaveLength(4);
    for (const c of calls) {
      expect(c.body.redirect_url).toBe("https://attilalabs.com/home?funnel=paid");
      expect(metadataOf(c)).not.toHaveProperty("supabase_email");
      expect(metadataOf(c).supabase_user_id).toBe("u1");
    }
  });

  it("an empty account email counts as none: the lead's is used", async () => {
    user = { id: "u1", email: "", is_anonymous: true };
    leadRow = { email: "lead@b.co" };
    const calls = mockWhopFetch();
    await post({ planId: "starter", trial: true, funnel: "v3" });
    expect(metadataOf(calls[0]!).supabase_email).toBe("lead@b.co");
  });

  it("an account with its own email keeps it, and the lead is never read", async () => {
    user = { id: "u2", email: "own@b.co", is_anonymous: false };
    leadRow = { email: "lead@b.co" };
    const calls = mockWhopFetch();
    await post({ planId: "starter", trial: true, funnel: "v3" });
    expect(metadataOf(calls[0]!).supabase_email).toBe("own@b.co");
    expect(calls[0]!.body.redirect_url).toBe("https://attilalabs.com/home?funnel=paid");
    expect(leadReads).toEqual([]);
  });

  it("outside v3 the lead is never read and every return is as before", async () => {
    user = { id: "u1", email: undefined, is_anonymous: true };
    leadRow = { email: "lead@b.co" };
    const calls = mockWhopFetch();
    await post({ planId: "starter", trial: true, funnel: true });
    await post({ planId: "starter", trial: true });
    await post({ planId: "starter", trial: true, funnel: "v2" });
    await post({ planId: "starter", trial: true, funnel: "V3" });
    expect(calls.map((c) => c.body.redirect_url)).toEqual([
      "https://attilalabs.com/home?checkout=success",
      "https://attilalabs.com/settings?tab=billing&checkout=success",
      "https://attilalabs.com/audience/new?funnel=paid",
      "https://attilalabs.com/settings?tab=billing&checkout=success",
    ]);
    // The wire format is today's: an account without an email sends no `supabase_email` key.
    for (const c of calls) expect(metadataOf(c)).not.toHaveProperty("supabase_email");
    expect(leadReads).toEqual([]);
  });

  it("outside v3 the account's email goes out exactly as the account holds it", async () => {
    const calls = mockWhopFetch();
    user = { id: "u2", email: "own@b.co", is_anonymous: false };
    await post({ planId: "starter", trial: true });
    user = { id: "u1", email: "", is_anonymous: true };
    await post({ planId: "starter", trial: true, funnel: true });
    expect(metadataOf(calls[0]!).supabase_email).toBe("own@b.co");
    expect(metadataOf(calls[1]!).supabase_email).toBe("");
    expect(leadReads).toEqual([]);
  });
});

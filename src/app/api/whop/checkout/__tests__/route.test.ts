import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * The checkout resolver. What matters:
 *   1. ONE TRIAL PER ACCOUNT — an account that has ever opened a trial window
 *      (trial_used_at history, or a legacy trial_started_at) gets the FULL-PRICE SKU even
 *      when it asks for the trial, and the response says so (trialApplied=false,
 *      trialDenied=true) so the modal's heading matches the embed's price.
 *   2. A missing plan id is a 503, never a silent grant.
 *   3. `trialApplied` is what was RESOLVED, not what was requested — false too when the
 *      trial SKU env is unset and the resolver fell back to full price.
 */

const PRODUCT_STARTER = "prod_full_starter";
const TRIAL_STARTER = "plan_trial_starter";

// The subscription row the route reads; each test sets it.
let subRow: Record<string, unknown> | null = null;
// The funnel's audience row the route reads back (the caller's own, or none); each funnel test sets it.
let audienceRow: { id: string } | null = null;
// supabase-js returns a read's error (it does not throw).
let audienceError: { message: string } | null = null;
// Every `audiences` read's filters, so the test sees the read is scoped to the caller.
const audienceReads: unknown[][][] = [];

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: "u1", email: "u1@test.local" } },
        error: null,
      })),
    },
    from: vi.fn((table: string) => {
      const calls: unknown[][] = [];
      if (table === "audiences") audienceReads.push(calls);
      const chain = {
        select: vi.fn((...a: unknown[]) => (calls.push(["select", ...a]), chain)),
        eq: vi.fn((...a: unknown[]) => (calls.push(["eq", ...a]), chain)),
        maybeSingle: vi.fn(async () =>
          table === "audiences" ? { data: audienceError ? null : audienceRow, error: audienceError } : { data: subRow, error: null },
        ),
      };
      return chain;
    }),
  })),
}));

function mockWhopFetch() {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
      return new Response(JSON.stringify({ id: "chk_123" }), { status: 200 });
    })
  );
  return calls;
}

async function post(body: unknown) {
  const { POST } = await import("../route");
  return POST(
    new Request("http://test.local/api/whop/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

beforeEach(() => {
  vi.resetModules();
  subRow = null;
  audienceRow = null;
  audienceError = null;
  audienceReads.length = 0;
  process.env.WHOP_PRODUCT_ID_STARTER = PRODUCT_STARTER;
  process.env.WHOP_TRIAL_PLAN_ID_STARTER = TRIAL_STARTER;
  process.env.WHOP_API_KEY = "test_key";
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.WHOP_PRODUCT_ID_STARTER;
  delete process.env.WHOP_TRIAL_PLAN_ID_STARTER;
  delete process.env.WHOP_API_KEY;
});

describe("POST /api/whop/checkout — the endpoint it actually calls", () => {
  /**
   * REGRESSION GUARD. This suite stubbed `fetch` wholesale and asserted only the request
   * BODY, so it stayed green for months while the route POSTed
   * `https://api.whop.com/api/v5/checkout_sessions` — an endpoint Whop had REMOVED, which
   * answers 404. Every real checkout would have 500'd. A mocked transport proves the
   * shape of a call, never its destination; pin the destination explicitly.
   */
  it("POSTs Whop's current checkout endpoint, not a removed API version", async () => {
    const calls = mockWhopFetch();
    subRow = null;

    await post({ planId: "starter", trial: true });

    const { WHOP_CHECKOUT_ENDPOINT } = await import("../route");
    expect(calls[0]!.url).toBe(WHOP_CHECKOUT_ENDPOINT);
    expect(calls[0]!.url).toBe(
      "https://api.whop.com/api/v1/checkout_configurations"
    );
    expect(calls[0]!.url).not.toContain("/v5/");
  });
});

describe("POST /api/whop/checkout — one trial per account", () => {
  it("sells a first-time trial the $1 SKU and says trialApplied", async () => {
    const calls = mockWhopFetch();
    subRow = null; // never subscribed, never trialed

    const res = await post({ planId: "starter", trial: true });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(calls[0]!.body.plan_id).toBe(TRIAL_STARTER);
    expect(json.trialApplied).toBe(true);
    expect(json.trialDenied).toBe(false);
  });

  it("denies a SECOND trial — trial_used_at history wins over the request", async () => {
    const calls = mockWhopFetch();
    subRow = { trial_used_at: "2026-06-01T00:00:00Z" }; // trialed before, window long gone

    const res = await post({ planId: "starter", trial: true });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(calls[0]!.body.plan_id).toBe(PRODUCT_STARTER); // full price, quietly
    expect(json.trialApplied).toBe(false);
    expect(json.trialDenied).toBe(true);
  });

  it("treats a legacy trial_started_at as used too (pre-migration rows)", async () => {
    const calls = mockWhopFetch();
    subRow = { trial_started_at: "2026-07-01T00:00:00Z" };

    const res = await post({ planId: "starter", trial: true });
    const json = await res.json();

    expect(calls[0]!.body.plan_id).toBe(PRODUCT_STARTER);
    expect(json.trialDenied).toBe(true);
  });

  it("reports trialApplied=false when the trial SKU env is unset (full-price fallback)", async () => {
    const calls = mockWhopFetch();
    delete process.env.WHOP_TRIAL_PLAN_ID_STARTER;
    subRow = null;

    const res = await post({ planId: "starter", trial: true });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(calls[0]!.body.plan_id).toBe(PRODUCT_STARTER); // never undercharge
    expect(json.trialApplied).toBe(false); // …and never SAY $1 when it isn't
    expect(json.trialDenied).toBe(false); // not a denial — a config gap
  });

  it("503s when the plan has no Whop id at all — never a silent grant", async () => {
    mockWhopFetch();
    delete process.env.WHOP_PRODUCT_ID_STARTER;
    delete process.env.WHOP_TRIAL_PLAN_ID_STARTER;

    const res = await post({ planId: "starter", trial: false });
    expect(res.status).toBe(503);
  });

  it("400s an unknown plan id", async () => {
    mockWhopFetch();
    const res = await post({ planId: "enterprise", trial: false });
    expect(res.status).toBe(400);
  });
});

describe("POST /api/whop/checkout — where the buyer lands after paying", () => {
  it("sends the FUNNEL buyer back to /home — an anonymous visitor has no business on /settings", async () => {
    const calls = mockWhopFetch();
    subRow = null;

    await post({ planId: "starter", trial: true, funnel: true });

    const redirect = String(calls[0]!.body.redirect_url);
    expect(redirect).toContain("/home?checkout=success");
    expect(redirect).not.toContain("/settings");
  });

  it("keeps the settings redirect for a normal (non-funnel) checkout", async () => {
    const calls = mockWhopFetch();
    subRow = null;

    await post({ planId: "starter", trial: true });

    expect(String(calls[0]!.body.redirect_url)).toContain(
      "/settings?tab=billing&checkout=success"
    );
  });

  it("funnel v2: Whop returns the buyer to the audience their build made, read back from their own row", async () => {
    const calls = mockWhopFetch();
    audienceRow = { id: "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa" };
    await post({ planId: "starter", trial: true, funnel: "v2", funnelAudienceId: "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa" });
    expect(calls[0]!.body.redirect_url).toBe("http://localhost:3000/audience/0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa?funnel=paid");
    expect(audienceReads).toEqual([
      [["select", "id"], ["eq", "id", "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa"], ["eq", "user_id", "u1"]],
    ]);
  });

  it("funnel v2: an id that is not the caller's, not an id, or none returns to the build page, never echoed", async () => {
    const calls = mockWhopFetch();
    audienceRow = null; // no row of the caller's holds it
    await post({ planId: "starter", trial: true, funnel: "v2", funnelAudienceId: "11111111-2222-4333-8444-555555555555" });
    await post({ planId: "starter", trial: true, funnel: "v2", funnelAudienceId: "../../settings" });
    await post({ planId: "starter", trial: true, funnel: "v2" });
    for (const c of calls) expect(c.body.redirect_url).toBe("http://localhost:3000/audience/new?funnel=paid");
    // Only the id-shaped value was looked up; nothing else reaches the database.
    expect(audienceReads).toHaveLength(1);
  });

  it("funnel v2: a failed read of the caller's audience returns to the build page and is logged", async () => {
    const calls = mockWhopFetch();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    audienceError = { message: "canceling statement due to statement timeout" };
    await post({ planId: "starter", trial: true, funnel: "v2", funnelAudienceId: "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa" });
    expect(calls[0]!.body.redirect_url).toBe("http://localhost:3000/audience/new?funnel=paid");
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("[checkout] funnel audience read failed"), audienceError);
    logged.mockRestore();
  });

  it("an audience id outside the v2 funnel is never read and changes no return", async () => {
    const calls = mockWhopFetch();
    audienceRow = { id: "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa" };
    await post({ planId: "starter", trial: true, funnel: true, funnelAudienceId: "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa" });
    await post({ planId: "starter", trial: true, funnelAudienceId: "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa" });
    expect(calls[0]!.body.redirect_url).toBe("http://localhost:3000/home?checkout=success");
    expect(calls[1]!.body.redirect_url).toBe("http://localhost:3000/settings?tab=billing&checkout=success");
    expect(audienceReads).toEqual([]);
  });

  it("the old funnel and a plain checkout keep their returns", async () => {
    const calls = mockWhopFetch();

    await post({ planId: "starter", trial: true, funnel: true });
    await post({ planId: "starter", trial: true });

    expect(calls[0]!.body.redirect_url).toBe("http://localhost:3000/home?checkout=success");
    expect(calls[1]!.body.redirect_url).toBe("http://localhost:3000/settings?tab=billing&checkout=success");
  });
});

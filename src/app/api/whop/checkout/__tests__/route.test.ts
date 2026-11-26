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

// The subscription row the route reads; each test sets it. `subError` makes the read fail.
let subRow: Record<string, unknown> | null = null;
let subError: { message: string } | null = null;

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: "u1", email: "u1@test.local" } },
        error: null,
      })),
    },
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn(async () => ({ data: subError ? null : subRow, error: subError })),
    })),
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
  subError = null;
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
});

describe("POST /api/whop/checkout — what is for sale", () => {
  const ANNUAL_STARTER = "plan_annual_starter";

  beforeEach(() => {
    process.env.WHOP_ANNUAL_PLAN_ID_STARTER = ANNUAL_STARTER;
    process.env.WHOP_PRODUCT_ID_PRO = "prod_full_pro";
  });
  afterEach(() => {
    delete process.env.WHOP_ANNUAL_PLAN_ID_STARTER;
    delete process.env.WHOP_PRODUCT_ID_PRO;
  });

  it("refuses Studio: it is not sold", async () => {
    const calls = mockWhopFetch();
    process.env.WHOP_PRODUCT_ID_STUDIO = "prod_full_studio";
    try {
      const res = await post({ planId: "studio" });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "plan_not_offered" });
      expect(calls).toHaveLength(0);
    } finally {
      delete process.env.WHOP_PRODUCT_ID_STUDIO;
    }
  });

  it("refuses annual on Pro: only Creator has an annual plan", async () => {
    const calls = mockWhopFetch();
    const res = await post({ planId: "pro", billing: "annual" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "annual_unavailable" });
    expect(calls).toHaveLength(0);
  });

  it("refuses a billing cycle that does not exist", async () => {
    const calls = mockWhopFetch();
    const res = await post({ planId: "starter", billing: "weekly" });
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("annual Creator buys the annual plan, ignores `trial`, and says billing annual", async () => {
    const calls = mockWhopFetch();
    subRow = null; // the trial is still available, and still not applied
    const res = await post({ planId: "starter", billing: "annual", trial: true });
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(calls[0]!.body.plan_id).toBe(ANNUAL_STARTER);
    expect(json).toEqual({
      checkoutConfigId: "chk_123",
      planId: "starter",
      billing: "annual",
      trialApplied: false,
      trialDenied: false,
    });
  });

  it("annual with the annual plan unset: the 503 'unavailable', never the monthly plan", async () => {
    const calls = mockWhopFetch();
    delete process.env.WHOP_ANNUAL_PLAN_ID_STARTER;
    const res = await post({ planId: "starter", billing: "annual" });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Checkout is unavailable for this plan" });
    expect(calls).toHaveLength(0);
  });

  it("monthly is the default, and the response says so", async () => {
    const calls = mockWhopFetch();
    const res = await post({ planId: "pro" });
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(calls[0]!.body.plan_id).toBe("prod_full_pro");
    expect(json.billing).toBe("monthly");
  });
});

describe("POST /api/whop/checkout — one membership at a time", () => {
  it.each([
    ["active", { trial: true }],
    ["active", { trial: false }],
    ["past_due", { trial: false }],
    ["active", { billing: "annual" }],
  ])("a %s membership (%o): 409 plan_running, and Whop is never called", async (status, extra) => {
    process.env.WHOP_ANNUAL_PLAN_ID_STARTER = "plan_annual_starter";
    try {
      const calls = mockWhopFetch();
      subRow = { whop_membership_id: "mem_test1", whop_product_id: PRODUCT_STARTER, status, virtuna_tier: "starter" };
      const res = await post({ planId: "starter", ...extra });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "plan_running" });
      expect(calls).toHaveLength(0);
    } finally {
      delete process.env.WHOP_ANNUAL_PLAN_ID_STARTER;
    }
  });

  it.each([
    ["cancelled", { whop_membership_id: "mem_test1", status: "cancelled", virtuna_tier: "free" }],
    ["expired", { whop_membership_id: "mem_test1", status: "expired", virtuna_tier: "free" }],
    ["an active row with no membership (never bought)", { status: "active", virtuna_tier: "free" }],
    ["no row", null],
  ])("%s: may buy", async (_why, row) => {
    const calls = mockWhopFetch();
    subRow = row;
    const res = await post({ planId: "starter", trial: false });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body.plan_id).toBe(PRODUCT_STARTER);
  });
});

describe("POST /api/whop/checkout — a row that cannot be read", () => {
  it.each([
    ["a trial", { planId: "starter", trial: true }],
    ["a full-price checkout", { planId: "starter", trial: false }],
  ])("%s: 503 plan_check_failed, retryable, and Whop is never called", async (_why, body) => {
    const calls = mockWhopFetch();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    subError = { message: "connection lost" };
    const res = await post(body);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "plan_check_failed" });
    expect(calls).toHaveLength(0);
    // Logged, without the buyer's id.
    const logged = log.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
    expect(logged).toContain("[checkout] subscription read failed");
    expect(logged).not.toContain("u1");
    log.mockRestore();
  });

  it("a read that throws: the same 503", async () => {
    const calls = mockWhopFetch();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { createClient } = await import("@/lib/supabase/server");
    vi.mocked(createClient).mockImplementationOnce(async () =>
      ({
        auth: { getUser: async () => ({ data: { user: { id: "u1", email: "u1@test.local" } }, error: null }) },
        from: () => ({
          select() { return this; },
          eq() { return this; },
          maybeSingle: async () => { throw new Error("socket hang up"); },
        }),
      }) as never
    );
    const res = await post({ planId: "starter" });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "plan_check_failed" });
    expect(calls).toHaveLength(0);
  });
});

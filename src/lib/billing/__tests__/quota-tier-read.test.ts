import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

// The database is the only fake. The service client answers the dollar meter's spend read (BILLING_METER=usd).
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ rpc: async () => ({ data: 0, error: null }) }),
}));

import { getCreditQuotaVerdict } from "../quota";
import { DEMO_ACTION } from "@/lib/pricing";

/**
 * getCreditQuotaVerdict when the `user_subscriptions` read FAILS.
 *
 * supabase-js does not throw a failed query: it RESOLVES `{ data: null, error }`, even when fetch itself fails
 * (postgrest-js catches that and resolves `code: ""`). Ignoring `error` read every failed read as "no row":
 * tier `free`, allowance 0, and a paying customer got the credit wall on a DB blip. The fakes below resolve the
 * error the way the library does; a fake that THROWS would reach the fail-open catch with or without the fix.
 */

/** The shapes postgrest-js resolves: a Postgres error, a statement timeout, and fetch failing. */
const FAILED_READS = [
  { code: "08006", message: "connection failure", details: null, hint: null },
  { code: "57014", message: "canceling statement due to statement timeout", details: null, hint: null },
  { code: "", message: "TypeError: fetch failed", details: "TypeError: fetch failed", hint: "" },
];

/**
 * The user's own client. `user_subscriptions` resolves `sub`; the credit sum (`credits_used_since`) answers 0 and the
 * ledger's delivered-run count answers 0, so an unfixed read reaches its REAL refusal, not a fail-open.
 */
function userClient(sub: { data: Record<string, unknown> | null; error: Record<string, unknown> | null }) {
  const from = vi.fn((table: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "not", "gte", "limit"]) b[m] = () => b;
    b.maybeSingle = async () => (table === "user_subscriptions" ? sub : { data: null, error: null });
    b.then = (resolve: (v: unknown) => void) => resolve({ count: 0, error: null });
    return b;
  });
  return { rpc: vi.fn(async () => ({ data: 0, error: null })), from } as unknown as SupabaseClient;
}

const U1 = { id: "u1" };
const ANON = { id: "anon-1", is_anonymous: true };
const NOW = new Date("2026-12-09T15:00:00Z");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// `BILLING_METER=usd` is read by the dollar meter (PR #708). Each case runs under both values, so the failed read
// must fail the same way whichever meter is on.
describe.each([
  ["credits (BILLING_METER unset)", ""],
  ["usd (BILLING_METER=usd)", "usd"],
])("a failed tier read, meter %s", (_name, meter) => {
  beforeEach(() => {
    vi.stubEnv("BILLING_METER", meter);
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("USAGE_METER_ENV", "");
    vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
  });

  it.each(FAILED_READS)("lets a real user through (fails OPEN) on error code $code", async (error) => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const v = await getCreditQuotaVerdict(userClient({ data: null, error }), U1, "hooks", 1, NOW);
    expect(v).toMatchObject({ allowed: true, enforced: true, reason: null, isDemo: false });
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("tier lookup failed — failing open"), error);
  });

  it.each(FAILED_READS)("refuses an anonymous visitor (fails CLOSED) on error code $code", async (error) => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    // The free Test, unused: read as "no row", the visitor would be GIVEN it. Failing closed refuses it.
    const v = await getCreditQuotaVerdict(userClient({ data: null, error }), ANON, DEMO_ACTION, 10, NOW);
    expect(v).toMatchObject({ allowed: false, enforced: true, reason: "demo_used", isDemo: true });
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("failing CLOSED (anonymous)"), error);
  });

  it("an anonymous visitor asking for more than the Test gets the trial door", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const v = await getCreditQuotaVerdict(userClient({ data: null, error: FAILED_READS[0]! }), ANON, "ideas", 1, NOW);
    expect(v).toMatchObject({ allowed: false, reason: "trial_required" });
  });

  it("a real user with the flag off is let through too", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const v = await getCreditQuotaVerdict(userClient({ data: null, error: FAILED_READS[0]! }), U1, "hooks", 1, NOW);
    expect(v).toMatchObject({ allowed: true, enforced: false });
  });

  // The fix must not turn a successful read into a fail-open.
  it("no row and no error is still tier free: refused, nothing logged", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const v = await getCreditQuotaVerdict(userClient({ data: null, error: null }), U1, "hooks", 1, NOW);
    expect(v).toMatchObject({ allowed: false, tier: "free", reason: "allowance" });
    expect(errors).not.toHaveBeenCalled();
  });

  it("a paying row is read as its tier", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const v = await getCreditQuotaVerdict(userClient({ data: { virtuna_tier: "starter" }, error: null }), U1, "hooks", 1, NOW);
    expect(v).toMatchObject({ allowed: true, tier: "starter", reason: null });
    expect(errors).not.toHaveBeenCalled();
  });
});

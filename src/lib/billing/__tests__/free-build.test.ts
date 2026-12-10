import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FREE_AUDIENCE_BUILDS, freeBuildRefusal, payingNow, payingRow } from "../free-build";

/** Supabase stand-in: the subscription row and the count of calibrated audiences. */
function fake(opts: { sub?: Record<string, unknown> | null; audiences?: number; subError?: unknown; countError?: unknown }) {
  const queried: string[] = [];
  return {
    queried,
    client: {
      from(table: string) {
        queried.push(table);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const b: any = {
          select: () => b,
          eq: () => b,
          not: () => b,
          maybeSingle: async () => ({ data: opts.sub ?? null, error: opts.subError ?? null }),
          then: (resolve: (v: unknown) => void) => resolve({ count: opts.audiences ?? 0, error: opts.countError ?? null }),
        };
        return b;
      },
    },
  };
}

const NOW = new Date("2026-11-26T12:00:00Z");
const user = { id: "u1" };

beforeEach(() => vi.stubEnv("BILLING_ENFORCE_QUOTA", "true"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("one free audience build per account", () => {
  it("the first build is free", async () => {
    expect(await freeBuildRefusal(fake({ audiences: 0 }).client as never, user, NOW)).toBeNull();
  });

  it("a second, without trial or plan, is the trial's door (402 body, reason trial_required, nothing counted)", async () => {
    const refusal = await freeBuildRefusal(fake({ audiences: FREE_AUDIENCE_BUILDS }).client as never, user, NOW);
    // The wall's one 402 shape, exactly: no credit count, no cost, and no meter fields (a funnel door carries none).
    expect(refusal).toEqual({
      error: "credit_quota_exceeded",
      message: expect.stringMatching(/^\$1 unlocks the whole platform/),
      tier: "free",
      inTrial: false,
      reason: "trial_required",
    });
  });

  it("a plan or a running trial: never capped, and the audiences are not even counted", async () => {
    const paid = fake({ sub: { virtuna_tier: "starter" }, audiences: 4 });
    expect(await freeBuildRefusal(paid.client as never, user, NOW)).toBeNull();
    expect(paid.queried).toEqual(["user_subscriptions"]);
    const trial = fake({ sub: { virtuna_tier: "free", trial_started_at: "2026-11-25T12:00:00Z", trial_ends_at: "2026-12-02T12:00:00Z" }, audiences: 4 });
    expect(await freeBuildRefusal(trial.client as never, user, NOW)).toBeNull();
  });

  it("a failed read lets the build run (it is cheap; a blip must not wall a new creator)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await freeBuildRefusal(fake({ subError: { code: "XX000" } }).client as never, user, NOW)).toBeNull();
    expect(await freeBuildRefusal(fake({ audiences: 3, countError: { code: "XX000" } }).client as never, user, NOW)).toBeNull();
  });

  it("a failed read is logged through the app's logger, with the module and the error code only", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await freeBuildRefusal(fake({ subError: { code: "XX000" } }).client as never, user, NOW);
    expect(errors).toHaveBeenCalledOnce();
    const line = String(errors.mock.calls[0]?.[0]);
    expect(line).toContain("billing.free-build");
    expect(line).toContain("XX000");
    expect(line).not.toContain(user.id);
    errors.mockRestore();
  });

  it("enforcement off (local, preview): never capped, nothing read", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "false");
    const f = fake({ audiences: 9 });
    expect(await freeBuildRefusal(f.client as never, user, NOW)).toBeNull();
    expect(f.queried).toEqual([]);
  });
});

describe("payingRow", () => {
  const now = new Date("2026-12-08T12:00:00Z");
  it("a paid tier or a running trial pays; free or no row does not", () => {
    expect(payingRow({ virtuna_tier: "starter" }, now)).toBe(true);
    expect(payingRow({ virtuna_tier: "free", trial_started_at: "2026-12-07T12:00:00Z", trial_ends_at: "2026-12-10T12:00:00Z" }, now)).toBe(true);
    expect(payingRow({ virtuna_tier: "free", trial_started_at: "2026-12-01T12:00:00Z", trial_ends_at: "2026-12-04T12:00:00Z" }, now)).toBe(false);
    expect(payingRow(null, now)).toBe(false);
  });
});

describe("payingNow", () => {
  it("reads the row", async () => {
    expect(await payingNow(fake({ sub: { virtuna_tier: "pro" } }).client as never, "u1")).toBe(true);
    expect(await payingNow(fake({ sub: null }).client as never, "u1")).toBe(false);
  });
  it("a read error counts as paying, so the per-IP bucket stays out of a buyer's way", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await payingNow(fake({ subError: { code: "57014", message: "timeout" } }).client as never, "u1")).toBe(true);
    expect(errors).toHaveBeenCalledOnce();
    expect(String(errors.mock.calls[0]?.[0])).toContain("57014");
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * THE TRIAL WINDOW IS STAMPED ONCE — the day-4 conversion, without waiting for day 4.
 *
 * A $1 trial SKU renews into its plan at the plan's price under the SAME Whop plan id, and
 * Whop re-sends `membership_went_valid` when it does. If that second delivery re-stamped the
 * window, the customer would get a fresh 50-credit trial every billing cycle — and worse, a
 * now-paying Pro would be re-capped at 50 credits instead of their 1,500. The bug pays out in
 * both directions at once.
 *
 * The live check for this needs 2026-07-30 and a real conversion. The branch does not: the
 * only inputs are the existing row and the SKU, so it is verifiable now, which is the point
 * of testing it here instead of waiting.
 *
 * Env is stubbed and the route imported dynamically so the REAL `lib/whop/config` mapping is
 * exercised — the SKU→tier and SKU→is-trial decisions are half of what is under test, and
 * mocking them would leave the mapping unverified.
 */

const TRIAL_SKU = "plan_trial_starter";
const FULL_SKU = "prod_full_starter";
const USER = "cab41c2e-63ae-414e-be94-c1f6074bd676";
const MEMBERSHIP = "mem_o3mXSuod9Gxteg";

/** The `user_subscriptions` row of USER the route finds before it writes. */
let existingRow: Record<string, unknown> | null = null;
/** Other users' `user_subscriptions` rows, each with its own `user_id`. */
let otherRows: Array<Record<string, unknown>> = [];
/** What the route upserted (the last one), and every upsert in order. */
let upserted: Record<string, unknown> | null = null;
let upserts: Array<Record<string, unknown>> = [];
/** Every update the route made: the values, and the `column = value` it was keyed on. */
let updates: Array<{ values: Record<string, unknown>; key: [string, unknown] }> = [];
/** When set, the read by `whop_membership_id` answers this error (supabase-js returns it, never throws). */
let membershipReadError: { message: string } | null = null;
/** When set, the read of a row by `user_id` (the trial guard's) answers this error. */
let userReadError: { message: string } | null = null;

vi.mock("@/lib/whop/webhook-verification", () => ({
  verifyWebhookSignature: () => true,
  describeSignatureFailure: () => ({}),
}));

/** Funnel v3's hook, at its edge: its own writes are tested in lib/funnel-v3; here, only when the webhook calls it. */
const onTrialStarted = vi.fn(async (_db: unknown, _userId: string, _now: Date) => {});
vi.mock("@/lib/funnel-v3/on-trial-started", () => ({
  onTrialStarted: (db: unknown, userId: string, now: Date) => onTrialStarted(db, userId, now),
}));

/** The table the stub reads: USER's row (if any) and everyone else's. */
const rows = () => [...(existingRow ? [{ user_id: USER, ...existingRow }] : []), ...otherRows];

// `user_subscriptions` as a tiny table: a read answers the first row matching every `eq` it was given,
// so the user-id read and the membership read each see what the database would answer.
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: () => {
      const filters: Array<[string, unknown]> = [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          return query;
        },
        limit: () => query,
        maybeSingle: async () =>
          membershipReadError && filters.some(([column]) => column === "whop_membership_id")
            ? { data: null, error: membershipReadError }
            : userReadError && filters.some(([column]) => column === "user_id")
              ? { data: null, error: userReadError }
              : {
                  data: rows().find((row) => filters.every(([column, value]) => row[column] === value)) ?? null,
                  error: null,
                },
        upsert: async (row: Record<string, unknown>) => {
          upserted = row;
          upserts.push(row);
          return { error: null };
        },
        update: (values: Record<string, unknown>) => ({
          eq: async (column: string, value: unknown) => {
            updates.push({ values, key: [column, value] });
            return { error: null };
          },
        }),
      };
      return query;
    },
  }),
}));

function delivery(skuId: string, type: string, metadataUserId: string) {
  return new Request("https://numenmachines.com/api/webhooks/whop", {
    method: "POST",
    body: JSON.stringify({
      // The v2 shape, as actually delivered — the name lives under `type`.
      type,
      data: {
        id: MEMBERSHIP,
        plan: { id: skuId },
        metadata: { supabase_user_id: metadataUserId },
        renewal_period_end: "2026-08-30T10:19:45.367Z",
      },
    }),
  });
}

async function post(skuId: string, type = "membership_went_valid", metadataUserId = USER) {
  const { POST } = await import("@/app/api/webhooks/whop/route");
  return POST(delivery(skuId, type, metadataUserId) as never);
}

beforeEach(() => {
  vi.resetModules();
  existingRow = null;
  otherRows = [];
  upserted = null;
  upserts = [];
  updates = [];
  membershipReadError = null;
  userReadError = null;
  vi.stubEnv("WHOP_WEBHOOK_SECRET", "test-secret");
  vi.stubEnv("WHOP_TRIAL_PLAN_ID_STARTER", TRIAL_SKU);
  vi.stubEnv("WHOP_PRODUCT_ID_STARTER", FULL_SKU);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the $1 trial window is stamped exactly once", () => {
  it("stamps the window on the FIRST grant, 3 days wide", async () => {
    existingRow = null; // never subscribed

    await post(TRIAL_SKU);

    expect(upserted).toMatchObject({
      user_id: USER,
      virtuna_tier: "starter",
      status: "active",
      is_trial: true,
    });
    const started = new Date(upserted!.trial_started_at as string).getTime();
    const ends = new Date(upserted!.trial_ends_at as string).getTime();
    expect((ends - started) / (24 * 60 * 60 * 1000)).toBe(3);
    // History, written at the same moment — this is what denies a second $1 forever.
    expect(upserted!.trial_used_at).toBe(upserted!.trial_started_at);
  });

  /** THE DAY-4 CASE. */
  it("does NOT re-stamp when the trial converts — same membership, same SKU", async () => {
    existingRow = {
      whop_membership_id: MEMBERSHIP,
      trial_started_at: "2026-07-27T10:46:36.395Z",
    };

    await post(TRIAL_SKU);

    // Not "unchanged values" — ABSENT keys. An upsert that names the columns at all would
    // overwrite them, so the assertion has to be about what is written, not what it equals.
    expect(upserted).not.toHaveProperty("trial_started_at");
    expect(upserted).not.toHaveProperty("trial_ends_at");
    expect(upserted).not.toHaveProperty("trial_used_at");
    expect(upserted).not.toHaveProperty("is_trial");

    // The rest of the renewal still lands: they are a paying customer now.
    expect(upserted).toMatchObject({ virtuna_tier: "starter", status: "active" });
  });

  it("clears a lingering window when a FULL-PRICE plan is granted, but keeps the history", async () => {
    existingRow = {
      whop_membership_id: "mem_previous",
      trial_started_at: "2026-06-01T00:00:00.000Z",
    };

    await post(FULL_SKU);

    // A stale window would cap a paying customer at 50 credits instead of their allowance.
    expect(upserted).toMatchObject({
      trial_started_at: null,
      trial_ends_at: null,
      is_trial: false,
      virtuna_tier: "starter",
    });
    // `trial_used_at` is NOT among them: it is history, and clearing it would hand the
    // account a second $1 trial.
    expect(upserted).not.toHaveProperty("trial_used_at");
  });

  it("stamps again for a DIFFERENT membership — the guard is per-membership, not per-account", async () => {
    // Documenting the boundary, not endorsing it: re-buying a trial SKU on a NEW membership
    // does open a new window here. The one-per-account rule is enforced upstream, at
    // /api/whop/checkout, which refuses to sell a second trial at all.
    existingRow = {
      whop_membership_id: "mem_a_different_one",
      trial_started_at: "2026-07-01T00:00:00.000Z",
    };

    await post(TRIAL_SKU);

    expect(upserted).toHaveProperty("trial_started_at");
    expect(upserted!.is_trial).toBe(true);
  });
});

describe("funnel v3 hook", () => {
  beforeEach(() => onTrialStarted.mockClear());

  it("a first trial grant calls onTrialStarted once", async () => {
    existingRow = null;
    await post(TRIAL_SKU);
    expect(onTrialStarted).toHaveBeenCalledTimes(1);
    expect(onTrialStarted.mock.calls[0]![1]).toBe(USER);
    expect(onTrialStarted.mock.calls[0]![2]).toBeInstanceOf(Date);
  });
  it("a renewal of the same membership does not", async () => {
    existingRow = { whop_membership_id: MEMBERSHIP, trial_started_at: "2026-12-01T00:00:00Z" };
    await post(TRIAL_SKU);
    expect(onTrialStarted).not.toHaveBeenCalled();
  });
  it("a full-price grant does not", async () => {
    existingRow = null;
    await post(FULL_SKU);
    expect(onTrialStarted).not.toHaveBeenCalled();
  });
});

/**
 * A FAILED READ OF THE USER'S ROW IS NOT "NO ROW". Read as none, a renewal would look like a new membership: a fresh
 * trial window, a reset cancel flag, the funnel hook again. Whop retries a 500.
 */
describe("the trial guard's read fails", () => {
  it("answers 500, writes nothing, and does not call onTrialStarted", async () => {
    onTrialStarted.mockClear();
    existingRow = { whop_membership_id: MEMBERSHIP, trial_started_at: "2026-12-01T00:00:00Z", cancel_at_period_end: true };
    userReadError = { message: "connection reset" };
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await post(TRIAL_SKU);

    expect(res.status).toBe(500);
    expect(upserts).toEqual([]);
    expect(updates).toEqual([]);
    expect(onTrialStarted).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("connection reset"));
  });
});

/**
 * A NEW MEMBERSHIP STARTS NOT CANCELLED. `cancel_at_period_end` is written true only by GET
 * /api/settings/plan-state (caught up from Whop); a `true` left from an earlier membership would silence the trial
 * reminder of the next one. A renewal of the same membership must leave the column alone: there, a `true` is live.
 */
describe("cancel_at_period_end on a grant", () => {
  it.each([
    ["a first trial", null, TRIAL_SKU],
    ["a trial on a different membership", { whop_membership_id: "mem_previous", cancel_at_period_end: true }, TRIAL_SKU],
    ["a full-price plan on a different membership", { whop_membership_id: "mem_previous", cancel_at_period_end: true }, FULL_SKU],
  ])("%s writes it false", async (_label, row, sku) => {
    existingRow = row;
    await post(sku);
    expect(upserted).toMatchObject({ whop_membership_id: MEMBERSHIP, cancel_at_period_end: false });
  });

  it.each([
    ["a trial renewal", TRIAL_SKU],
    ["a full-price renewal", FULL_SKU],
  ])("%s of the same membership does not touch it", async (_label, sku) => {
    existingRow = { whop_membership_id: MEMBERSHIP, trial_started_at: "2026-12-01T00:00:00Z", cancel_at_period_end: true };
    await post(sku);
    expect(upserted).toMatchObject({ whop_membership_id: MEMBERSHIP, status: "active" });
    expect(upserted).not.toHaveProperty("cancel_at_period_end");
  });
});

/**
 * AFTER A FUNNEL PLAN MOVE. `move_paid_anonymous_plan` gives the anonymous buyer's row (and its membership) to
 * their account, but Whop keeps sending the anonymous id in every later event's metadata: the checkout stamped
 * it there. The row holding the membership decides whose plan an event is about.
 */
describe("events follow the membership's row, not the checkout metadata", () => {
  /** The anonymous visitor who paid: the id Whop's metadata keeps naming. */
  const ANON = "a11a11a1-0000-4000-8000-000000000001";
  /** The signed-in account the plan was moved to. */
  const ACCOUNT = "b22b22b2-0000-4000-8000-000000000002";

  it("a renewal lands on the account's row, and its running trial is not re-opened", async () => {
    otherRows = [
      { user_id: ACCOUNT, whop_membership_id: MEMBERSHIP, trial_started_at: "2026-12-07T10:00:00.000Z" },
    ];

    await post(TRIAL_SKU, "membership_went_valid", ANON);

    expect(upserts).toHaveLength(1); // one row written: the account's; nothing is created for the anonymous id
    expect(upserted).toMatchObject({
      user_id: ACCOUNT,
      whop_membership_id: MEMBERSHIP,
      virtuna_tier: "starter",
      status: "active",
    });
    // The trial guard read the ACCOUNT's row (same membership, already stamped). Reading the anonymous id's
    // (no row) would stamp a fresh trial window on every renewal.
    expect(upserted).not.toHaveProperty("trial_started_at");
    expect(upserted).not.toHaveProperty("trial_used_at");
  });

  it("a cancel or refund ends the account's plan, not a row the anonymous id no longer has", async () => {
    otherRows = [{ user_id: ACCOUNT, whop_membership_id: MEMBERSHIP }];

    await post(TRIAL_SKU, "membership_went_invalid", ANON);

    expect(updates).toEqual([
      {
        values: expect.objectContaining({ virtuna_tier: "free", status: "cancelled" }),
        key: ["user_id", ACCOUNT],
      },
    ]);
  });

  it("with no row holding the membership (the first grant), the metadata user is used as before", async () => {
    otherRows = [{ user_id: ACCOUNT, whop_membership_id: "mem_someone_else" }];

    await post(TRIAL_SKU, "membership_went_valid", ANON);
    expect(upserts).toHaveLength(1);
    expect(upserted).toMatchObject({ user_id: ANON, whop_membership_id: MEMBERSHIP, is_trial: true });

    await post(TRIAL_SKU, "membership_went_invalid", ANON);
    expect(updates).toEqual([
      { values: expect.objectContaining({ virtuna_tier: "free", status: "cancelled" }), key: ["user_id", ANON] },
    ]);
  });

  /**
   * A failed owner lookup must not fall back to the metadata user: after a move that id holds no row, so a cancel
   * would update nothing and a renewal would create a second paid row for the anonymous id. Whop retries a 500.
   */
  it.each([
    ["a renewal", "membership_went_valid"],
    ["a cancel or refund", "membership_went_invalid"],
  ])("%s whose owner lookup fails answers 500 and writes nothing", async (_label, type) => {
    otherRows = [{ user_id: ACCOUNT, whop_membership_id: MEMBERSHIP }];
    membershipReadError = { message: "connection reset" };
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await post(TRIAL_SKU, type, ANON);

    expect(res.status).toBe(500);
    expect(upserts).toEqual([]);
    expect(updates).toEqual([]);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("connection reset"));
  });
});

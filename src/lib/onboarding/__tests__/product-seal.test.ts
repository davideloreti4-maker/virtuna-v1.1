import { describe, expect, it, vi } from "vitest";

import { getCreditQuotaVerdict } from "@/lib/billing/quota";
import { fakeDb } from "@/test/fake-db";

import { isProductSealed, isProductSealedByQuota } from "../product-seal";

const NOW = new Date("2026-12-10T12:00:00Z");
const ANON = { id: "u1", is_anonymous: true };
const sub = (row: Record<string, unknown>) => fakeDb({ user_subscriptions: [{ user_id: "u1", ...row }] });

describe("isProductSealed", () => {
  it("a member is never sealed, and costs no read", async () => {
    const db = fakeDb();
    expect(await isProductSealed(db.client, { id: "u1", is_anonymous: false }, NOW)).toBe(false);
    expect(await isProductSealed(db.client, null, NOW)).toBe(false);
    expect(db.calls).toEqual([]);
  });

  it("an anonymous visitor who bought nothing is sealed", async () => {
    expect(await isProductSealed(fakeDb().client, ANON, NOW)).toBe(true);
    expect(await isProductSealed(sub({ virtuna_tier: "free" }).client, ANON, NOW)).toBe(true);
  });

  it("an anonymous buyer with a running trial or a paid plan is not", async () => {
    const trial = sub({ virtuna_tier: "free", trial_started_at: "2026-12-10T11:00:00Z", trial_ends_at: "2026-12-13T11:00:00Z" });
    expect(await isProductSealed(trial.client, ANON, NOW)).toBe(false);
    expect(await isProductSealed(sub({ virtuna_tier: "starter" }).client, ANON, NOW)).toBe(false);
  });

  it("an ended trial seals again", async () => {
    const ended = sub({ virtuna_tier: "free", trial_started_at: "2026-12-01T11:00:00Z", trial_ends_at: "2026-12-04T11:00:00Z" });
    expect(await isProductSealed(ended.client, ANON, NOW)).toBe(true);
  });

  it("a read that fails, or a client that throws, seals", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await isProductSealed(fakeDb({}, { failOn: { user_subscriptions: { message: "down" } } }).client, ANON, NOW)).toBe(true);
    expect(await isProductSealed({ from: () => { throw new Error("no from"); } } as never, ANON, NOW)).toBe(true);
  });
});

/**
 * POST /api/analyze's wall, off the credit gate's own verdict (one plan read per request). The verdicts are the real
 * `getCreditQuotaVerdict` over a stand-in database, so the claim is about what the gate really answers.
 */
describe("isProductSealedByQuota", () => {
  const credits = { credits_used_since: () => 0 };
  const verdictFor = (user: { id: string; is_anonymous?: boolean }, subs: Record<string, unknown>[], failOn?: object) =>
    getCreditQuotaVerdict(
      fakeDb({ user_subscriptions: subs, reading_events: [] }, { rpc: credits, ...(failOn ? { failOn: failOn as never } : {}) }).client,
      user,
      "score",
      10,
      NOW,
    );

  it("a member is never sealed, whatever the verdict", async () => {
    const member = { id: "u1", is_anonymous: false };
    expect(isProductSealedByQuota(member, await verdictFor(member, []))).toBe(false);
    expect(isProductSealedByQuota(null, { tier: "free", inTrial: false })).toBe(false);
  });

  it("an anonymous visitor who bought nothing is sealed (the gate's demo)", async () => {
    const v = await verdictFor(ANON, []);
    expect(v.isDemo).toBe(true);
    expect(isProductSealedByQuota(ANON, v)).toBe(true);
  });

  it("an anonymous buyer with a running trial, or a paid plan, is not (and the gate does not read them as the demo)", async () => {
    const trial = await verdictFor(ANON, [{ user_id: "u1", virtuna_tier: "free", trial_started_at: "2026-12-10T11:00:00Z", trial_ends_at: "2026-12-13T11:00:00Z" }]);
    expect(trial).toMatchObject({ inTrial: true, isDemo: false, allowed: true });
    expect(isProductSealedByQuota(ANON, trial)).toBe(false);
    const paid = await verdictFor(ANON, [{ user_id: "u1", virtuna_tier: "starter" }]);
    expect(paid.isDemo).toBe(false);
    expect(isProductSealedByQuota(ANON, paid)).toBe(false);
  });

  it("an ended trial seals again", async () => {
    const v = await verdictFor(ANON, [{ user_id: "u1", virtuna_tier: "free", trial_started_at: "2026-12-01T11:00:00Z", trial_ends_at: "2026-12-04T11:00:00Z" }]);
    expect(isProductSealedByQuota(ANON, v)).toBe(true);
  });

  it("the gate's failed plan read answers free and no trial, so the wall stays shut (fails closed)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const v = await verdictFor(ANON, [{ user_id: "u1", virtuna_tier: "starter" }], { user_subscriptions: { message: "down" } });
    expect(v).toMatchObject({ tier: "free", inTrial: false, allowed: false });
    expect(isProductSealedByQuota(ANON, v)).toBe(true);
  });
});

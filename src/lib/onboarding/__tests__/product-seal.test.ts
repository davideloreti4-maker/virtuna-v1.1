import { describe, expect, it, vi } from "vitest";

import { fakeDb } from "@/test/fake-db";

import { isProductSealed } from "../product-seal";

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

import { describe, expect, it } from "vitest";

import { fakeDb } from "@/test/fake-db";

import { confirmPendingFor } from "../confirm-pending";

const NOW = new Date("2026-12-10T12:00:00Z");
const ANON = { id: "u1", is_anonymous: true };

describe("confirmPendingFor (Settings' line)", () => {
  it("an anonymous buyer with a lead email", async () => {
    const db = fakeDb({ funnel_leads: [{ user_id: "u1", email: "buyer@example.com", paid_at: "2026-12-10T11:00:00Z" }] });
    expect(await confirmPendingFor(db.client, ANON, NOW)).toEqual({ email: "buyer@example.com" });
  });
  it("nothing for a member, a lead without an email, or an anonymous visitor who did not pay", async () => {
    expect(await confirmPendingFor(fakeDb({ funnel_leads: [{ user_id: "u1", email: "a@b.co", paid_at: "x" }] }).client, { id: "u1", is_anonymous: false }, NOW)).toBeNull();
    expect(await confirmPendingFor(fakeDb({ funnel_leads: [{ user_id: "u1", email: null, paid_at: "x" }] }).client, ANON, NOW)).toBeNull();
    expect(await confirmPendingFor(fakeDb({ funnel_leads: [{ user_id: "u1", email: "a@b.co", paid_at: null }] }).client, ANON, NOW)).toBeNull();
  });
});

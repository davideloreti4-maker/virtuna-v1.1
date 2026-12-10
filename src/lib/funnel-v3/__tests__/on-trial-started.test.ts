import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { onTrialStarted } from "../on-trial-started";

type Call = { table: string; op: string; values?: unknown; filters: Array<[string, string, unknown]> };

/** Supabase at its edge: the lead `maybeSingle()` answers, and what an awaited update answers (`writeError`). */
function stub(lead: Record<string, unknown> | null, writeError: { message: string } | null = null) {
  const calls: Call[] = [];
  const client = {
    from: (table: string) => {
      const call: Call = { table, op: "", filters: [] };
      calls.push(call);
      const q = {
        select: () => ((call.op = "select"), q),
        update: (values: unknown) => ((call.op = "update"), (call.values = values), q),
        insert: async (values: unknown) => ((call.op = "insert"), (call.values = values), { error: null }),
        eq: (c: string, v: unknown) => (call.filters.push(["eq", c, v]), q),
        is: (c: string, v: unknown) => (call.filters.push(["is", c, v]), q),
        maybeSingle: async () => ({ data: lead, error: null }),
        then: (ok: (v: { error: { message: string } | null }) => unknown) => ok({ error: writeError }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

const NOW = new Date("2026-12-10T12:00:00Z");
const LEAD = { user_id: "u1", email: "a@b.co", funnel_session_id: "s1", goal: "grow", platform: "tiktok", no_account: false };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("onTrialStarted", () => {
  it("stamps paid_at, writes whop_email, records trial_started", async () => {
    const { client, calls } = stub({ user_id: "u1", email: "a@b.co", funnel_session_id: "s1", goal: "grow", platform: "tiktok", no_account: false });
    await onTrialStarted(client, "u1", NOW);
    expect(calls.find((c) => c.table === "funnel_leads" && c.op === "update")).toMatchObject({ values: { paid_at: NOW.toISOString(), updated_at: NOW.toISOString() } });
    expect(calls.find((c) => c.table === "user_subscriptions")).toMatchObject({ op: "update", values: { whop_email: "a@b.co" }, filters: [["eq", "user_id", "u1"], ["is", "whop_email", null]] });
    expect(calls.find((c) => c.table === "funnel_events")).toMatchObject({ op: "insert", values: { event: "trial_started", session_id: "s1", user_id: "u1" } });
  });
  it("does nothing without a lead (a buyer from the old paths)", async () => {
    const { client, calls } = stub(null);
    await onTrialStarted(client, "u1", NOW);
    expect(calls.map((c) => c.table)).toEqual(["funnel_leads"]);
  });
  it("never throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { from: () => { throw new Error("down"); } } as unknown as SupabaseClient;
    await expect(onTrialStarted(broken, "u1", NOW)).resolves.toBeUndefined();
  });

  it("stamps paid_at only on a lead not yet paid (a later grant keeps the first time)", async () => {
    const { client, calls } = stub(LEAD);
    await onTrialStarted(client, "u1", NOW);
    expect(calls.find((c) => c.table === "funnel_leads" && c.op === "update")?.filters).toEqual([
      ["eq", "user_id", "u1"],
      ["is", "paid_at", null],
    ]);
  });
  it("leaves whop_email alone when the lead has no email", async () => {
    const { client, calls } = stub({ ...LEAD, email: null });
    await onTrialStarted(client, "u1", NOW);
    expect(calls.map((c) => c.table)).toEqual(["funnel_leads", "funnel_leads", "funnel_events"]);
  });
  it("logs a write the database refused, and still records the event", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { client, calls } = stub(LEAD, { message: "permission denied" });
    await onTrialStarted(client, "u1", NOW);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("paid_at"), "permission denied");
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("whop_email"), "permission denied");
    expect(calls.find((c) => c.table === "funnel_events")).toMatchObject({ op: "insert", values: { event: "trial_started" } });
  });
});

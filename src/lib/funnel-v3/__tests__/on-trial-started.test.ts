import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { onTrialStarted } from "../on-trial-started";

type Call = { table: string; op: string; values?: unknown; options?: unknown; filters: Array<[string, string, unknown]> };

/** Supabase at its edge: the lead's and the profile's `maybeSingle()` answers, and what an awaited update or upsert
 *  answers (`writeError`). `profile` is the buyer's `creator_profiles` row (none by default: never onboarded). */
function stub(lead: Record<string, unknown> | null, writeError: { message: string } | null = null, profile: Record<string, unknown> | null = null) {
  const calls: Call[] = [];
  const client = {
    from: (table: string) => {
      const call: Call = { table, op: "", filters: [] };
      calls.push(call);
      const q = {
        select: () => ((call.op = "select"), q),
        update: (values: unknown) => ((call.op = "update"), (call.values = values), q),
        upsert: async (values: unknown, options: unknown) => ((call.op = "upsert"), (call.values = values), (call.options = options), { error: writeError }),
        insert: async (values: unknown) => ((call.op = "insert"), (call.values = values), { error: null }),
        eq: (c: string, v: unknown) => (call.filters.push(["eq", c, v]), q),
        is: (c: string, v: unknown) => (call.filters.push(["is", c, v]), q),
        maybeSingle: async () => ({ data: table === "creator_profiles" ? profile : lead, error: null }),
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
    expect(calls.map((c) => c.table)).toEqual(["funnel_leads", "funnel_leads", "creator_profiles", "creator_profiles", "funnel_events"]);
  });
  // Final review: the middleware sends a signed-in user without `onboarding_completed_at` from /home to /start, and
  // /start sends a paying one to /home. A v3 buyer is stamped when the trial starts, so Home is where they land.
  it("stamps the buyer's onboarding when it is not stamped yet", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const { client, calls } = stub(LEAD);
    await onTrialStarted(client, "u1", NOW);
    vi.useRealTimers();
    const profile = calls.filter((c) => c.table === "creator_profiles");
    expect(profile).toEqual([
      { table: "creator_profiles", op: "select", filters: [["eq", "user_id", "u1"]] },
      {
        table: "creator_profiles",
        op: "upsert",
        values: { user_id: "u1", onboarding_step: "completed", onboarding_completed_at: NOW.toISOString() },
        options: { onConflict: "user_id" },
        filters: [],
      },
    ]);
    // Independent of the other steps: the event is still recorded.
    expect(calls.find((c) => c.table === "funnel_events")).toMatchObject({ op: "insert", values: { event: "trial_started" } });
  });
  it("a buyer already onboarded keeps the first stamp", async () => {
    const { client, calls } = stub(LEAD, null, { onboarding_completed_at: "2026-11-01T00:00:00Z" });
    await onTrialStarted(client, "u1", NOW);
    expect(calls.filter((c) => c.table === "creator_profiles").map((c) => c.op)).toEqual(["select"]);
  });
  it("no lead (an old path's buyer): no onboarding stamp either", async () => {
    const { client, calls } = stub(null);
    await onTrialStarted(client, "u1", NOW);
    expect(calls.some((c) => c.table === "creator_profiles")).toBe(false);
  });
  it("a refused stamp is logged and the event is still recorded", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { client, calls } = stub(LEAD, { message: "permission denied" });
    await onTrialStarted(client, "u1", NOW);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("onboarding stamp failed"), "permission denied");
    expect(calls.find((c) => c.table === "funnel_events")).toMatchObject({ op: "insert", values: { event: "trial_started" } });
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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { LiveMembership } from "@/lib/whop/membership";

const sendMail = vi.fn();
vi.mock("@/lib/email/send", () => ({ sendMail: (m: unknown) => sendMail(m), mailConfigured: () => process.env.RESEND_API_KEY === "re_test" }));
// Whop is a network edge: only the request is stubbed; membershipRenews (what counts as cancelled) stays real.
const fetchWhopMembership = vi.fn<(id: string, fetchImpl?: typeof fetch) => Promise<LiveMembership | null>>();
vi.mock("@/lib/whop/membership", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/whop/membership")>()),
  fetchWhopMembership: (id: string, fetchImpl?: typeof fetch) => fetchWhopMembership(id, fetchImpl),
}));

import { trialReminderJob } from "../trial-reminder";

const NOW = new Date("2026-12-10T12:00:00Z");
const U = "00000000-0000-4000-8000-000000000001";
const TRIALING: LiveMembership = { status: "trialing", cancelAtPeriodEnd: false, renewsAt: "2026-12-11T09:00:00.000Z" };
type Sub = { data: Record<string, unknown> | null; error: { message: string } | null };
function db(rows: Array<Record<string, unknown>>, sub: Sub = { data: { whop_membership_id: "mem_1" }, error: null }) {
  const rpc = vi.fn(async () => ({ data: rows, error: null }));
  const unstamps: unknown[] = [];
  const reads: string[] = [];
  const client = {
    rpc,
    from: (table: string) => {
      const q = {
        select: (cols: string) => (reads.push(`${table}.${cols}`), q),
        update: (v: unknown) => (unstamps.push(v), q),
        eq: () => q,
        maybeSingle: async () => sub,
        then: (ok: (v: { error: null }) => unknown) => ok({ error: null }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
  return { client, rpc, unstamps, reads };
}
const DUE = { user_id: U, trial_ends_at: "2026-12-11T09:00:00Z", virtuna_tier: "starter", email: "a@b.co" };

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_test");
  sendMail.mockReset();
  fetchWhopMembership.mockReset();
  fetchWhopMembership.mockResolvedValue(TRIALING);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("trialReminderJob", () => {
  it("one reminder the day before, with the date, the plan and Settings", async () => {
    const { client, rpc, reads } = db([{ user_id: U, trial_ends_at: "2026-12-11T09:00:00Z", virtuna_tier: "starter", email: "a@b.co" }]);
    sendMail.mockResolvedValue({ sent: true, id: "1" });
    expect(await trialReminderJob.run(client, NOW)).toBe(1);
    expect(rpc).toHaveBeenCalledWith("claim_trial_reminders", { p_now: NOW.toISOString(), p_limit: 50 });
    expect(reads).toEqual(["user_subscriptions.whop_membership_id"]);
    expect(fetchWhopMembership).toHaveBeenCalledWith("mem_1", expect.any(Function));
    const mail = sendMail.mock.calls[0]![0];
    expect(mail).toMatchObject({ to: "a@b.co", tag: "trial_reminder", subject: "Your trial ends tomorrow", key: `trial_reminder/${U}/2026-12-11T09:00:00Z` });
    expect(mail.text).toContain("Dec 11: Creator, $49/mo, only if you keep it.");
    expect(mail.text).toContain("/settings?tab=billing");
    expect(mail.unsubscribeHref).toBeUndefined();
  });
  it.each([
    ["2026-12-11T02:00:00Z", "Dec 10"],
    ["2026-12-11T09:00:00Z", "Dec 11"],
  ])("the date is the US Pacific one, never later than the charge in the US: %s reads %s", async (trialEndsAt, date) => {
    const { client } = db([{ ...DUE, trial_ends_at: trialEndsAt }]);
    sendMail.mockResolvedValue({ sent: true, id: "1" });
    await trialReminderJob.run(client, NOW);
    expect(sendMail.mock.calls[0]![0].text).toContain(`${date}: Creator, $49/mo, only if you keep it.`);
  });
  it("no address: skipped and un-stamped", async () => {
    const { client, unstamps } = db([{ user_id: U, trial_ends_at: "2026-12-11T09:00:00Z", virtuna_tier: "starter", email: null }]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await trialReminderJob.run(client, NOW)).toBe(0);
    expect(sendMail).not.toHaveBeenCalled();
    expect(unstamps).toEqual([{ trial_reminder_sent_at: null }]);
  });
  it("a failed send un-stamps", async () => {
    const { client, unstamps } = db([{ user_id: U, trial_ends_at: "2026-12-11T09:00:00Z", virtuna_tier: "pro", email: "a@b.co" }]);
    sendMail.mockResolvedValue({ sent: false, reason: "error" });
    expect(await trialReminderJob.run(client, NOW)).toBe(0);
    expect(unstamps).toEqual([{ trial_reminder_sent_at: null }]);
  });
  it("no mail key: nothing claimed", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const { client, rpc } = db([]);
    expect(await trialReminderJob.run(client, NOW)).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  describe("Whop's live word on the membership (the row's cancel flag is only caught up in Settings)", () => {
    it.each([
      ["ended at Whop", { status: "canceled", cancelAtPeriodEnd: false, renewsAt: null }],
      ["set to cancel at the period's end", { status: "trialing", cancelAtPeriodEnd: true, renewsAt: "2026-12-11T09:00:00.000Z" }],
    ])("%s: not sent, and the row stays stamped so no later run retries it", async (_, membership) => {
      fetchWhopMembership.mockResolvedValue(membership);
      vi.spyOn(console, "info").mockImplementation(() => {});
      const { client, unstamps } = db([DUE]);
      expect(await trialReminderJob.run(client, NOW)).toBe(0);
      expect(sendMail).not.toHaveBeenCalled();
      expect(unstamps).toEqual([]);
    });
    it("Whop unreachable: sent anyway, and only the error's message is logged", async () => {
      fetchWhopMembership.mockRejectedValue(new Error("Whop API returned 503"));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      sendMail.mockResolvedValue({ sent: true, id: "1" });
      const { client, unstamps } = db([DUE]);
      expect(await trialReminderJob.run(client, NOW)).toBe(1);
      expect(sendMail).toHaveBeenCalledTimes(1);
      expect(unstamps).toEqual([]);
      const logged = warn.mock.calls.flat();
      expect(logged).toContain("Whop API returned 503");
      expect(logged.every((a) => typeof a === "string")).toBe(true);
    });
    it("Whop has no such membership (null): sent anyway", async () => {
      fetchWhopMembership.mockResolvedValue(null);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      sendMail.mockResolvedValue({ sent: true, id: "1" });
      const { client } = db([DUE]);
      expect(await trialReminderJob.run(client, NOW)).toBe(1);
      expect(sendMail).toHaveBeenCalledTimes(1);
    });
    it("no membership id on the row: sent without asking Whop", async () => {
      sendMail.mockResolvedValue({ sent: true, id: "1" });
      const { client } = db([DUE], { data: { whop_membership_id: null }, error: null });
      expect(await trialReminderJob.run(client, NOW)).toBe(1);
      expect(fetchWhopMembership).not.toHaveBeenCalled();
    });
    it("the membership read fails: sent anyway, the error logged", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      sendMail.mockResolvedValue({ sent: true, id: "1" });
      const { client } = db([DUE], { data: null, error: { message: "connection reset" } });
      expect(await trialReminderJob.run(client, NOW)).toBe(1);
      expect(fetchWhopMembership).not.toHaveBeenCalled();
      expect(warn.mock.calls.flat()).toContain("connection reset");
    });
    it("no address: Whop is not asked", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const { client } = db([{ ...DUE, email: null }]);
      await trialReminderJob.run(client, NOW);
      expect(fetchWhopMembership).not.toHaveBeenCalled();
    });
  });
});

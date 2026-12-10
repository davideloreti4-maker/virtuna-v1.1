/**
 * onTrialStarted, part 2: the webhook queues the buyer's build and asks the runner for it (spec part 2, "Queued by
 * the webhook when the trial starts for a user with a funnel_leads row"). Real: onTrialStarted, the queue. Stood in
 * for: the database (fakeDb) and the runner's address (fetch).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

import { onTrialStarted } from "../on-trial-started";

const NOW = new Date("2026-12-10T12:00:00Z");
const U = "00000000-0000-4000-8000-0000000000b1";
const fetchMock = vi.fn(async () => new Response(null, { status: 202 }));
const lead = (over: Row = {}): Row => ({ user_id: U, goal: "grow", platform: "tiktok", handle: "sierra", no_account: false, email: "a@b.co", funnel_session_id: null, paid_at: null, build_id: null, ...over });

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("onTrialStarted queues the build", () => {
  it("a lead with an account: one queued build, the lead pointing at it, the runner asked", async () => {
    const db = fakeDb({ funnel_leads: [lead()], user_subscriptions: [{ user_id: U, whop_email: null }] });
    await onTrialStarted(db.client, U, NOW);
    const builds = db.rows("audience_builds");
    expect(builds).toHaveLength(1);
    expect(builds[0]).toMatchObject({ user_id: U, kind: "account", handle: "sierra", status: "queued" });
    expect(db.rows("funnel_leads")[0]!.build_id).toBe(builds[0]!.id);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("https://attilalabs.com/api/builds/run", expect.objectContaining({ body: JSON.stringify({ buildId: builds[0]!.id }) })));
  });

  it("a lead without an account: nothing queued (Home asks for the niche)", async () => {
    const db = fakeDb({ funnel_leads: [lead({ no_account: true, handle: null })], user_subscriptions: [{ user_id: U, whop_email: null }] });
    await onTrialStarted(db.client, U, NOW);
    expect(db.rows("audience_builds")).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a queue failure never fails the grant (part 1's stamps stand)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = fakeDb({ funnel_leads: [lead()], user_subscriptions: [{ user_id: U, whop_email: null }] }, { failOn: { audience_builds: { message: "down" } } });
    await expect(onTrialStarted(db.client, U, NOW)).resolves.toBeUndefined();
    expect(db.rows("funnel_leads")[0]!.paid_at).toBe(NOW.toISOString());
    // The queue's own try catches it (not the grant's outer one), and says so.
    expect(error).toHaveBeenCalledWith("[funnel-v3] build not queued on the grant", expect.any(Error));
    expect(error).not.toHaveBeenCalledWith("[funnel-v3] onTrialStarted failed", expect.anything());
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

import { applyFirstRunAction, FIRST_RUN_BUILD_CAP, parseFirstRunAction } from "../first-run-actions";

const NOW = new Date("2026-12-10T12:00:00Z");
const U = "00000000-0000-4000-8000-0000000000b1";
const ACTIVE = new Set(["queued", "running"]);
const oneActive = (row: Row, rows: Row[]) => ACTIVE.has(String(row.status)) && rows.some((r) => r.user_id === row.user_id && ACTIVE.has(String(r.status)));
const lead = (over: Row = {}): Row => ({ user_id: U, goal: "sell", platform: null, handle: null, no_account: true, email: "a@b.co", paid_at: "2026-12-10T11:00:00Z", build_id: null, first_test_started_at: null, first_result_id: null, first_result_seen_at: null, ...over });

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 202 })));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("parseFirstRunAction", () => {
  it("reads each action and refuses anything else", () => {
    expect(parseFirstRunAction({ action: "test_started" })).toEqual({ action: "test_started" });
    expect(parseFirstRunAction({ action: "test_done", resultId: "Xk3_9aBcD0eF" })).toEqual({ action: "test_done", resultId: "Xk3_9aBcD0eF" });
    expect(parseFirstRunAction({ action: "test_done" })).toBeNull();
    expect(parseFirstRunAction({ action: "test_done", resultId: "" })).toBeNull();
    expect(parseFirstRunAction({ action: "test_done", resultId: 7 })).toBeNull();
    expect(parseFirstRunAction({ action: "test_done", resultId: "x".repeat(101) })).toBeNull();
    expect(parseFirstRunAction({ action: "niche", description: "  busy   parents who meal-prep " })).toEqual({ action: "niche", description: "busy parents who meal-prep" });
    expect(parseFirstRunAction({ action: "niche", description: "x" })).toBeNull();
    expect(parseFirstRunAction({ action: "niche", description: "x".repeat(61) })).toBeNull();
    expect(parseFirstRunAction({ action: "account", platform: "tiktok", handle: "@Sierra" })).toEqual({ action: "account", platform: "tiktok", handle: "sierra" });
    expect(parseFirstRunAction({ action: "account", platform: "tiktok", handle: "https://www.instagram.com/sierra.ig/" })).toEqual({ action: "account", platform: "instagram", handle: "sierra.ig" });
    expect(parseFirstRunAction({ action: "drop_table" })).toBeNull();
    expect(parseFirstRunAction(null)).toBeNull();
  });
});

describe("applyFirstRunAction", () => {
  it("test_started stamps the start; test_failed clears it; result_seen stamps once", async () => {
    const db = fakeDb({ funnel_leads: [lead()] });
    expect(await applyFirstRunAction(db.client, U, { action: "test_started" }, NOW)).toEqual({ status: 204 });
    expect(db.rows("funnel_leads")[0]!.first_test_started_at).toBe(NOW.toISOString());
    await applyFirstRunAction(db.client, U, { action: "test_failed" }, NOW);
    expect(db.rows("funnel_leads")[0]!.first_test_started_at).toBeNull();
    await applyFirstRunAction(db.client, U, { action: "result_seen" }, NOW);
    await applyFirstRunAction(db.client, U, { action: "result_seen" }, new Date("2026-12-11T00:00:00Z"));
    expect(db.rows("funnel_leads")[0]!.first_result_seen_at).toBe(NOW.toISOString());
  });

  describe("test_done: the first Test named by its result's id", () => {
    const STARTED = "2026-12-10T11:58:00.000Z";
    const run = (id: string, over: Row = {}): Row => ({ id, user_id: U, mode: "score", created_at: "2026-12-10T11:59:00Z", ...over });

    it("stamps the user's own Test run once the Test has started", async () => {
      const db = fakeDb({ funnel_leads: [lead({ first_test_started_at: STARTED })], analysis_results: [run("r1")] });
      expect(await applyFirstRunAction(db.client, U, { action: "test_done", resultId: "r1" }, NOW)).toEqual({ status: 204 });
      expect(db.rows("funnel_leads")[0]).toMatchObject({ first_result_id: "r1", first_test_started_at: STARTED });
    });

    it("another user's run, a remix run or an unknown id is refused, and nothing is written", async () => {
      const db = fakeDb({
        funnel_leads: [lead({ first_test_started_at: STARTED })],
        analysis_results: [run("theirs", { user_id: "00000000-0000-4000-8000-0000000000c2" }), run("remix", { mode: "remix" })],
      });
      for (const resultId of ["theirs", "remix", "nope"])
        expect(await applyFirstRunAction(db.client, U, { action: "test_done", resultId }, NOW), resultId).toEqual({ status: 404, error: "unknown_result" });
      expect(db.rows("funnel_leads")[0]!.first_result_id).toBeNull();
      expect(db.calls.filter((c) => c.table === "funnel_leads" && c.op !== "select")).toEqual([]);
    });

    it("the first wins: a second test_done does not replace it", async () => {
      const db = fakeDb({ funnel_leads: [lead({ first_test_started_at: STARTED })], analysis_results: [run("r1"), run("r2")] });
      await applyFirstRunAction(db.client, U, { action: "test_done", resultId: "r1" }, NOW);
      expect(await applyFirstRunAction(db.client, U, { action: "test_done", resultId: "r2" }, NOW)).toEqual({ status: 204 });
      expect(db.rows("funnel_leads")[0]!.first_result_id).toBe("r1");
    });

    it("before a start: refused, nothing written", async () => {
      const db = fakeDb({ funnel_leads: [lead()], analysis_results: [run("r1")] });
      expect(await applyFirstRunAction(db.client, U, { action: "test_done", resultId: "r1" }, NOW)).toEqual({ status: 409, error: "not_started" });
      expect(db.rows("funnel_leads")[0]!.first_result_id).toBeNull();
    });

    it("once the result is in, test_failed and test_started keep it (and its start)", async () => {
      const db = fakeDb({ funnel_leads: [lead({ first_test_started_at: STARTED, first_result_id: "r1" })] });
      expect(await applyFirstRunAction(db.client, U, { action: "test_failed" }, NOW)).toEqual({ status: 204 });
      expect(await applyFirstRunAction(db.client, U, { action: "test_started" }, NOW)).toEqual({ status: 204 });
      expect(db.rows("funnel_leads")[0]).toMatchObject({ first_result_id: "r1", first_test_started_at: STARTED });
    });
  });

  it("niche: a described build with the lead's goal", async () => {
    const db = fakeDb({ funnel_leads: [lead()] }, { uniques: { audience_builds: oneActive } });
    const r = await applyFirstRunAction(db.client, U, { action: "niche", description: "busy parents who meal-prep" }, NOW);
    expect(r.status).toBe(202);
    expect(db.rows("audience_builds")[0]).toMatchObject({ kind: "described", description: "busy parents who meal-prep", goal: "sell", status: "queued" });
    expect(db.rows("funnel_leads")[0]).toMatchObject({ build_id: r.buildId, no_account: true });
  });

  it("account: the lead takes the @ and an account build is queued", async () => {
    const db = fakeDb({ funnel_leads: [lead()] }, { uniques: { audience_builds: oneActive } });
    await applyFirstRunAction(db.client, U, { action: "account", platform: "instagram", handle: "sierra.ig" }, NOW);
    expect(db.rows("funnel_leads")[0]).toMatchObject({ no_account: false, platform: "instagram", handle: "sierra.ig" });
    expect(db.rows("audience_builds")[0]).toMatchObject({ kind: "account", platform: "instagram", handle: "sierra.ig" });
  });

  it("retry: only a failed build, with its own inputs", async () => {
    const failed: Row = { id: "b1", user_id: U, kind: "account", platform: "tiktok", handle: "sierra", description: null, goal: "grow", status: "failed" };
    const db = fakeDb({ funnel_leads: [lead({ build_id: "b1", no_account: false })], audience_builds: [failed] }, { uniques: { audience_builds: oneActive } });
    expect((await applyFirstRunAction(db.client, U, { action: "retry" }, NOW)).status).toBe(202);
    expect(db.rows("audience_builds")[1]).toMatchObject({ kind: "account", handle: "sierra", status: "queued" });
    const thin = fakeDb({ funnel_leads: [lead({ build_id: "b1" })], audience_builds: [{ ...failed, status: "thin" }] });
    expect(await applyFirstRunAction(thin.client, U, { action: "retry" }, NOW)).toEqual({ status: 409, error: "nothing_to_retry" });
  });

  it("refuses a build before payment, past the cap, or without a lead", async () => {
    expect(await applyFirstRunAction(fakeDb({ funnel_leads: [lead({ paid_at: null })] }).client, U, { action: "niche", description: "busy parents" }, NOW)).toEqual({ status: 409, error: "no_plan" });
    const many = Array.from({ length: FIRST_RUN_BUILD_CAP }, (_, i) => ({ id: `b${i}`, user_id: U, status: "thin" }));
    expect(await applyFirstRunAction(fakeDb({ funnel_leads: [lead()], audience_builds: many }).client, U, { action: "niche", description: "busy parents" }, NOW)).toEqual({ status: 429, error: "too_many_builds" });
    expect(await applyFirstRunAction(fakeDb().client, U, { action: "test_started" }, NOW)).toEqual({ status: 404, error: "no_lead" });
  });
});

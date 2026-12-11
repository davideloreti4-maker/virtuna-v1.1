/**
 * GET /api/funnel/first-run's read model (spec part 2). Real: readFirstRun, the queue, getLatestPost, the result
 * page's own headline and sentence on a RECORDED run (src/lib/result/__tests__/fixtures/opening.json). Stood in for:
 * the database (fakeDb) and the runner's address (fetch).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { audienceOf } from "@/lib/result/curve";
import { headlineOf } from "@/lib/result/headline";
import opening from "@/lib/result/__tests__/fixtures/opening.json";
import type { ResultRow } from "@/lib/result/types";
import { verdictOf } from "@/lib/result/verdict";
import { fakeDb, type Row } from "@/test/fake-db";

import { readFirstRun } from "../first-run-read";

const NOW = new Date("2026-12-10T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const U = "00000000-0000-4000-8000-0000000000b1";
const ANON = { id: U, is_anonymous: true, email: null, new_email: null };
const TRIAL: Row = { user_id: U, virtuna_tier: "free", trial_started_at: ago(30), trial_ends_at: new Date(NOW.getTime() + 2 * 86_400_000).toISOString() };
const ACTIVE = new Set(["queued", "running"]);
const oneActive = (row: Row, rows: Row[]) => ACTIVE.has(String(row.status)) && rows.some((r) => r.user_id === row.user_id && ACTIVE.has(String(r.status)));
const lead = (over: Row = {}): Row => ({
  user_id: U, goal: "grow", platform: "tiktok", handle: "sierra", no_account: false, email: "buyer@example.com", funnel_session_id: null,
  paid_at: ago(5), created_at: ago(20), build_id: null, first_test_started_at: null, first_result_id: null, first_result_seen_at: null,
  ready_mail_at: null, last_seen_at: null, ...over,
});
const build = (over: Row = {}): Row => ({
  id: "b1", user_id: U, kind: "account", platform: "tiktok", handle: "sierra", description: null, goal: "grow", status: "running",
  step: 1, videos_read: 4, avatar_url: "https://cdn.example/s.jpg", display_name: "Sierra Lane", latest_cover_url: "https://cdn.example/c0.jpg",
  audience_id: null, error: null, attempts: 1, ...over,
});
const ACCOUNT: Row = { id: "acct-1", user_id: U, platform: "tiktok", handle: "sierra", last_synced_at: ago(2), created_at: ago(3) };
const POST: Row = { id: "p1", account_id: "acct-1", user_id: U, platform: "tiktok", handle: "sierra", post_id: "7391234567890123456", posted_at: new Date(NOW.getTime() - 86_400_000).toISOString(), is_pinned: false, views: 604, cover_url: "https://proj.supabase.co/storage/v1/object/public/covers/c.jpg" };

const fetchMock = vi.fn(async () => new Response(null, { status: 202 }));
beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("readFirstRun", () => {
  it("no lead: no first run, no confirm line, nothing written", async () => {
    const db = fakeDb();
    expect(await readFirstRun(db.client, ANON, NOW)).toEqual({ userId: U, firstRun: null, confirm: null });
    expect(db.calls.filter((c) => c.op !== "select")).toEqual([]);
  });

  it("a lead that has not paid: nothing, unless this browser just came back from paying", async () => {
    const db = fakeDb({ funnel_leads: [lead({ paid_at: null })] });
    expect((await readFirstRun(db.client, ANON, NOW)).firstRun).toBeNull();
    const back = await readFirstRun(db.client, ANON, NOW, { paidReturn: true });
    expect(back.firstRun).toMatchObject({ plan: false, build: null, test: { status: "waiting" } });
    expect(db.rows("audience_builds")).toHaveLength(0);
  });

  it("an old lead that comes back from paying before the webhook: the first run starts, the 3 days not yet begun", async () => {
    const db = fakeDb({ funnel_leads: [lead({ paid_at: null, created_at: new Date(NOW.getTime() - 5 * 86_400_000).toISOString() })] });
    expect((await readFirstRun(db.client, ANON, NOW, { paidReturn: true })).firstRun).toMatchObject({ plan: false, build: null });
  });

  it("every read of a lead stamps last_seen_at: not paid, and over, too", async () => {
    const unpaid = fakeDb({ funnel_leads: [lead({ paid_at: null })] });
    await readFirstRun(unpaid.client, ANON, NOW);
    expect(unpaid.rows("funnel_leads")[0]!.last_seen_at).toBe(NOW.toISOString());
    const over = fakeDb({ funnel_leads: [lead({ first_result_seen_at: ago(1) })], user_subscriptions: [TRIAL] });
    await readFirstRun(over.client, ANON, NOW);
    expect(over.rows("funnel_leads")[0]!.last_seen_at).toBe(NOW.toISOString());
  });

  it("the latest post is the build's platform's: a done Instagram build reads the Instagram account", async () => {
    const IG_ACCOUNT: Row = { ...ACCOUNT, id: "acct-ig", platform: "instagram", handle: "sierra.ig" };
    const IG_POST: Row = { ...POST, id: "p2", account_id: "acct-ig", platform: "instagram", handle: "sierra.ig", post_id: "Dgh9RgKBJN2", views: 1200, cover_url: "https://cdn.example/ig.jpg" };
    const db = fakeDb({
      funnel_leads: [lead({ build_id: "b1", platform: "tiktok" })], user_subscriptions: [TRIAL],
      audience_builds: [build({ status: "done", step: 3, audience_id: "aud-1", platform: "instagram", handle: "sierra.ig" })],
      connected_accounts: [ACCOUNT, IG_ACCOUNT], account_posts: [POST, IG_POST],
    });
    expect((await readFirstRun(db.client, ANON, NOW)).firstRun?.build?.coverUrl).toBe("https://cdn.example/ig.jpg");
  });

  it("paid, an account, no build yet: the read queues it and asks the runner", async () => {
    const db = fakeDb({ funnel_leads: [lead()], user_subscriptions: [TRIAL] }, { uniques: { audience_builds: oneActive } });
    const r = await readFirstRun(db.client, ANON, NOW);
    expect(r.firstRun?.build).toMatchObject({ status: "queued", kind: "account", handle: "sierra" });
    expect(db.rows("funnel_leads")[0]!.build_id).toBe(r.firstRun?.build?.id);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });

  it("a running build: its counts and face; the read stamps last_seen_at", async () => {
    const db = fakeDb({ funnel_leads: [lead({ build_id: "b1" })], user_subscriptions: [TRIAL], audience_builds: [build()] });
    const r = await readFirstRun(db.client, ANON, NOW);
    expect(r.firstRun).toMatchObject({
      plan: true, goal: "grow", noAccount: false,
      build: { id: "b1", status: "running", step: 1, videosRead: 4, avatarUrl: "https://cdn.example/s.jpg", displayName: "Sierra Lane", coverUrl: "https://cdn.example/c0.jpg", retrying: false },
      test: { status: "waiting" },
      email: { address: "buyer@example.com", confirmed: false, pending: false },
    });
    expect(db.rows("funnel_leads")[0]!.last_seen_at).toBe(NOW.toISOString());
  });

  it("a build re-queued after our failure says it is retrying", async () => {
    const db = fakeDb({ funnel_leads: [lead({ build_id: "b1" })], user_subscriptions: [TRIAL], audience_builds: [build({ status: "queued", error: "ours" })] });
    expect((await readFirstRun(db.client, ANON, NOW)).firstRun?.build?.retrying).toBe(true);
  });

  it("done, no Test yet: ready, with the latest post's cover", async () => {
    const db = fakeDb({
      funnel_leads: [lead({ build_id: "b1" })], user_subscriptions: [TRIAL],
      audience_builds: [build({ status: "done", step: 3, audience_id: "aud-1" })], connected_accounts: [ACCOUNT], account_posts: [POST],
    });
    const r = await readFirstRun(db.client, ANON, NOW);
    expect(r.firstRun?.test.status).toBe("ready");
    expect(r.firstRun?.build).toMatchObject({ status: "done", audienceId: "aud-1", coverUrl: POST.cover_url });
  });

  /** A done build, the Test in the state the lead says, and these runs in `analysis_results`. */
  const doneWith = (over: Row, runs: Row[]) =>
    fakeDb({
      funnel_leads: [lead({ build_id: "b1", ...over })], user_subscriptions: [TRIAL],
      audience_builds: [build({ status: "done", step: 3, audience_id: "aud-1" })], connected_accounts: [ACCOUNT], account_posts: [POST],
      analysis_results: runs,
    });
  const written = (id: string, over: Row = {}): Row => ({
    id, user_id: U, mode: "score", created_at: ago(1), overall_score: 61, engine_version: "3.29.0",
    heatmap: (opening as unknown as ResultRow).heatmap, input_mode: "video_url", ...over,
  });

  it("started and no result named yet: running, whatever else was run since; failed 10 minutes on", async () => {
    // The field's held Test and the card's held upload land before the first Test's own row: neither is it.
    const held = [written("held-field", { input_mode: "video_upload" }), written("held-upload", { input_mode: "video_upload", created_at: ago(1.5) })];
    const running = await readFirstRun(doneWith({ first_test_started_at: ago(2) }, held).client, ANON, NOW);
    expect(running.firstRun?.test).toEqual({ status: "running", subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null });
    expect((await readFirstRun(doneWith({ first_test_started_at: ago(11) }, held).client, ANON, NOW)).firstRun?.test.status).toBe("failed");
  });

  it("done: the named result, with the result page's sentence and number and It got from the latest post", async () => {
    const audience = audienceOf(opening as unknown as ResultRow)!;
    // An upload run before it and one after it: the read takes the named one, never the nearest in time.
    const db = doneWith({ first_test_started_at: ago(2), first_result_id: "r1" }, [
      written("before", { input_mode: "video_upload", created_at: ago(1.9), heatmap: null }),
      written("r1", { created_at: ago(0.5) }),
      written("after", { input_mode: "video_upload", created_at: ago(0.2), heatmap: null }),
    ]);
    const r = await readFirstRun(db.client, ANON, NOW);
    expect(r.firstRun?.test).toEqual({
      status: "done", subject: "latest", resultId: "r1",
      headline: verdictOf(audience).sentence, completion: headlineOf(audience).value,
      views: 604, postedAt: new Date(String(POST.posted_at)).toISOString(),
    });
    expect(db.calls.filter((c) => c.op !== "select").map((c) => c.values)).toEqual([{ last_seen_at: NOW.toISOString() }]);
  });

  it("done long after the start: the named result stays done (the give-up clock is only for no result)", async () => {
    const db = doneWith({ first_test_started_at: ago(60), first_result_id: "r1" }, [written("r1")]);
    expect((await readFirstRun(db.client, ANON, NOW)).firstRun?.test).toMatchObject({ status: "done", resultId: "r1" });
  });

  it("an uploaded first video has no It got", async () => {
    const db = doneWith({ first_test_started_at: ago(2), first_result_id: "r2" }, [written("r2", { input_mode: "video_upload" })]);
    expect((await readFirstRun(db.client, ANON, NOW)).firstRun?.test).toMatchObject({ status: "done", subject: "upload", views: null, postedAt: null });
  });

  it("a named result the read cannot find as the user's own: done, with nothing of another user's", async () => {
    const db = doneWith({ first_test_started_at: ago(2), first_result_id: "theirs" }, [written("theirs", { user_id: "someone-else" })]);
    expect((await readFirstRun(db.client, ANON, NOW)).firstRun?.test).toEqual({
      status: "done", subject: null, resultId: "theirs", headline: null, completion: null, views: null, postedAt: null,
    });
  });

  it("over once the result was opened: the confirm line for an unconfirmed email, none once confirmed", async () => {
    const seen = lead({ build_id: "b1", first_result_seen_at: ago(1) });
    const db = fakeDb({ funnel_leads: [seen], user_subscriptions: [TRIAL] });
    expect(await readFirstRun(db.client, ANON, NOW)).toEqual({ userId: U, firstRun: null, confirm: { email: "buyer@example.com" } });
    const member = { id: U, is_anonymous: false, email: "buyer@example.com", email_confirmed_at: ago(1) };
    expect((await readFirstRun(db.client, member, NOW)).confirm).toBeNull();
  });

  it("over 3 days after paying", async () => {
    const db = fakeDb({ funnel_leads: [lead({ paid_at: new Date(NOW.getTime() - 3.5 * 86_400_000).toISOString() })], user_subscriptions: [TRIAL] });
    expect((await readFirstRun(db.client, ANON, NOW)).firstRun).toBeNull();
  });

  it("no account: nothing is queued until the niche", async () => {
    const db = fakeDb({ funnel_leads: [lead({ no_account: true, handle: null, platform: null })], user_subscriptions: [TRIAL] });
    const r = await readFirstRun(db.client, ANON, NOW);
    expect(r.firstRun).toMatchObject({ noAccount: true, build: null, plan: true });
    expect(db.rows("audience_builds")).toHaveLength(0);
  });

  it("a read that fails throws (the route answers 503, never a confident 'nothing')", async () => {
    const db = fakeDb({ funnel_leads: [lead()] }, { failOn: { user_subscriptions: { message: "down" } } });
    await expect(readFirstRun(db.client, ANON, NOW)).rejects.toThrow(/down/);
  });
});

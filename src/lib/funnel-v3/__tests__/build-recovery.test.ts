/**
 * The cron's build recovery (spec part 2, "Recovered by part 1's 15-minute cron"). Real: the job, the kick. Stood in
 * for: the database (fakeDb; `recover_stale_audience_builds` as the migration's UPDATE, proven on the real schema by
 * supabase/checks/20261210_funnel_v3_builds_check.sql) and the runner's address (fetch).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

import { buildRecoveryJob } from "../build-recovery";

const NOW = new Date("2026-12-10T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const b = (id: string, over: Row): Row => ({ id, user_id: `u-${id}`, kind: "account", platform: "tiktok", handle: "sierra", goal: "grow", attempts: 1, error: null, ...over });

/** The migration's recover function, row by row: one that saved its audience is done, others queued or failed. */
const recover = (args: Row, tables: Map<string, Row[]>) =>
  (tables.get("audience_builds") ?? [])
    .filter((r) => r.status === "running" && Date.parse(String(r.heartbeat_at)) < Date.parse(String(args.p_stale_before)))
    .map((r) => {
      const at = NOW.toISOString();
      if (r.audience_id != null) {
        Object.assign(r, { status: "done", step: 3, error: null, heartbeat_at: at, finished_at: at });
      } else {
        const again = Number(r.attempts) < 2;
        Object.assign(r, { status: again ? "queued" : "failed", error: "stalled", heartbeat_at: at, finished_at: again ? null : at });
      }
      return { ...r };
    });

const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(null, { status: 202 }));
beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset(); // calls cleared, the 202 implementation back (a test may hold its fetches)
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const kicked = () => fetchMock.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)).buildId);

describe("buildRecoveryJob", () => {
  it("re-queues and restarts a build silent for 6 minutes with an attempt left; fails one without", async () => {
    const db = fakeDb(
      { audience_builds: [b("stalled-1", { status: "running", heartbeat_at: ago(7), attempts: 1 }), b("stalled-2", { status: "running", heartbeat_at: ago(7), attempts: 2 }), b("alive", { status: "running", heartbeat_at: ago(1) })] },
      { rpc: { recover_stale_audience_builds: recover } },
    );
    await buildRecoveryJob.run(db.client, NOW);
    const rows = Object.fromEntries(db.rows("audience_builds").map((r) => [r.id, r]));
    expect(rows["stalled-1"]).toMatchObject({ status: "queued", error: "stalled" });
    expect(rows["stalled-2"]).toMatchObject({ status: "failed", error: "stalled" });
    expect(rows.alive).toMatchObject({ status: "running" });
    expect(kicked()).toEqual(["stalled-1"]);
    expect(db.rows("funnel_events")).toEqual([expect.objectContaining({ user_id: "u-stalled-2", payload: expect.objectContaining({ step: "build_failed", reason: "stalled" }) })]);
  });

  it("a build that stalled after saving its audience is done: build_ready, not build_failed, the audience new chats use, no kick", async () => {
    const db = fakeDb(
      {
        audience_builds: [b("saved", { status: "running", heartbeat_at: ago(7), attempts: 1, step: 2, audience_id: "aud-1" })],
        funnel_leads: [{ user_id: "u-saved", funnel_session_id: "sess-2" }],
      },
      { rpc: { recover_stale_audience_builds: recover } },
    );
    // Neither a start nor a failure (the count is kicks the runner took + builds this run failed).
    expect(await buildRecoveryJob.run(db.client, NOW)).toBe(0);
    expect(db.rows("audience_builds")[0]).toMatchObject({ status: "done", step: 3, error: null, attempts: 1, finished_at: NOW.toISOString() });
    expect(kicked()).toEqual([]);
    expect(db.rows("funnel_events")).toEqual([
      expect.objectContaining({ user_id: "u-saved", session_id: "sess-2", payload: { kind: "account", recovered: true, step: "build_ready", flow: "v3" } }),
    ]);
    expect(db.rows("user_settings")).toEqual([expect.objectContaining({ user_id: "u-saved", last_audience_id: "aud-1" })]);
  });

  it("a done build's last-audience write that fails is logged; its build_ready is still recorded", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = fakeDb(
      { audience_builds: [b("saved", { status: "running", heartbeat_at: ago(7), attempts: 1, audience_id: "aud-1" })] },
      { rpc: { recover_stale_audience_builds: recover }, failOn: { user_settings: { message: "permission denied" } } },
    );
    expect(await buildRecoveryJob.run(db.client, NOW)).toBe(0);
    expect(db.rows("funnel_events")).toEqual([expect.objectContaining({ payload: expect.objectContaining({ step: "build_ready" }) })]);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/last audience not set.*permission denied/));
    warn.mockRestore();
  });

  it("starts a queued build nobody started for 2 minutes; leaves a fresh one to its own kick", async () => {
    const db = fakeDb(
      { audience_builds: [b("old", { status: "queued", heartbeat_at: ago(3), attempts: 0 }), b("fresh", { status: "queued", heartbeat_at: ago(1), attempts: 0 })] },
      { rpc: { recover_stale_audience_builds: recover } },
    );
    expect(await buildRecoveryJob.run(db.client, NOW)).toBe(1);
    expect(kicked()).toEqual(["old"]);
  });

  it("a failed build's step joins the buyer's funnel session", async () => {
    const db = fakeDb(
      { audience_builds: [b("dead", { status: "running", heartbeat_at: ago(10), attempts: 2 })], funnel_leads: [{ user_id: "u-dead", funnel_session_id: "sess-1" }] },
      { rpc: { recover_stale_audience_builds: recover } },
    );
    expect(await buildRecoveryJob.run(db.client, NOW)).toBe(1);
    expect(kicked()).toEqual([]);
    expect(db.rows("funnel_events")).toEqual([expect.objectContaining({ session_id: "sess-1", payload: expect.objectContaining({ step: "build_failed", kind: "account", flow: "v3" }) })]);
  });

  it("a kick the runner did not take is not counted; the build stays queued for the next run", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 409 }));
    const db = fakeDb({ audience_builds: [b("old", { status: "queued", heartbeat_at: ago(5), attempts: 0 })] }, { rpc: { recover_stale_audience_builds: recover } });
    expect(await buildRecoveryJob.run(db.client, NOW)).toBe(0);
    expect(kicked()).toEqual(["old"]);
    expect(db.rows("audience_builds")[0]).toMatchObject({ status: "queued" });
  });

  it("starts at most 10 a run, the longest-waiting first", async () => {
    const waiting = Array.from({ length: 12 }, (_, i) => b(`q${i}`, { status: "queued", heartbeat_at: ago(3 + i), attempts: 0 }));
    const db = fakeDb({ audience_builds: waiting }, { rpc: { recover_stale_audience_builds: recover } });
    expect(await buildRecoveryJob.run(db.client, NOW)).toBe(10);
    expect(kicked()).toEqual(["q11", "q10", "q9", "q8", "q7", "q6", "q5", "q4", "q3", "q2"]);
  });

  it("the kicks are in flight together: one slow runner does not hold the rest (the cron has 60 s)", async () => {
    const held: Array<(r: Response) => void> = [];
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => held.push(resolve)));
    const db = fakeDb(
      { audience_builds: [b("stalled", { status: "running", heartbeat_at: ago(7), attempts: 1 }), b("q1", { status: "queued", heartbeat_at: ago(4), attempts: 0 }), b("q2", { status: "queued", heartbeat_at: ago(3), attempts: 0 })] },
      { rpc: { recover_stale_audience_builds: recover } },
    );
    const run = buildRecoveryJob.run(db.client, NOW);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3), { timeout: 500 });
    expect(kicked()).toEqual(["stalled", "q1", "q2"]); // re-queued first, then the longest-waiting
    held[0]!(new Response(null, { status: 202 }));
    held[1]!(new Response(null, { status: 503 }));
    held[2]!(new Response(null, { status: 202 }));
    expect(await run).toBe(2);
  });

  it("a failing recover throws, so the cron route reports the job failed", async () => {
    const db = fakeDb({}, { rpc: { recover_stale_audience_builds: () => { throw new Error("permission denied"); } } });
    await expect(buildRecoveryJob.run(db.client, NOW)).rejects.toThrow(/recover_stale_audience_builds: permission denied/);
    expect(kicked()).toEqual([]);
  });

  it("asks the function with the 6-minute line", async () => {
    const asked: Row[] = [];
    const db = fakeDb({}, { rpc: { recover_stale_audience_builds: (args) => (asked.push(args), []) } });
    await buildRecoveryJob.run(db.client, NOW);
    expect(asked).toEqual([{ p_stale_before: ago(6) }]);
  });
});

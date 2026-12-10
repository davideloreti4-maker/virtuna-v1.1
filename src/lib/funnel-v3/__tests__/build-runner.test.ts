/**
 * The build runner (spec part 2, "Run by POST /api/builds/run"). Real: the runner, runCalibration and every
 * repository, the progress writer, the events. Stood in for: the database (fakeDb; `claim_audience_build` as the
 * migration's one UPDATE … WHERE status = 'queued', which Postgres runs atomically: here a synchronous check-and-set),
 * the scrape + model (`calibrateFromScrape`), pillar clustering (a model call), Resend.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type FakeDb, type Row } from "@/test/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, picks: [] as Row[] }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => h.db.client }));
vi.mock("@/lib/audience/calibration", () => ({ calibrateFromScrape: vi.fn() }));
vi.mock("@/lib/content-pillars/cluster", () => ({ clusterPillarsForAccount: vi.fn(async () => ({ status: "clustered" })) }));
vi.mock("@/lib/email/send", () => ({ mailConfigured: () => true, sendMail: async () => ({ sent: true, id: "m" }) }));

import { calibrateFromScrape } from "@/lib/audience/calibration";

import { calibrationRequestOf, HEARTBEAT_MS, runQueuedBuild } from "../build-runner";
import type { AudienceBuildRow } from "../builds";

const calibrate = calibrateFromScrape as unknown as ReturnType<typeof vi.fn>;
const BUYER = "00000000-0000-4000-8000-0000000000b1";
const ID = "00000000-0000-4000-8000-0000000000c1";
const NO_SESSION = { getUser: async () => { throw new Error("no session on the service client"); } };

const build = (over: Row = {}): Row => ({
  id: ID, user_id: BUYER, kind: "account", platform: "tiktok", handle: "sierra", description: null, goal: "grow",
  status: "queued", step: 0, videos_read: 0, avatar_url: null, display_name: null, latest_cover_url: null,
  audience_id: null, error: null, attempts: 0, heartbeat_at: "2026-12-10T11:59:00Z", started_at: null, finished_at: null,
  created_at: "2026-12-10T11:59:00Z", ...over,
});

function db(seedBuild: Row = build()) {
  h.picks = [];
  h.db = fakeDb(
    {
      audience_builds: [seedBuild],
      funnel_leads: [{ user_id: BUYER, email: "a@b.co", handle: "sierra", funnel_session_id: "11111111-1111-4111-8111-111111111111", build_id: ID }],
      // A uuid: the audience schema refuses any other `source_account_id`.
      connected_accounts: [{ id: "00000000-0000-4000-8000-0000000000a1", user_id: BUYER, platform: "tiktok", handle: "sierra", display_name: "Sierra", is_primary: true }],
    },
    {
      auth: NO_SESSION,
      rpc: {
        claim_audience_build: (args, tables) => {
          const row = (tables.get("audience_builds") ?? []).find((r) => r.id === args.p_id && r.status === "queued");
          if (!row) return [];
          Object.assign(row, { status: "running", attempts: Number(row.attempts) + 1, started_at: "2026-12-10T12:00:00Z", heartbeat_at: "2026-12-10T12:00:00Z" });
          return [{ ...row }];
        },
        pick_ready_mails: (args) => (h.picks.push(args), []),
      },
    },
  );
  return h.db;
}

const bundle = {
  profile: { handle: "sierra", displayName: "Sierra Lane", bio: "", avatarUrl: "", verified: false, followerCount: 1, followingCount: 1, heartCount: 1, videoCount: 3 },
  videos: [0, 1].map((i) => ({
    platformVideoId: `73910000000000000${i}`, videoUrl: `https://www.tiktok.com/@sierra/video/73910000000000000${i}`, caption: "c",
    views: 604, likes: 1, comments: 1, shares: 1, saves: 1, hashtags: [], durationSeconds: 20, postedAt: new Date("2026-12-08T10:00:00Z"),
  })),
  subCoverage: "2/2",
};

function succeeds(during?: () => void) {
  calibrate.mockImplementation(async (_input, hooks) => {
    hooks.onStage("scraping");
    hooks.onEvidence({
      handle: "sierra", displayName: "Sierra Lane", avatarUrl: "https://cdn.example/s.jpg", followerCount: 1, heartCount: 1, videoCount: 3,
      videos: Array.from({ length: 12 }, (_, i) => ({ coverUrl: `https://cdn.example/c${i}.jpg`, views: 1 })),
    });
    hooks.onBundle(bundle);
    hooks.onStage("watching");
    hooks.onStage("synthesizing");
    during?.();
    return { audience: { name: "@sierra", type: "personal", platform: "tiktok", mode: "socials" }, reveal: { profile: bundle.profile, posts: [] } };
  });
}

const steps = () => h.db.rows("funnel_events").map((e) => (e.payload as { step: string }).step);

/** Every line the code under test logs; a test names the ones it expects, and afterEach fails on any other. */
const said: string[] = [];
let allowed: RegExp[] = [];
const expectLogged = (...lines: RegExp[]) => {
  allowed = lines;
  for (const line of lines) expect(said.some((s) => line.test(s)), `logged ${line}`).toBe(true);
};

beforeEach(() => {
  vi.clearAllMocks();
  said.length = 0;
  allowed = [];
  for (const level of ["log", "info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void said.push(args.map(String).join(" ")));
  }
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  expect(said.filter((s) => !allowed.some((line) => line.test(s)))).toEqual([]);
});

describe("calibrationRequestOf", () => {
  it("an own account: personal, its platform, the goal, never the niche fallback", () => {
    expect(calibrationRequestOf(build({ goal: "sell" }) as unknown as AudienceBuildRow)).toEqual({
      handle: "sierra", type: "personal", platform: "tiktok", goalIntent: "sell", name: "@sierra", nicheFallback: false,
    });
  });
  it("a niche: the described path", () => {
    expect(calibrationRequestOf(build({ kind: "described", platform: "custom", handle: null, description: "busy parents who meal-prep" }) as unknown as AudienceBuildRow)).toEqual({
      description: "busy parents who meal-prep", type: "target", platform: "custom", goalIntent: "grow", name: "busy parents who meal-prep",
    });
  });
});

describe("runQueuedBuild", () => {
  it("two callers at once: one runs the build, the other takes nothing", async () => {
    db();
    succeeds();
    const results = await Promise.all([runQueuedBuild(h.db.client, ID), runQueuedBuild(h.db.client, ID)]);
    expect(results.sort()).toEqual(["done", "not_claimed"]);
    expect(calibrate).toHaveBeenCalledTimes(1);
  });

  it("done: the row carries the progress and the audience; the audience is the buyer's and the one new chats use", async () => {
    db();
    succeeds();
    expect(await runQueuedBuild(h.db.client, ID)).toBe("done");
    const row = h.db.rows("audience_builds")[0]!;
    const audience = h.db.rows("audiences")[0]!;
    expect(audience.user_id).toBe(BUYER);
    expect(row).toMatchObject({
      status: "done", step: 3, videos_read: 12, avatar_url: "https://cdn.example/s.jpg", display_name: "Sierra Lane",
      latest_cover_url: "https://cdn.example/c0.jpg", audience_id: audience.id, attempts: 1, error: null,
    });
    expect(row.finished_at).toBeTruthy();
    expect(h.db.rows("user_settings")).toEqual([expect.objectContaining({ user_id: BUYER, last_audience_id: audience.id })]);
    expect(steps()).toEqual(["build_started", "build_ready"]);
    expect(h.picks).toEqual([expect.objectContaining({ p_user: BUYER })]);
  });

  it("a thin or unreadable account: thin, build_failed, no mail", async () => {
    db();
    calibrate.mockResolvedValue({ fallback: "general", reason: "thin" });
    expect(await runQueuedBuild(h.db.client, ID)).toBe("thin");
    expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "thin", error: "unreadable" });
    expect(steps()).toEqual(["build_started", "build_failed"]);
    expect(h.picks).toEqual([]);
  });

  it("our failure: queued again once (the cron starts it), then failed", async () => {
    db();
    calibrate.mockResolvedValue({ error: "scrape_failed", message: "Apify run failed" });
    expect(await runQueuedBuild(h.db.client, ID)).toBe("queued");
    expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "queued", attempts: 1, error: "ours", finished_at: null });
    expect(await runQueuedBuild(h.db.client, ID)).toBe("failed");
    expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "failed", attempts: 2, error: "ours" });
    expect(steps()).toEqual(["build_started", "build_failed"]);
    expectLogged(/calibration returned scrape_failed/);
  });

  it("a build the cron took back while it ran is left as the cron left it", async () => {
    db();
    succeeds(() => {
      h.db.rows("audience_builds")[0]!.status = "failed";
    });
    expect(await runQueuedBuild(h.db.client, ID)).toBe("superseded");
    expect(h.db.rows("audience_builds")[0]!.status).toBe("failed");
    expect(steps()).toEqual(["build_started"]);
    expectLogged(/build settled elsewhere/);
  });

  it("taken back and started again while it ran: the old run writes nothing on the new run's row", async () => {
    db();
    // The cron re-queued it (stalled) and a second call claimed it: running again, on attempt 2, its own progress.
    succeeds(() => Object.assign(h.db.rows("audience_builds")[0]!, { status: "running", attempts: 2, step: 0, videos_read: 0, avatar_url: null }));
    expect(await runQueuedBuild(h.db.client, ID)).toBe("superseded");
    expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "running", attempts: 2, step: 0, videos_read: 0, avatar_url: null, audience_id: null });
    expect(h.db.rows("user_settings")).toEqual([]);
    expect(steps()).toEqual(["build_started"]);
    expectLogged(/build settled elsewhere/);
  });

  it("a second attempt that ends done clears the first one's error and records no second start", async () => {
    db(build({ attempts: 1, error: "ours" }));
    succeeds();
    expect(await runQueuedBuild(h.db.client, ID)).toBe("done");
    expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "done", attempts: 2, error: null });
    expect(steps()).toEqual(["build_ready"]);
  });

  it("an error the run says not to retry fails at once, with an attempt left", async () => {
    db();
    calibrate.mockResolvedValue({ error: "platform_unsupported", message: "no" });
    expect(await runQueuedBuild(h.db.client, ID)).toBe("failed");
    expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "failed", attempts: 1, error: "ours" });
    expect(h.db.rows("audience_builds")[0]!.finished_at).toBeTruthy();
    expect(steps()).toEqual(["build_started", "build_failed"]);
  });

  it("a described build counts its steps on the described plan", async () => {
    db(build({ kind: "described", platform: "custom", handle: null, description: "busy parents who meal-prep" }));
    calibrate.mockImplementation(async (_input, hooks) => {
      hooks.onStage("scraping");
      hooks.onStage("watching");
      return { error: "scrape_failed", message: "Apify run failed" };
    });
    expect(await runQueuedBuild(h.db.client, ID)).toBe("queued");
    // The niche search is done (step 1): with the account's plan its stage name is unknown and the ring stays dark.
    expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "queued", step: 1 });
    expectLogged(/calibration returned scrape_failed/);
  });

  describe("while it runs (fake clock)", () => {
    const heartbeats = () =>
      h.db.calls.filter((c) => c.table === "audience_builds" && c.op === "update" && Object.keys(c.values as Row).join() === "heartbeat_at");
    const progressWrites = () =>
      h.db.calls.filter((c) => c.table === "audience_builds" && c.op === "update" && "videos_read" in (c.values as Row));

    /** A run that does its first burst, then waits for the test to `release()` it. */
    function heldRun(during?: () => void) {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      calibrate.mockImplementation(async (_input, hooks) => {
        hooks.onStage("scraping");
        hooks.onEvidence({ handle: "sierra", displayName: "Sierra Lane", avatarUrl: "https://cdn.example/s.jpg", followerCount: 1, heartCount: 1, videoCount: 3, videos: [] });
        hooks.onStage("watching");
        await gate;
        during?.();
        return { fallback: "general", reason: "thin" };
      });
      return () => release();
    }

    beforeEach(() => {
      vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z") });
    });

    it("a heartbeat every 30 s while the run works, none after it ends", async () => {
      db();
      const release = heldRun();
      const run = runQueuedBuild(h.db.client, ID);
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 2);
      expect(heartbeats()).toHaveLength(2);
      expect(h.db.rows("audience_builds")[0]!.heartbeat_at).toBe("2026-12-10T12:01:00.000Z");
      release();
      expect(await run).toBe("thin");
      const after = heartbeats().length;
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 3);
      expect(heartbeats()).toHaveLength(after);
    });

    it("a burst of events is one progress write, the next a second later", async () => {
      db();
      const release = heldRun();
      const run = runQueuedBuild(h.db.client, ID);
      await vi.advanceTimersByTimeAsync(0);
      expect(progressWrites()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(999);
      expect(progressWrites()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(progressWrites()).toHaveLength(2);
      expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "running", step: 1, avatar_url: "https://cdn.example/s.jpg" });
      release();
      expect(await run).toBe("thin");
    });

    it("a heartbeat never lands on a row the cron took back", async () => {
      db();
      const release = heldRun();
      const run = runQueuedBuild(h.db.client, ID);
      await vi.advanceTimersByTimeAsync(1000);
      Object.assign(h.db.rows("audience_builds")[0]!, { status: "queued", error: "stalled", heartbeat_at: "2026-12-10T12:00:01.000Z" });
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
      expect(heartbeats()).toHaveLength(1);
      expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "queued", error: "stalled", heartbeat_at: "2026-12-10T12:00:01.000Z" });
      release();
      expect(await run).toBe("superseded");
      expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "queued", error: "stalled", heartbeat_at: "2026-12-10T12:00:01.000Z" });
      expectLogged(/build settled elsewhere/);
    });
  });
});

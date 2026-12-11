/**
 * runCalibration with the SERVICE client (spec 2026-12-10 part 2, "The pipeline moves out of the route"): every row a
 * build writes lands on the buyer named by the caller, never on a session's user and never on another user, and the
 * events are the ones the calibrate route streams. Real: runCalibration and every repository it calls. Stood in for:
 * the database (`fakeDb`, with no session: `auth.getUser` throws), the scrape + model call (`calibrateFromScrape`,
 * Apify and the LLM), and pillar clustering (a model call).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type FakeDb, type Row } from "@/test/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => h.db.client }));
vi.mock("@/lib/audience/calibration", () => ({ calibrateFromScrape: vi.fn() }));
vi.mock("@/lib/content-pillars/cluster", () => ({ clusterPillarsForAccount: vi.fn(async () => ({ status: "clustered" })) }));

import { calibrateFromScrape } from "@/lib/audience/calibration";
import { clusterPillarsForAccount } from "@/lib/content-pillars/cluster";

import { runCalibration, type CalibrationEvent } from "../run-calibration";

const calibrate = calibrateFromScrape as unknown as ReturnType<typeof vi.fn>;
const BUYER = "00000000-0000-4000-8000-0000000000b1";
const OTHER = "00000000-0000-4000-8000-0000000000c1";
const NO_SESSION = { getUser: async () => { throw new Error("the service client has no session"); } };
/** A uuid: the audience schema refuses any other `source_account_id`. */
const ACCOUNT_ID = "00000000-0000-4000-8000-0000000000a1";
const ACCOUNT: Row = { id: ACCOUNT_ID, user_id: BUYER, platform: "tiktok", handle: "sierra", display_name: "Sierra", is_primary: true };
const REQUEST = { handle: "sierra", type: "personal" as const, platform: "tiktok" as const, goalIntent: "grow" as const, name: "@sierra", nicheFallback: false };

const bundle = {
  profile: { handle: "sierra", displayName: "Sierra Lane", bio: "", avatarUrl: "", verified: false, followerCount: 1200, followingCount: 10, heartCount: 5000, videoCount: 40 },
  videos: [0, 1, 2].map((i) => ({
    platformVideoId: `739100000000000000${i}`,
    videoUrl: `https://www.tiktok.com/@sierra/video/739100000000000000${i}`,
    caption: `meal prep ${i}`,
    views: 604 + i,
    likes: 10,
    comments: 1,
    shares: 1,
    saves: 1,
    hashtags: ["mealprep"],
    durationSeconds: 20,
    postedAt: new Date(`2026-12-0${i + 1}T10:00:00Z`),
  })),
  subCoverage: "3/3",
};
const EVIDENCE = {
  handle: "sierra", displayName: "Sierra Lane", avatarUrl: "https://cdn.example/s.jpg", followerCount: 1200, heartCount: 5000,
  videoCount: 40, videos: [{ coverUrl: "https://cdn.example/c0.jpg", views: 604 }],
};

function succeeds() {
  calibrate.mockImplementation(async (_input, hooks) => {
    hooks.onStage("scraping");
    hooks.onEvidence(EVIDENCE);
    hooks.onBundle(bundle);
    hooks.onStage("watching");
    hooks.onStage("synthesizing");
    return {
      audience: { name: "@sierra", type: "personal", platform: "tiktok", mode: "socials", signature: { audience: { interest_tags: ["meal prep"] } } },
      reveal: { profile: bundle.profile, posts: [] },
    };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.db = fakeDb({ connected_accounts: [ACCOUNT] }, { auth: NO_SESSION });
});

describe("runCalibration with the service client", () => {
  it("writes the audience, the posts and the snapshot on the buyer it was given", async () => {
    succeeds();
    const outcome = await runCalibration(h.db.client, BUYER, REQUEST, () => {});
    expect(outcome.kind).toBe("done");
    const audiences = h.db.rows("audiences");
    expect(audiences).toHaveLength(1);
    expect(audiences[0]).toMatchObject({ user_id: BUYER, source_account_id: ACCOUNT_ID });
    expect(h.db.rows("account_posts").map((r) => r.user_id)).toEqual([BUYER, BUYER, BUYER]);
    expect(h.db.rows("account_snapshots").map((r) => r.user_id)).toEqual([BUYER]);
    expect(outcome.kind === "done" && outcome.audience.id).toBe(audiences[0]!.id);
  });

  it("never picks up another user's audience as the canonical one, whatever it points at", async () => {
    succeeds();
    h.db = fakeDb(
      {
        connected_accounts: [ACCOUNT],
        audiences: [{ id: "aud-other", user_id: OTHER, name: "@sierra", type: "personal", platform: "tiktok", mode: "socials", is_general: false, is_preset: false, source_account_id: ACCOUNT_ID }],
      },
      { auth: NO_SESSION },
    );
    const outcome = await runCalibration(h.db.client, BUYER, REQUEST, () => {});
    expect(outcome.kind).toBe("done");
    const rows = h.db.rows("audiences");
    expect(rows.find((r) => r.id === "aud-other")).toMatchObject({ user_id: OTHER, name: "@sierra" });
    expect(rows.filter((r) => r.user_id === BUYER)).toHaveLength(1);
  });

  it("emits the route's events in the route's order", async () => {
    succeeds();
    const events: CalibrationEvent[] = [];
    await runCalibration(h.db.client, BUYER, REQUEST, (e) => events.push(e));
    expect(events.map((e) => (e.event === "stage" ? `stage:${e.data.name}:${e.data.status}` : e.event))).toEqual([
      "status",
      "stage:Reading your followers:active",
      "evidence",
      "status",
      "stage:Reading your followers:done",
      "stage:Watching your videos:active",
      "status",
      "stage:Watching your videos:done",
      "stage:Building your audience profile:active",
      "stage:Building your audience profile:done",
      "done",
    ]);
  });

  it("a thin own account with nicheFallback false is an unreadable error, and nothing is written", async () => {
    calibrate.mockResolvedValue({ fallback: "general", reason: "thin" });
    const events: CalibrationEvent[] = [];
    const outcome = await runCalibration(h.db.client, BUYER, REQUEST, (e) => events.push(e));
    expect(outcome).toEqual({ kind: "error", retry: true, unreadable: true });
    expect(events.at(-1)).toEqual({
      event: "error",
      data: { message: "We couldn't read enough from @sierra to build an audience from it.", retry: true, unreadable: true },
    });
    expect(h.db.rows("audiences")).toHaveLength(0);
  });

  it("a thin read with the niche fallback allowed is a fallback (thin)", async () => {
    calibrate.mockResolvedValue({ fallback: "general", reason: "thin" });
    const outcome = await runCalibration(h.db.client, BUYER, { ...REQUEST, nicheFallback: undefined }, () => {});
    expect(outcome).toEqual({ kind: "thin" });
  });

  it("a scrape failure on our side is a retryable error that does not blame the handle", async () => {
    calibrate.mockResolvedValue({ error: "scrape_failed", message: "Apify run timed out" });
    const events: CalibrationEvent[] = [];
    const outcome = await runCalibration(h.db.client, BUYER, REQUEST, (e) => events.push(e));
    expect(outcome).toEqual({ kind: "error", retry: true, unreadable: false });
    expect(events.at(-1)?.event).toBe("error");
  });
});

/**
 * The event sink is the caller's (an SSE frame, the build row's progress write); a sink that fails never decides
 * the build's outcome. A success reported as an error would send a runner round a second paid scrape.
 */
describe("runCalibration with an event sink that fails", () => {
  const throws = () => {
    throw new Error("sink down");
  };

  it("a sink that throws on every call: the build is still done, and every row is written", async () => {
    succeeds();
    const outcome = await runCalibration(h.db.client, BUYER, REQUEST, throws);
    expect(outcome.kind).toBe("done");
    expect(h.db.rows("audiences").map((r) => r.user_id)).toEqual([BUYER]);
    expect(h.db.rows("account_posts")).toHaveLength(3);
    // The work after `done` ran too.
    expect(h.db.rows("account_snapshots").map((r) => r.user_id)).toEqual([BUYER]);
    expect(clusterPillarsForAccount).toHaveBeenCalledWith(h.db.client, BUYER, ACCOUNT_ID);
  });

  it("a sink that throws only on `done`: done, not an error, and the work after `done` still runs", async () => {
    succeeds();
    const events: string[] = [];
    const outcome = await runCalibration(h.db.client, BUYER, REQUEST, (e) => {
      events.push(e.event);
      if (e.event === "done") throw new Error("sink down");
    });
    expect(outcome.kind).toBe("done");
    expect(events.at(-1)).toBe("done");
    expect(events).not.toContain("error");
    expect(h.db.rows("account_snapshots")).toHaveLength(1);
    expect(clusterPillarsForAccount).toHaveBeenCalledTimes(1);
  });

  it("a failure path with a throwing sink still resolves to its outcome", async () => {
    calibrate.mockResolvedValue({ fallback: "general", reason: "thin" });
    await expect(runCalibration(h.db.client, BUYER, REQUEST, throws)).resolves.toEqual({
      kind: "error",
      retry: true,
      unreadable: true,
    });
  });

  it("an async sink's rejections are caught, never left unhandled", async () => {
    succeeds();
    const unhandled: unknown[] = [];
    const note = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", note);
    try {
      const outcome = await runCalibration(h.db.client, BUYER, REQUEST, async () => {
        throw new Error("sink down");
      });
      expect(outcome.kind).toBe("done");
      await new Promise((r) => setTimeout(r, 10));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", note);
    }
  });
});

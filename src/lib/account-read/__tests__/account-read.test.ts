/**
 * account-read.test.ts — TDD RED/GREEN for generateAccountRead (10-05 Task 1, SELF-01/02/03).
 *
 * "A Read on your own account" — the know-thyself companion to Discover's know-thy-competitor.
 * Scrapes the creator's own history → recurring hook/format patterns, drop-points,
 * working-vs-fix → honest thin-history fallback (carries P7 D-06), accuracy track record
 * sourced from the flywheel's craft-error reconciliation rows.
 *
 * Covers:
 *  - thin/empty history → { fallback: 'thin' } with NO fabricated patterns (SELF-02)
 *  - scrape failure → { error: 'scrape_failed' } (distinct from thin)
 *  - rich input → an AccountReadResult with recurringHooks / formatMix / dropPoints / working / fix
 *  - "fix" derives from CRAFT-disposition reconciliation rows ONLY (D-03b, model never mutated)
 *  - track record WITHHELD below the row threshold, PRESENT above it (SELF-03)
 *  - the thin gate reuses the P7 rule exactly (getFollowerTier===null AND videos<THIN_MIN_VIDEOS)
 *  - determinism: same input → same patterns
 */

import { describe, it, expect, vi } from "vitest";

// The Apify client is the network boundary: stood in for so ONE case below can run the real provider and the real
// instagram.ts and read the actor input it sends. Every other case hands generateAccountRead its own provider.
const fakeApify = vi.hoisted(() => ({
  items: {} as Record<string, unknown[]>,
  calls: [] as Array<{ actorId: string; input: Record<string, unknown> }>,
}));
vi.mock("apify-client", () => {
  class ApifyClient {
    actor(actorId: string) {
      return {
        start: async (input: Record<string, unknown>) => {
          fakeApify.calls.push({ actorId, input });
          return { id: `run:${actorId}`, status: "READY" };
        },
      };
    }
    run(runId: string) {
      const actorId = runId.replace(/^run:/, "");
      return {
        waitForFinish: async () => ({ defaultDatasetId: `ds:${actorId}`, status: "SUCCEEDED" }),
        abort: async () => ({}),
        get: async () => ({ usageTotalUsd: 0 }), // the cost read
      };
    }
    dataset(id: string) {
      return { listItems: async () => ({ items: fakeApify.items[id.replace(/^ds:/, "")] ?? [] }) };
    }
  }
  return { ApifyClient };
});

import probe from "@/lib/scraping/__tests__/fixtures/instagram-reels.json";
import { ApifyScrapingProvider } from "@/lib/scraping/apify-provider";
import { IG_PROFILE_ACTOR, IG_REEL_ACTOR } from "@/lib/scraping/instagram";
import {
  generateAccountRead,
  ACCOUNT_READ_PLAN,
  THIN_MIN_VIDEOS,
  TRACK_RECORD_MIN_ROWS,
  type AccountReadResult,
} from "../account-read";
import type { ProfileBundle, ProfileData, VideoData } from "@/lib/scraping/types";
import type { VideoPlatform } from "@/lib/platform/video-link";
import type { Reconciliation } from "@/lib/flywheel/reconciliation-repo";

// ─── Fixtures ────────────────────────────────────────────────────────────────

function makeProfile(over: Partial<ProfileData> = {}): ProfileData {
  return {
    handle: "creator",
    displayName: "Creator",
    bio: "",
    avatarUrl: "",
    verified: false,
    followerCount: 50_000,
    followingCount: 100,
    heartCount: 1_000_000,
    videoCount: 40,
    ...over,
  };
}

function makeVideo(over: Partial<VideoData> = {}): VideoData {
  return {
    platformVideoId: Math.random().toString(36).slice(2),
    videoUrl: "https://www.tiktok.com/@creator/video/1",
    caption: "How I doubled my reach in 30 days",
    views: 10_000,
    likes: 500,
    comments: 20,
    shares: 10,
    saves: 40,
    hashtags: ["growth"],
    durationSeconds: 30,
    postedAt: new Date("2026-01-01T00:00:00Z"),
    ...over,
  };
}

/** 30 rich videos with a recurring "How I/How to" hook opening + a mix of durations. */
function makeRichVideos(): VideoData[] {
  const captions = [
    "How I doubled my reach in 30 days",
    "How to grow on TikTok fast",
    "How I went viral with one hook",
    "3 things that changed my content",
    "Why your hooks are failing",
  ];
  return Array.from({ length: 30 }, (_, i) =>
    makeVideo({
      platformVideoId: `v${i}`,
      caption: captions[i % captions.length],
      views: 5_000 + i * 1_000,
      durationSeconds: i % 2 === 0 ? 22 : 58,
    }),
  );
}

function makeReconciliation(
  over: Partial<Reconciliation> = {},
): Reconciliation {
  return {
    id: Math.random().toString(36).slice(2),
    user_id: "u1",
    outcome_signature_id: null,
    audience_id: "aud-1",
    niche: null,
    goal_intent: "grow",
    follower_tier: "micro",
    predicted_vector: { scanner: 0.5, lurker: 0.4 },
    realized_vector: { scanner: 0.2, lurker: 0.7 },
    divergence_vector: { scanner: -0.3, lurker: 0.3 },
    classification: { scanner: "craft", lurker: "craft" },
    proposal_state: "logged",
    proposed_delta: null,
    confirmed_at: null,
    created_at: "2026-02-01T00:00:00Z",
    ...over,
  };
}

/** A scraping provider stub — controls profile/videos/throw behaviour per test. */
function makeProvider(opts: {
  profile?: ProfileData;
  videos?: VideoData[];
  throwOn?: "profile" | "videos";
}) {
  return {
    async scrapeProfile(_handle: string): Promise<ProfileData> {
      if (opts.throwOn === "profile") throw new Error("apify down");
      return opts.profile ?? makeProfile();
    },
    async scrapeVideos(_handle: string, _limit?: number): Promise<VideoData[]> {
      if (opts.throwOn === "videos") throw new Error("apify down");
      return opts.videos ?? [];
    },
  };
}

const RICH_DEPS = (recs: Reconciliation[] = []) => ({
  reconciliations: recs,
  analysisHistory: [] as never[],
});

// ─── Thin gate (SELF-02) ─────────────────────────────────────────────────────

describe("generateAccountRead — thin gate (SELF-02, carries P7 D-06)", () => {
  it("thin history (no follower tier + < THIN_MIN_VIDEOS) → { fallback: 'thin' }, NO patterns", async () => {
    const provider = makeProvider({
      profile: makeProfile({ followerCount: 0 }),
      videos: [makeVideo(), makeVideo()], // 2 < THIN_MIN_VIDEOS
    });

    const result = await generateAccountRead(
      "creator",
      "u1",
      RICH_DEPS(),
      provider,
    );

    expect(result).toEqual({ fallback: "thin" });
    // NEVER fabricate patterns on a thin account.
    expect("patterns" in result).toBe(false);
    expect("recurringHooks" in result).toBe(false);
  });

  it("empty history (0 videos, 0 followers) → { fallback: 'thin' }", async () => {
    const provider = makeProvider({
      profile: makeProfile({ followerCount: 0 }),
      videos: [],
    });
    const result = await generateAccountRead("creator", "u1", RICH_DEPS(), provider);
    expect(result).toEqual({ fallback: "thin" });
  });

  it("does NOT fall back when follower tier is present even with few videos", async () => {
    const provider = makeProvider({
      profile: makeProfile({ followerCount: 50_000 }), // micro tier present
      videos: [makeVideo(), makeVideo()],
    });
    const result = await generateAccountRead("creator", "u1", RICH_DEPS(), provider);
    expect("fallback" in result).toBe(false);
  });

  it("THIN_MIN_VIDEOS matches the P7 calibration constant (10)", () => {
    expect(THIN_MIN_VIDEOS).toBe(10);
  });
});

// ─── Scrape error (distinct from thin) ───────────────────────────────────────

describe("generateAccountRead — scrape error", () => {
  it("profile scrape throws → { error: 'scrape_failed' } (NOT a thin fallback)", async () => {
    const provider = makeProvider({ throwOn: "profile" });
    const result = await generateAccountRead("creator", "u1", RICH_DEPS(), provider);
    expect("error" in result && result.error).toBe("scrape_failed");
    expect("fallback" in result).toBe(false);
  });

  it("videos scrape throws → { error: 'scrape_failed' }", async () => {
    const provider = makeProvider({ throwOn: "videos" });
    const result = await generateAccountRead("creator", "u1", RICH_DEPS(), provider);
    expect("error" in result && result.error).toBe("scrape_failed");
  });
});

// ─── Rich pattern extraction (SELF-01) ───────────────────────────────────────

describe("generateAccountRead — rich pattern extraction (SELF-01)", () => {
  it("rich input → patterns: recurringHooks / formatMix / dropPoints / working / fix", async () => {
    const provider = makeProvider({ videos: makeRichVideos() });
    const result = await generateAccountRead("creator", "u1", RICH_DEPS(), provider);

    expect("patterns" in result).toBe(true);
    const r = result as Extract<AccountReadResult, { patterns: unknown }>;
    expect(Array.isArray(r.patterns.recurringHooks)).toBe(true);
    expect(r.patterns.recurringHooks.length).toBeGreaterThan(0);
    expect(Array.isArray(r.patterns.formatMix)).toBe(true);
    expect(r.patterns.formatMix.length).toBeGreaterThan(0);
    expect(Array.isArray(r.patterns.dropPoints)).toBe(true);
    expect(Array.isArray(r.patterns.working)).toBe(true);
    expect(r.patterns.working.length).toBeGreaterThan(0);
    expect(Array.isArray(r.patterns.fix)).toBe(true);
  });

  it("surfaces the recurring 'How I/How to' hook opening from captions", async () => {
    const provider = makeProvider({ videos: makeRichVideos() });
    const result = await generateAccountRead("creator", "u1", RICH_DEPS(), provider);
    const r = result as Extract<AccountReadResult, { patterns: unknown }>;
    const joined = r.patterns.recurringHooks.join(" ").toLowerCase();
    expect(joined).toContain("how");
  });

  it("is deterministic — same input yields the same patterns", async () => {
    const videos = makeRichVideos();
    const a = await generateAccountRead("creator", "u1", RICH_DEPS(), makeProvider({ videos }));
    const b = await generateAccountRead("creator", "u1", RICH_DEPS(), makeProvider({ videos }));
    expect(a).toEqual(b);
  });
});

// ─── "fix" guidance from craft-error reconciliations (D-03b) ─────────────────

describe("generateAccountRead — fix guidance sourced from craft reconciliations (D-03b)", () => {
  it("derives 'fix' from CRAFT-disposition divergences ONLY", async () => {
    const provider = makeProvider({ videos: makeRichVideos() });
    const recs = [
      makeReconciliation({
        // craft divergence: lurker (HOW-WELL) — should surface as a fix
        divergence_vector: { lurker: 0.4 },
        classification: { lurker: "craft" },
      }),
      makeReconciliation({
        // calibration divergence: connector (WHO) — must NOT surface as a craft fix
        divergence_vector: { connector: 0.5 },
        classification: { connector: "calibration" },
      }),
    ];
    const result = await generateAccountRead("creator", "u1", RICH_DEPS(recs), provider);
    const r = result as Extract<AccountReadResult, { patterns: unknown }>;
    const fixText = r.patterns.fix.join(" ").toLowerCase();
    expect(fixText).toContain("lurker");
    // calibration disposition (connector) must never leak into the craft "fix" list
    expect(fixText).not.toContain("connector");
  });

  it("no craft reconciliations → empty fix list (never fabricated)", async () => {
    const provider = makeProvider({ videos: makeRichVideos() });
    const result = await generateAccountRead("creator", "u1", RICH_DEPS([]), provider);
    const r = result as Extract<AccountReadResult, { patterns: unknown }>;
    expect(r.patterns.fix).toEqual([]);
  });
});

// ─── Accuracy track record (SELF-03) ─────────────────────────────────────────

describe("generateAccountRead — accuracy track record (SELF-03)", () => {
  it("withholds the track record below the row threshold", async () => {
    const provider = makeProvider({ videos: makeRichVideos() });
    const fewRecs = Array.from({ length: TRACK_RECORD_MIN_ROWS - 1 }, () =>
      makeReconciliation(),
    );
    const result = await generateAccountRead("creator", "u1", RICH_DEPS(fewRecs), provider);
    const r = result as Extract<AccountReadResult, { patterns: unknown }>;
    expect(r.trackRecord).toBeNull();
  });

  it("present above the threshold — { withinPct, lastN } computed from the divergence trend", async () => {
    const provider = makeProvider({ videos: makeRichVideos() });
    const recs = Array.from({ length: TRACK_RECORD_MIN_ROWS }, () =>
      makeReconciliation({ divergence_vector: { scanner: -0.1, lurker: 0.1 } }),
    );
    const result = await generateAccountRead("creator", "u1", RICH_DEPS(recs), provider);
    const r = result as Extract<AccountReadResult, { patterns: unknown }>;
    expect(r.trackRecord).not.toBeNull();
    expect(typeof r.trackRecord!.withinPct).toBe("number");
    expect(r.trackRecord!.withinPct).toBeGreaterThanOrEqual(0);
    expect(r.trackRecord!.withinPct).toBeLessThanOrEqual(100);
    expect(r.trackRecord!.lastN).toBe(TRACK_RECORD_MIN_ROWS);
  });

  it("SELF-03 empty-track-record path: rich account, zero reconciliations → patterns present, trackRecord null", async () => {
    const provider = makeProvider({ videos: makeRichVideos() });
    const result = await generateAccountRead("creator", "u1", RICH_DEPS([]), provider);
    const r = result as Extract<AccountReadResult, { patterns: unknown }>;
    expect("patterns" in r).toBe(true);
    expect(r.trackRecord).toBeNull();
  });
});

// ─── 4a: the evidence path must never endanger the paid read ─────────────────

describe("generateAccountRead — evidence is decoration, not a dependency", () => {
  it("a THROWING evidence consumer does not fail a scrape that succeeded", async () => {
    // The read costs 5 credits and runs two real Apify scrapes. Emitting rail evidence is chained
    // onto those promises, so an exception on the way out would reject the Promise.all and hand
    // back `scrape_failed` for work that actually completed — the creator pays and is told it
    // failed. A thumbnail is not worth that.
    const provider = makeProvider({
      profile: makeProfile({ followerCount: 500_000 }),
      videos: Array.from({ length: 12 }, () => makeVideo()),
    });

    const result = await generateAccountRead(
      "creator",
      "u1",
      {
        ...RICH_DEPS(),
        onEvidence: () => {
          throw new Error("rail blew up");
        },
      },
      provider,
    );

    expect("error" in result).toBe(false);
    expect("fallback" in result).toBe(false);
    expect((result as { handle: string }).handle).toBe("creator");
  });

  it("advances the spine even when the profile yields NO evidence to show", async () => {
    // An account with no avatar and no handle builds no evidence. The phase boundary is a fact
    // about the pipeline, so it must still fire — gating it on the payload left the spine stuck
    // on step 1 for the whole run while the read completed behind it.
    const provider = makeProvider({
      profile: makeProfile({ handle: "", avatarUrl: "", followerCount: 500_000 }),
      videos: Array.from({ length: 12 }, () => makeVideo()),
    });

    const stages: Array<[string, string]> = [];
    await generateAccountRead(
      "creator",
      "u1",
      { ...RICH_DEPS(), onStage: (name, status) => stages.push([name, status]) },
      provider,
    );

    // Both rows open together — the two scrapes are dispatched together — then each closes on its
    // own result. With instant mocks the profile chain settles first purely by declaration order.
    expect(stages).toEqual([
      [ACCOUNT_READ_PLAN[0]!, "active"],
      [ACCOUNT_READ_PLAN[1]!, "active"],
      [ACCOUNT_READ_PLAN[0]!, "done"],
      [ACCOUNT_READ_PLAN[1]!, "done"],
    ]);
  });
});

// ─── The two scrapes RACE — measured on the first live billed run ────────────

describe("generateAccountRead — the two scrapes race and either can win", () => {
  /** A provider that decides who wins, because a mock that resolves instantly never races. */
  function makeRacingProvider(profileMs: number, videosMs: number) {
    const after = <T,>(ms: number, value: T) =>
      new Promise<T>((resolve) => setTimeout(() => resolve(value), ms));
    return {
      scrapeProfile: (_h: string) =>
        after(profileMs, makeProfile({ followerCount: 500_000 })),
      scrapeVideos: (_h: string, _l?: number) =>
        // Covers are required: the filmstrip builder honestly returns null when a scrape surfaced
        // no renderable image, so a coverless fixture emits no posts evidence to route at all.
        after(
          videosMs,
          Array.from({ length: 12 }, (_, i) =>
            makeVideo({ coverUrl: `https://cdn.example/cover${i}.jpg` }),
          ),
        ),
    };
  }

  it("closes the POSTS row when the posts land, even though the profile is still running", async () => {
    // The live run measured the 30-post pull at 19.1s and the profile at 37.2s — the reverse of
    // what the code assumed. Chaining row 2 to the PROFILE promise made it go active→done in one
    // tick: the row whose work actually took the time never rendered as in-progress.
    const stages: Array<[string, string]> = [];
    await generateAccountRead(
      "creator",
      "u1",
      { ...RICH_DEPS(), onStage: (name, status) => stages.push([name, status]) },
      makeRacingProvider(40, 5), // videos win, as they did live
    );

    const posts = stages.findIndex(
      ([n, s]) => n === ACCOUNT_READ_PLAN[1] && s === "done",
    );
    const profile = stages.findIndex(
      ([n, s]) => n === ACCOUNT_READ_PLAN[0] && s === "done",
    );

    expect(posts).toBeGreaterThan(-1);
    expect(profile).toBeGreaterThan(-1);
    // The winner finishes first. This is the whole defect: it used to be the other way round.
    expect(posts).toBeLessThan(profile);

    // And row 2 must have OPENED before anything closed — that is what "it was live while its own
    // scrape ran" means here. Pre-fix, row 2's `active` was emitted by the profile's callback, so
    // the second event was `[profile, done]` and row 2 opened and closed in the same tick.
    expect(stages.slice(0, 2)).toEqual([
      [ACCOUNT_READ_PLAN[0]!, "active"],
      [ACCOUNT_READ_PLAN[1]!, "active"],
    ]);
  });

  it("states no count of what it pulled — while still sizing the strip by it", async () => {
    // This used to assert the headline said "Reading 12 of your posts" (the posts READ) rather
    // than "Reading 8" (the covers the rail can FIT) — a real bug where one run made two
    // different factual claims about the same work.
    //
    // The owner's rule (2026-08-05) removes the class rather than picking the right number: the
    // loading UI never reports how many things the pipeline pulled or watched. So neither number
    // may appear in COPY — while `slots` survives untouched, because it is layout, not a claim:
    // it makes the filmstrip draw its full width up front and fill in order rather than reflowing
    // as frames land. It is bounded by MAX_EVIDENCE_ITEMS because it counts TILES DRAWN, which is
    // exactly the number the old headline was wrong to announce as posts read.
    const seen: Array<{ headline: string; slots?: number }> = [];
    await generateAccountRead(
      "creator",
      "u1",
      { ...RICH_DEPS(), onEvidence: (e) => seen.push({ headline: e.headline, slots: e.slots }) },
      makeRacingProvider(40, 5), // 12 videos, capped to 8 tiles
    );

    const headlines = seen.map((e) => e.headline);
    expect(headlines).toContain("Your recent posts");
    for (const h of headlines) expect(h).not.toMatch(/\d/);

    const strip = seen.find((e) => typeof e.slots === "number");
    expect(strip?.slots).toBe(8); // tiles the strip will draw — layout, never spoken
  });

  it("tags each payload with the row it belongs to, so the rail cannot draw it under the other one", async () => {
    // Two rows are live at once, so "the rail hangs off the active row" would put the post covers
    // on whichever row is first in the plan — which is the profile.
    const seen: Array<{ headline: string; step?: string }> = [];
    await generateAccountRead(
      "creator",
      "u1",
      {
        ...RICH_DEPS(),
        onEvidence: (e) => seen.push({ headline: e.headline, step: e.step }),
      },
      makeRacingProvider(40, 5),
    );

    const posts = seen.find((e) => /posts/i.test(e.headline));
    const profile = seen.find((e) => /your account/i.test(e.headline));

    expect(posts?.step).toBe(ACCOUNT_READ_PLAN[1]);
    expect(profile?.step).toBe(ACCOUNT_READ_PLAN[0]);
  });
});

// ─── Instagram (spec 2026-12-07 §2-A) ────────────────────────────────────────

const IG_PROFILE = makeProfile({
  handle: "zachking",
  displayName: "Zach King",
  avatarUrl: "https://scontent-fco2-1.cdninstagram.com/v/t51.2885-19/zachking.jpg",
  followerCount: 34_000_000,
  heartCount: 0,
});

function makeReels(n: number): VideoData[] {
  return Array.from({ length: n }, (_, i) =>
    makeVideo({
      platformVideoId: `DgReel${String(i).padStart(3, "0")}`,
      videoUrl: `https://www.instagram.com/reel/DgReel${String(i).padStart(3, "0")}/`,
      caption: i % 2 === 0 ? "How I made this trick" : "Is it too soon for Christmas?",
      views: 1_000_000 + i * 10_000,
      shares: null,
      saves: null,
      durationSeconds: i % 2 === 0 ? 19 : 41,
      coverUrl: `https://scontent-fco2-1.cdninstagram.com/v/t51/DgReel${i}.jpg`,
    }),
  );
}

/** A provider whose TikTok scrapes refuse to run: an Instagram read must use the bundle alone. */
function makeInstagramProvider(opts: { profile?: ProfileData; videos?: VideoData[]; throws?: boolean } = {}) {
  const bundleCalls: Array<{ handle: string; limit?: number; opts?: { platform?: VideoPlatform } }> = [];
  const provider = {
    async scrapeProfile(): Promise<ProfileData> {
      throw new Error("the TikTok profile scrape ran for an Instagram account");
    },
    async scrapeVideos(): Promise<VideoData[]> {
      throw new Error("the TikTok video scrape ran for an Instagram account");
    },
    async scrapeProfileBundle(
      handle: string,
      limit?: number,
      onPartial?: (p: { profile: ProfileData | null; videos: VideoData[] }) => void,
      o?: { platform?: VideoPlatform },
    ): Promise<ProfileBundle> {
      bundleCalls.push({ handle, limit, opts: o });
      if (opts.throws) throw new Error("[apify:not_found_or_private] no reels");
      const profile = opts.profile ?? IG_PROFILE;
      onPartial?.({ profile, videos: [] });
      return { profile, videos: opts.videos ?? makeReels(12), subCoverage: "none" };
    },
  };
  return { provider, bundleCalls };
}

describe("generateAccountRead — an Instagram account", () => {
  it("is read with ONE bundle of 20 reels on Instagram, never TikTok's two scrapes", async () => {
    const { provider, bundleCalls } = makeInstagramProvider();
    const result = await generateAccountRead("zachking", "u1", { ...RICH_DEPS(), platform: "instagram" }, provider);

    expect(bundleCalls).toEqual([{ handle: "zachking", limit: 20, opts: { platform: "instagram" } }]);
    expect("patterns" in result).toBe(true);
    const read = result as Extract<AccountReadResult, { patterns: unknown }>;
    expect(read.profile).toMatchObject({ handle: "zachking", displayName: "Zach King", followerCount: 34_000_000 });
    expect(read.analyzedVideos).toHaveLength(12);
    expect(read.analyzedVideos.every((v) => v.videoUrl.startsWith("https://www.instagram.com/reel/"))).toBe(true);
    expect(read.patterns.recurringHooks.length).toBeGreaterThan(0);
  });

  it("through the REAL provider: the reel actor is asked for 20 reels, pinned skipped, and no TikTok actor runs", async () => {
    fakeApify.calls.length = 0;
    fakeApify.items = {
      [IG_PROFILE_ACTOR]: [
        {
          username: "zachking",
          fullName: "Zach King",
          biography: "",
          verified: true,
          private: false,
          followersCount: 34_000_000,
          followsCount: 91,
          postsCount: 4200,
          profilePicUrl: "https://scontent.cdninstagram.com/pic.jpg",
        },
      ],
      [IG_REEL_ACTOR]: probe.run1_profile.items,
    };

    await generateAccountRead(
      "zachking",
      "u1",
      { ...RICH_DEPS(), platform: "instagram" },
      new ApifyScrapingProvider("apify_api_test_token"),
    );

    const reel = fakeApify.calls.filter((c) => c.actorId === IG_REEL_ACTOR);
    expect(reel).toEqual([
      { actorId: IG_REEL_ACTOR, input: { username: ["zachking"], resultsLimit: 20, skipPinnedPosts: true } },
    ]);
    expect(fakeApify.calls.map((c) => c.actorId).sort()).toEqual([IG_PROFILE_ACTOR, IG_REEL_ACTOR].sort());
    expect(fakeApify.calls.some((c) => c.actorId.startsWith("clockworks/"))).toBe(false);
  });

  it("closes the profile row when the profile lands, then the posts row", async () => {
    const { provider } = makeInstagramProvider();
    const stages: string[] = [];
    const evidence: Array<{ step?: string }> = [];
    await generateAccountRead(
      "zachking",
      "u1",
      {
        ...RICH_DEPS(),
        platform: "instagram",
        onStage: (name, status) => stages.push(`${name}:${status}`),
        onEvidence: (e) => evidence.push(e as { step?: string }),
      },
      provider,
    );
    const [profileRow, postsRow] = ACCOUNT_READ_PLAN;
    expect(stages).toEqual([`${profileRow}:active`, `${postsRow}:active`, `${profileRow}:done`, `${postsRow}:done`]);
    expect(evidence.map((e) => e.step)).toEqual([profileRow, postsRow]);
  });

  it("a thin Instagram account is thin (P7 rule)", async () => {
    const { provider } = makeInstagramProvider({ profile: makeProfile({ followerCount: 0 }), videos: makeReels(3) });
    expect(await generateAccountRead("zachking", "u1", { ...RICH_DEPS(), platform: "instagram" }, provider)).toEqual({
      fallback: "thin",
    });
  });

  it("an Instagram read that fails is scrape_failed, with the error's own words", async () => {
    const { provider } = makeInstagramProvider({ throws: true });
    expect(await generateAccountRead("zachking", "u1", { ...RICH_DEPS(), platform: "instagram" }, provider)).toEqual({
      error: "scrape_failed",
      message: "[apify:not_found_or_private] no reels",
    });
  });

  it("no platform: TikTok's two scrapes, and the bundle never runs", async () => {
    const tiktok = makeProvider({ profile: makeProfile(), videos: makeRichVideos() });
    const provider = {
      ...tiktok,
      async scrapeProfileBundle(): Promise<ProfileBundle> {
        throw new Error("the bundle ran for a TikTok account");
      },
    };
    const result = await generateAccountRead("creator", "u1", RICH_DEPS(), provider);
    expect("patterns" in result).toBe(true);
  });
});

/**
 * §P BUILD step 4 — calibration.ts (real signature) + legacy helpers.
 *
 * calibrateFromScrape now scrapes a bundle → enriches → frozen AudienceSignature. All I/O
 * is injected via CalibrationDeps (scrapeBundle / scrapeNiche / enrich) so tests run with
 * zero network/LLM. Covers:
 *   1. success path → audience + signature + 10 reactors + reality-first weights
 *   2. scrape throw → scrape_failed (distinct from thin)
 *   3. enrich throw → scrape_failed
 *   4. thin account + thin niche → general fallback (honesty spine, never fabricates)
 *   5. thin account + rich niche → success via niche fallback (NOT dead-end to General)
 *   6. legacy deriveAudienceProfile / repaintPersonas unchanged
 */

import { describe, it, expect, vi } from "vitest";
import type { ProfileData, VideoData, ProfileBundle } from "@/lib/scraping/types";
import type { AudienceSignature } from "../audience-types";

import {
  calibrateFromScrape,
  THIN_MIN_VIDEOS,
  type RevealData,
} from "../calibration";
import { ARCHETYPES } from "@/lib/engine/wave3/persona-registry";

// ─── Fixtures ──────────────────────────────────────────────────────────────────

function makeProfile(followerCount: number): ProfileData {
  return {
    handle: "testcreator",
    displayName: "Test Creator",
    bio: "Making content daily #productivity #adhd",
    avatarUrl: "https://example.com/avatar.jpg",
    verified: false,
    followerCount,
    followingCount: 500,
    heartCount: 100_000,
    videoCount: 50,
  };
}

function makeVideos(count: number): VideoData[] {
  return Array.from({ length: count }, (_, i) => ({
    platformVideoId: `vid_${i}`,
    videoUrl: `https://tiktok.com/@testcreator/video/${i}`,
    caption: `Video caption ${i} #content #creator`,
    views: 1000 + i * 100,
    likes: 100 + i * 10,
    comments: 10 + i,
    shares: 5 + i,
    saves: 3 + i,
    hashtags: ["content", "creator"],
    durationSeconds: 30,
    postedAt: new Date("2026-06-01"),
  }));
}

function makeBundle(followerCount: number, videoCount: number): ProfileBundle {
  const videos = makeVideos(videoCount);
  return { profile: makeProfile(followerCount), videos, subCoverage: `${videos.length}/${videos.length}` };
}

/** Reels as the Instagram remap writes them: no shares or saves (null, never 0), the real post time. */
function makeIgVideos(count: number): VideoData[] {
  return Array.from({ length: count }, (_, i) => ({
    platformVideoId: `DgIg${String(i).padStart(3, "0")}`,
    videoUrl: `https://www.instagram.com/reel/DgIg${String(i).padStart(3, "0")}/`,
    caption: `Reel ${i}`,
    views: 10_000,
    likes: 100 * (count - i), // Reel 0 is the most liked
    comments: 10,
    shares: null,
    saves: null,
    hashtags: [],
    durationSeconds: 20,
    postedAt: new Date(Date.UTC(2026, 10, 1 + i)),
    isPinned: false,
    coverUrl: `https://scontent-fco2-1.cdninstagram.com/v/t51/DgIg${i}.jpg`,
    mediaUrl: `https://scontent-fco2-1.cdninstagram.com/v/t16/DgIg${i}.mp4?oe=6B18B1F4`,
  }));
}

function makeIgBundle(followerCount: number, videoCount: number): ProfileBundle {
  return {
    profile: { ...makeProfile(followerCount), heartCount: 0 }, // Instagram publishes no account-level likes
    videos: makeIgVideos(videoCount),
    subCoverage: "none",
  };
}

function makeSignature(): AudienceSignature {
  return {
    creator_persona: {
      content_description: "ADHD productivity",
      context: "Audience: founders. Voice: blunt. AVOID: hype.",
      writing_style_sample: "Hook alignment...",
      format_signature: "fast-cut talking head",
    },
    audience: {
      follower_tier: "mid",
      maturity: "established",
      temperature_mix: { cold: 0.2, warm: 0.5, hot: 0.3 },
      interest_tags: ["adhd", "productivity"],
      what_resonates: "step-by-step saves",
      what_falls_flat: "storytime",
      persona_weights: { fyp: 0.55, niche: 0.3, loyalist: 0.1, cross_niche: 0.05 },
      personas: ARCHETYPES.map((archetype) => ({
        archetype,
        share: 0.1,
        temperature: "warm" as const,
        disposition: "connector" as const,
        reaction_frame: `frame ${archetype}`,
        evidence: "saves 2x",
      })),
    },
    summary: "warm save-heavy crowd",
    provenance: { handle: "testcreator", scraped_at: "2026-06-24T00:00:00.000Z", videos_analyzed: 15, videos_watched: 5, sub_coverage: "6/8" },
  };
}

function makeDeps(overrides: Record<string, unknown> = {}) {
  return {
    scrapeBundle: vi.fn(async () => makeBundle(50_000, 15)),
    scrapeNiche: vi.fn(async () => makeVideos(20)),
    enrich: vi.fn(async () => makeSignature()),
    ...overrides,
  };
}

const BASE_INPUT = {
  handle: "testcreator",
  type: "personal" as const,
  platform: "tiktok" as const,
  goalIntent: "grow" as const,
  name: "My Audience",
};

const IG_INPUT = { ...BASE_INPUT, platform: "instagram" as const };

// ─── Tests ─────────────────────────────────────────────────────────────────────

describe("THIN_MIN_VIDEOS", () => {
  it("is a positive integer", () => {
    expect(Number.isInteger(THIN_MIN_VIDEOS)).toBe(true);
    expect(THIN_MIN_VIDEOS).toBeGreaterThan(0);
  });
});

describe("calibrateFromScrape — success path (real signature)", () => {
  it("returns { audience } with the frozen signature + 10 reactors", async () => {
    const deps = makeDeps();
    const result = await calibrateFromScrape(BASE_INPUT, deps);

    expect(result).toHaveProperty("audience");
    const { audience } = result as { audience: { signature: AudienceSignature; personas: unknown[]; creator_persona: unknown } };
    expect(audience.signature.audience.personas).toHaveLength(10);
    expect(audience.personas).toHaveLength(10); // legacy back-compat populated too
    expect(audience.creator_persona).toBeTruthy();
  });

  // v2 (Audience Sim v2, Stage 1): the roster's presentation label is seeded from the generator's
  // custom display_name, so the ambient audience shows "The Archive Builder", not "Saver".
  it("seeds each roster persona's label from the signature persona's display_name", async () => {
    const sig = makeSignature();
    sig.audience.personas = sig.audience.personas.map((p, i) => ({ ...p, display_name: `Custom ${i}` }));
    const result = await calibrateFromScrape(BASE_INPUT, makeDeps({ enrich: vi.fn(async () => sig) }));
    const { audience } = result as { audience: { personas: Array<{ label?: string }> } };
    expect(audience.personas[0]!.label).toBe("Custom 0");
    expect(audience.personas.every((p, i) => p.label === `Custom ${i}`)).toBe(true);
  });

  it("is legacy-safe — a signature without display_name leaves roster labels undefined (falls back to archetype)", async () => {
    const result = await calibrateFromScrape(BASE_INPUT, makeDeps());
    const { audience } = result as { audience: { personas: Array<{ label?: string }> } };
    expect(audience.personas[0]!.label).toBeUndefined();
  });

  it("bakes the DERIVED weights into persona_weights (reality first, P-5 — not goal-intent bias)", async () => {
    const result = await calibrateFromScrape(BASE_INPUT, makeDeps());
    const { audience } = result as unknown as { audience: { persona_weights: Record<string, number> } };
    expect(audience.persona_weights).toEqual({ fyp: 0.55, niche: 0.3, loyalist: 0.1, cross_niche: 0.05 });
  });

  it("calls scrapeBundle (1-scrape collapse), not the legacy parallel pair", async () => {
    const deps = makeDeps();
    await calibrateFromScrape(BASE_INPUT, deps);
    expect(deps.scrapeBundle).toHaveBeenCalledWith("testcreator", undefined, undefined, { platform: "tiktok" });
    expect(deps.enrich).toHaveBeenCalledTimes(1);
  });
});

describe("calibrateFromScrape — scrape_failed (distinct from thin)", () => {
  it("returns { error:'scrape_failed' } when the bundle scrape throws", async () => {
    const deps = makeDeps({ scrapeBundle: vi.fn(async () => { throw new Error("Network timeout"); }) });
    const result = await calibrateFromScrape(BASE_INPUT, deps);
    expect(result).toHaveProperty("error", "scrape_failed");
    expect(result).not.toHaveProperty("audience");
  });

  it("returns { error:'synthesis_failed' } when enrichment throws — NOT scrape_failed", async () => {
    // The scrape SUCCEEDED here; only our own model step broke. Conflating the two produced
    // "Calibration failed. Check the handle and try again." for a public handle we had just
    // read (observed live 2026-08-04, twice in five runs), which sends the creator to re-enter
    // a correct handle and pay for the Apify scrape a second time to act on the advice.
    const deps = makeDeps({ enrich: vi.fn(async () => { throw new Error("synthesis validation failed"); }) });
    const result = await calibrateFromScrape(BASE_INPUT, deps);
    expect(result).toHaveProperty("error", "synthesis_failed");
    expect(result).not.toHaveProperty("audience");
  });
});

describe("calibrateFromScrape — thin fallback (honesty spine D-06)", () => {
  it("falls back to General ONLY when both the account AND the niche are thin", async () => {
    const deps = makeDeps({
      scrapeBundle: vi.fn(async () => makeBundle(0, THIN_MIN_VIDEOS - 1)),
      scrapeNiche: vi.fn(async () => makeVideos(THIN_MIN_VIDEOS - 1)),
    });
    const result = await calibrateFromScrape(BASE_INPUT, deps);
    expect(result).toEqual({ fallback: "general", reason: "thin" });
    expect(result).not.toHaveProperty("audience");
  });

  it("does NOT dead-end to General: thin account + rich niche → success via niche fallback", async () => {
    const deps = makeDeps({
      scrapeBundle: vi.fn(async () => makeBundle(0, THIN_MIN_VIDEOS - 1)),
      scrapeNiche: vi.fn(async () => makeVideos(20)),
    });
    const result = await calibrateFromScrape(BASE_INPUT, deps);
    expect(result).toHaveProperty("audience");
    expect(deps.scrapeNiche).toHaveBeenCalledTimes(1);
    expect(deps.enrich).toHaveBeenCalledTimes(1);
  });
});

describe("calibrateFromScrape — the funnel asks for no niche stand-in (nicheFallback: false)", () => {
  it("a thin own account is the thin fallback, with no niche search and no enrichment", async () => {
    const deps = makeDeps({ scrapeBundle: vi.fn(async () => makeBundle(0, 3)) });
    const result = await calibrateFromScrape({ ...BASE_INPUT, nicheFallback: false }, deps);
    expect(result).toEqual({ fallback: "general", reason: "thin" });
    expect(deps.scrapeNiche).not.toHaveBeenCalled();
    expect(deps.enrich).not.toHaveBeenCalled();
  });
  it("without it a thin account still takes the niche search (today's /audience/new, unchanged)", async () => {
    const deps = makeDeps({ scrapeBundle: vi.fn(async () => makeBundle(0, 3)) });
    const result = await calibrateFromScrape(BASE_INPUT, deps);
    expect(deps.scrapeNiche).toHaveBeenCalled();
    expect("audience" in result).toBe(true);
  });
});

describe("calibrateFromScrape — target path", () => {
  it("target with a reference handle scrapes that profile", async () => {
    const deps = makeDeps();
    await calibrateFromScrape(
      { ...BASE_INPUT, type: "target", handle: "refcreator", description: "productivity founders" },
      deps,
    );
    expect(deps.scrapeBundle).toHaveBeenCalledWith("refcreator", undefined, undefined, { platform: "tiktok" });
  });

  it("target with no handle runs a niche search from the description", async () => {
    const deps = makeDeps();
    const result = await calibrateFromScrape(
      { ...BASE_INPUT, type: "target", handle: undefined, description: "small business productivity tools" },
      deps,
    );
    expect(deps.scrapeBundle).not.toHaveBeenCalled();
    expect(deps.scrapeNiche).toHaveBeenCalledTimes(1);
    expect(result).toHaveProperty("audience");
  });
});

// ─── Progress staging (2026-07-14) ──────────────────────────────────────────────
//
// calibrateFromScrape is the ONLY thing that can see the scrape→enrich boundary; the SSE route
// awaits it as one opaque promise. Before this, the route guessed — and guessed wrong (see
// CalibrationStage's docblock). These tests pin the announcement to the work.

describe("calibrateFromScrape — onStage", () => {
  it("announces 'scraping' BEFORE it hits Apify", async () => {
    const timeline: string[] = [];
    const deps = makeDeps({
      scrapeBundle: vi.fn(async () => {
        timeline.push("work:scrape");
        return makeBundle(50_000, 15);
      }),
      onStage: (stage: string) => timeline.push(`stage:${stage}`),
    });

    await calibrateFromScrape(BASE_INPUT, deps);

    expect(timeline[0]).toBe("stage:scraping");
    expect(timeline.indexOf("stage:scraping")).toBeLessThan(timeline.indexOf("work:scrape"));
  });

  it("THREADS onStage into enrichment — the arg that was never passed at all", async () => {
    // The bug in miniature: `enrich(...)` was called with NO deps, so the watch/synthesize
    // phases had no way to report themselves even once a reporter existed.
    const onStage = vi.fn();
    const enrich = vi.fn(async () => makeSignature());
    await calibrateFromScrape(BASE_INPUT, makeDeps({ enrich, onStage }));

    expect(enrich).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ onStage }),
    );
  });

  it("is optional — omitting onStage does not throw (back-compat for every caller)", async () => {
    const result = await calibrateFromScrape(BASE_INPUT, makeDeps());
    expect("audience" in result).toBe(true);
  });
});

// ─── PLATFORM guard — YouTube has no post scraper ──────────────────────────────
//
// Live bug (2026-07-14): platform:"instagram" ran a TIKTOK scrape and returned HTTP 200 with a
// full audience, a connected account marked `instagram`, and a snapshot carrying TikTok's
// follower count. `platform` was written onto every row and passed to NOTHING. Because a handle
// is not one identity across platforms, that builds a stranger's audience and calls it yours.
// Since 2026-12-07 the platform reaches the scrape (Instagram reads Instagram); YouTube is refused.
//
// The load-bearing assertion in the refusal test is `scrapeBundle` NOT being called: an error
// return alone would still pass if we scraped first and threw the result away.
describe("calibrateFromScrape — platform guard", () => {
  it("refuses youtube WITHOUT scraping — no Apify spend, no TikTok data", async () => {
    const deps = makeDeps();

    const result = await calibrateFromScrape({ ...BASE_INPUT, platform: "youtube" }, deps);

    expect(result).toMatchObject({ error: "platform_unsupported" });
    // THE assertion: nothing was scraped.
    expect(deps.scrapeBundle).not.toHaveBeenCalled();
    expect(deps.scrapeNiche).not.toHaveBeenCalled();
    expect(deps.enrich).not.toHaveBeenCalled();
  });

  it("says the spec's YouTube words (§2-A) — never \"check the handle\", never \"only TikTok\"", async () => {
    const result = await calibrateFromScrape({ ...BASE_INPUT, platform: "youtube" }, makeDeps());
    expect(result).toEqual({
      error: "platform_unsupported",
      message: "YouTube can't be read into an audience yet.",
    });
  });

  it("still calibrates TikTok — the guard does not break the path that works", async () => {
    const deps = makeDeps();
    const result = await calibrateFromScrape({ ...BASE_INPUT, platform: "tiktok" }, deps);
    expect("audience" in result).toBe(true);
    expect(deps.scrapeBundle).toHaveBeenCalledWith("testcreator", undefined, undefined, { platform: "tiktok" });
  });

  it("still allows `custom` — the DESCRIBED path claims no platform provenance", async () => {
    const deps = makeDeps();
    const result = await calibrateFromScrape({ ...BASE_INPUT, platform: "custom" }, deps);
    expect("error" in result).toBe(false);
  });
});

describe("calibrateFromScrape — Instagram (spec 2026-12-07 §2-A)", () => {
  it("reads the handle ON INSTAGRAM and labels the audience instagram", async () => {
    const deps = makeDeps({ scrapeBundle: vi.fn(async () => makeIgBundle(50_000, 11)) });

    const result = await calibrateFromScrape(IG_INPUT, deps);

    expect(deps.scrapeBundle).toHaveBeenCalledWith("testcreator", undefined, undefined, { platform: "instagram" });
    expect(deps.scrapeNiche).not.toHaveBeenCalled();
    expect(deps.enrich).toHaveBeenCalledTimes(1);
    const { audience } = result as {
      audience: { platform: string; type: string; calibration: { source: string; handle: string } };
    };
    expect(audience.platform).toBe("instagram");
    expect(audience.type).toBe("personal");
    expect(audience.calibration).toMatchObject({ source: "scrape", handle: "testcreator" });
  });

  it("hands the raw Instagram bundle to persistence (onBundle), as TikTok's is", async () => {
    const onBundle = vi.fn();
    const bundle = makeIgBundle(50_000, 11);
    await calibrateFromScrape(IG_INPUT, makeDeps({ scrapeBundle: vi.fn(async () => bundle), onBundle }));
    expect(onBundle).toHaveBeenCalledWith(bundle);
  });

  it("a THIN Instagram account falls back to General and NEVER runs the TikTok niche search", async () => {
    const onBundle = vi.fn();
    const deps = makeDeps({
      scrapeBundle: vi.fn(async () => makeIgBundle(0, THIN_MIN_VIDEOS - 1)),
      scrapeNiche: vi.fn(async () => makeVideos(20)), // rich: a TikTok account would build from these
      onBundle,
    });

    const result = await calibrateFromScrape(IG_INPUT, deps);

    expect(result).toEqual({ fallback: "general", reason: "thin" });
    expect(deps.scrapeNiche).not.toHaveBeenCalled();
    expect(deps.enrich).not.toHaveBeenCalled();
    expect(onBundle).not.toHaveBeenCalled();
  });

  it("an Instagram scrape that throws is scrape_failed, carrying the error's own text", async () => {
    const deps = makeDeps({
      scrapeBundle: vi.fn(async () => {
        throw new Error("[apify:not_found_or_private] no reels for testcreator");
      }),
    });
    expect(await calibrateFromScrape(IG_INPUT, deps)).toEqual({
      error: "scrape_failed",
      message: "[apify:not_found_or_private] no reels for testcreator",
    });
  });

  it("`custom` with a handle is still read on TikTok", async () => {
    const deps = makeDeps();
    await calibrateFromScrape({ ...BASE_INPUT, platform: "custom" }, deps);
    expect(deps.scrapeBundle).toHaveBeenCalledWith("testcreator", undefined, undefined, { platform: "tiktok" });
  });

  // The funnel builds ANOTHER creator's audience with type "target" + platform "instagram" + their
  // handle. That handle is read on Instagram too — the same bundle, the same platform label.
  it("a TARGET with an Instagram handle reads that account ON INSTAGRAM", async () => {
    const deps = makeDeps({ scrapeBundle: vi.fn(async () => makeIgBundle(50_000, 11)) });

    const result = await calibrateFromScrape(
      { ...IG_INPUT, type: "target", handle: "refcreator", description: "productivity founders" },
      deps,
    );

    expect(deps.scrapeBundle).toHaveBeenCalledWith("refcreator", undefined, undefined, { platform: "instagram" });
    expect(deps.scrapeNiche).not.toHaveBeenCalled();
    expect(deps.enrich).toHaveBeenCalledTimes(1);
    const { audience } = result as {
      audience: { platform: string; type: string; calibration: { source: string } };
    };
    expect(audience.platform).toBe("instagram");
    expect(audience.type).toBe("target");
    expect(audience.calibration).toMatchObject({ source: "scrape" });
  });

  it("tells enrichment the platform it read (Instagram's watch names a Reel)", async () => {
    const ig = makeDeps({ scrapeBundle: vi.fn(async () => makeIgBundle(50_000, 11)) });
    await calibrateFromScrape(IG_INPUT, ig);
    expect(ig.enrich).toHaveBeenCalledWith(expect.objectContaining({ platform: "instagram" }), expect.anything());

    const tiktok = makeDeps();
    await calibrateFromScrape(BASE_INPUT, tiktok);
    expect(tiktok.enrich).toHaveBeenCalledWith(expect.objectContaining({ platform: "tiktok" }), expect.anything());
  });
});

// The reel actor takes any string, and a pasted link would reach its single-reel mode — so an
// Instagram handle is reduced to the bare account name before anything is scraped.
describe("calibrateFromScrape — Instagram handle normalisation", () => {
  for (const raw of ["@ZachKing", "zachking", "instagram.com/zachking", "https://www.instagram.com/zachking/"]) {
    it(`reads ${JSON.stringify(raw)} as the account "zachking"`, async () => {
      const deps = makeDeps({ scrapeBundle: vi.fn(async () => makeIgBundle(50_000, 11)) });

      await calibrateFromScrape({ ...IG_INPUT, handle: raw }, deps);

      expect(deps.scrapeBundle).toHaveBeenCalledWith("zachking", undefined, undefined, { platform: "instagram" });
    });
  }

  for (const raw of [
    "zach king", // not a handle at all
    "https://www.instagram.com/reel/DgIg000/", // a reel link — the actor's single-reel mode
    "https://www.tiktok.com/@zachking", // a TikTok account — a stranger on Instagram
  ]) {
    it(`refuses ${JSON.stringify(raw)} as scrape_failed WITHOUT scraping`, async () => {
      const onStage = vi.fn();
      const deps = makeDeps({ onStage });

      const result = await calibrateFromScrape({ ...IG_INPUT, handle: raw }, deps);

      expect(result).toEqual({
        error: "scrape_failed",
        message: "[apify:not_found_or_private] not an Instagram handle",
      });
      expect(deps.scrapeBundle).not.toHaveBeenCalled();
      expect(deps.scrapeNiche).not.toHaveBeenCalled();
      expect(deps.enrich).not.toHaveBeenCalled();
      expect(onStage).not.toHaveBeenCalled();
    });
  }

  // With no handle the only path left is the niche search — TikTok's discover actor — which would
  // build an "Instagram" audience from strangers' TikToks. Refused before any spend, as base did.
  it("refuses an Instagram build with NO handle as platform_unsupported WITHOUT any spend", async () => {
    const onStage = vi.fn();
    const deps = makeDeps({ onStage });

    const result = await calibrateFromScrape(
      { ...IG_INPUT, handle: undefined, type: "target", description: "small business productivity tools" },
      deps,
    );

    expect(result).toEqual({
      error: "platform_unsupported",
      message:
        "An Instagram audience is read from an Instagram handle. Add the handle, or describe the audience instead.",
    });
    expect(deps.scrapeNiche).not.toHaveBeenCalled();
    expect(deps.scrapeBundle).not.toHaveBeenCalled();
    expect(deps.enrich).not.toHaveBeenCalled();
    expect(onStage).not.toHaveBeenCalled();
  });

  it("leaves a TikTok handle exactly as given — today's handling", async () => {
    const deps = makeDeps();
    await calibrateFromScrape({ ...BASE_INPUT, handle: "@TestCreator" }, deps);
    expect(deps.scrapeBundle).toHaveBeenCalledWith("@TestCreator", undefined, undefined, { platform: "tiktok" });
  });
});

describe("calibrateFromScrape — onEvidence (the ~2min wait shows the account it read)", () => {
  it("reports the scraped account + its covers as soon as the scrape returns", async () => {
    const onEvidence = vi.fn();
    const deps = makeDeps({ onEvidence });
    await calibrateFromScrape(BASE_INPUT, deps);

    expect(onEvidence).toHaveBeenCalledTimes(1);
    const evidence = onEvidence.mock.calls[0]![0];
    expect(evidence.handle).toBeTruthy();
    expect(evidence.followerCount).toBe(50_000);
    expect(evidence.videos).toHaveLength(15);
  });

  it("fires BEFORE enrichment — it is proof during the wait, not a result of it", async () => {
    const order: string[] = [];
    const deps = makeDeps({
      onEvidence: vi.fn(() => order.push("evidence")),
      enrich: vi.fn(async () => {
        order.push("enrich");
        return makeSignature();
      }),
    });
    await calibrateFromScrape(BASE_INPUT, deps);

    // The whole point: the account is on screen while the ~2min enrichment is still running.
    expect(order).toEqual(["evidence", "enrich"]);
  });

  it("reports NO evidence on the niche fallback — that profile is synthetic", async () => {
    // A thin account falls back to a niche search and SYNTHESISES a profile. Showing that as
    // "the account we read" would put a face on the screen that we never scraped.
    const onEvidence = vi.fn();
    const deps = makeDeps({
      // Thin = NO follower tier AND too few videos (isThin) → the niche fallback path.
      scrapeBundle: vi.fn(async () => makeBundle(0, THIN_MIN_VIDEOS - 1)),
      scrapeNiche: vi.fn(async () => makeVideos(20)),
      onEvidence,
    });
    const result = await calibrateFromScrape(BASE_INPUT, deps);

    expect("audience" in result || "fallback" in result).toBe(true);
    expect(onEvidence).not.toHaveBeenCalled();
  });

  it("carries the profile's heart + video counts — the reveal figures come from the scrape", async () => {
    const onEvidence = vi.fn();
    const deps = makeDeps({ onEvidence });
    await calibrateFromScrape(BASE_INPUT, deps);

    const evidence = onEvidence.mock.calls[0]![0];
    expect(evidence.heartCount).toBe(100_000);
    expect(evidence.videoCount).toBe(50);
  });
});

describe("calibrateFromScrape — onBundle (one scrape feeds persistence too)", () => {
  it("hands the RAW scraped bundle to the caller on the real-scrape path", async () => {
    // P4 one-scrape: the route persists account_posts from the SAME bundle the
    // calibration read — not a second Apify run. onBundle is that seam.
    const onBundle = vi.fn();
    const deps = makeDeps({ onBundle });
    await calibrateFromScrape(BASE_INPUT, deps);

    expect(onBundle).toHaveBeenCalledTimes(1);
    const bundle = onBundle.mock.calls[0]![0];
    expect(bundle.videos).toHaveLength(15);
    expect(bundle.profile.followerCount).toBe(50_000);
  });

  it("fires NO bundle on the niche fallback — those videos are not the account's", async () => {
    // Niche-search videos belong to strangers; persisting them as the creator's own
    // account_posts would fabricate an archive.
    const onBundle = vi.fn();
    const deps = makeDeps({
      scrapeBundle: vi.fn(async () => makeBundle(0, THIN_MIN_VIDEOS - 1)),
      scrapeNiche: vi.fn(async () => makeVideos(20)),
      onBundle,
    });
    await calibrateFromScrape(BASE_INPUT, deps);

    expect(onBundle).not.toHaveBeenCalled();
  });
});

describe("calibrateFromScrape — the reveal draws no rate a platform does not publish", () => {
  it("Instagram: top reels by likes + comments per view; saveRate and shareRate null", async () => {
    const result = await calibrateFromScrape(IG_INPUT, makeDeps({ scrapeBundle: vi.fn(async () => makeIgBundle(50_000, 11)) }));
    const { reveal } = result as { reveal: RevealData };

    expect(reveal.posts.map((p) => p.caption)).toEqual(["Reel 0", "Reel 1", "Reel 2", "Reel 3", "Reel 4", "Reel 5"]);
    expect(reveal.posts[0]).toEqual({ plays: 10_000, saveRate: null, shareRate: null, caption: "Reel 0" });
    expect(reveal.posts.every((p) => p.saveRate === null && p.shareRate === null)).toBe(true);
  });

  it("Instagram: the ranking is by likes + comments per view, not the order the scrape returned", async () => {
    // makeIgBundle lists Reel 0 (most liked) first, so a tie-at-0 stable sort would pass the test above.
    const reversed = { ...makeIgBundle(50_000, 11), videos: makeIgVideos(11).reverse() };
    const result = await calibrateFromScrape(IG_INPUT, makeDeps({ scrapeBundle: vi.fn(async () => reversed) }));
    const { reveal } = result as { reveal: RevealData };

    expect(reveal.posts.map((p) => p.caption)).toEqual(["Reel 0", "Reel 1", "Reel 2", "Reel 3", "Reel 4", "Reel 5"]);
  });

  it("TikTok: unchanged — the top post by (saves + shares) per view, with both rates", async () => {
    const result = await calibrateFromScrape(BASE_INPUT, makeDeps());
    const { reveal } = result as { reveal: RevealData };
    // makeVideos(15): vid_14 has views 2400, saves 17, shares 19 → 0.71% / 0.79%.
    expect(reveal.posts[0]).toEqual({ plays: 2400, saveRate: 0.71, shareRate: 0.79, caption: "Video caption 14 #content #creator" });
  });
});

/**
 * §P BUILD step 4 — Calibration pipeline (real AudienceSignature).
 *
 * Turns a handle (Personal) or description/reference (Target) into a persisted, REAL
 * audience: ONE profile bundle (TikTok's profile scraper, or Instagram's profile + reel actors) → enrichment → frozen
 * `AudienceSignature` on the row (§P.1 bake-once). Replaces the old constant
 * `deriveAudienceProfile` + static `repaintPersonas` weight bias (F1 / P-5: reality first).
 *
 * Paths (§P.4):
 *   - Personal: scrape own account; if thin → niche fallback (NOT a dead-end to General).
 *   - Target:   profile-first (scrape the named/reference handle) → else niche search.
 *
 * Honesty spine (D-06): scrape error → { error:'scrape_failed' }; only when BOTH the
 * account AND the niche fallback are too thin → { fallback:'general', reason:'thin' }.
 * Never fabricates an audience from nothing.
 *
 * Determinism (P.7): enrichment runs temp 0 + seed once; the output is frozen on the row.
 * General/presets never reach this module → regression gate free by construction (D-17).
 *
 * Back-compat: the row's legacy `profile` + `personas` (CalibratedPersona[]) + 4 weight
 * cols are ALSO populated (mapped from the signature) so existing consumers keep working;
 * the new `signature` + `creator_persona` columns are the source of truth going forward.
 *
 * Exports: THIN_MIN_VIDEOS, calibrateFromScrape
 */

import { ApifyScrapingProvider } from "@/lib/scraping/apify-provider";
import { normalizeHandle } from "@/lib/schemas/competitor";
import type { ProfileData, VideoData, ProfileBundle, ScrapePartial } from "@/lib/scraping/types";
import { parseHandle, type VideoPlatform } from "@/lib/platform/video-link";
import { getFollowerTier } from "@/lib/engine/corpus/follower-tier";
import {
  engagementScore,
  enrichSignature,
  type EnrichInput,
  type EnrichDeps,
  type EnrichStage,
} from "./enrich-signature";
import type {
  Audience,
  AudienceProfile,
  AudienceType,
  AudiencePlatform,
  AudienceSignature,
  CalibratedPersona,
  GoalIntent,
  Disposition,
} from "./audience-types";

// ─── Thin-data gate constant ──────────────────────────────────────────────────

/**
 * Minimum number of scraped videos required to enrich honestly. Both the account AND
 * the niche fallback must fall below this (with no follower tier) before we degrade to
 * General — otherwise we niche-fallback rather than dead-end (§P.4).
 */
export const THIN_MIN_VIDEOS = 10;

// ─── Signature → legacy back-compat mappers ──────────────────────────────────────

/** Map the signature's reactors → legacy CalibratedPersona[] (repaint = reaction_frame). */
function personasFromSignature(sig: AudienceSignature): CalibratedPersona[] {
  return sig.audience.personas.map((p) => ({
    archetype: p.archetype,
    repaint: p.reaction_frame,
    temperature: p.temperature,
    disposition: p.disposition,
    share: p.share,
    // v2: seed the presentation label from the generator's custom display_name so the ambient
    // audience shows "The Archive Builder" not "Saver". Presentation-only (engine never reads
    // label); a later manual rename (AUD-EDIT-01) still overrides. Absent on legacy → falls back.
    ...(p.display_name ? { label: p.display_name } : {}),
  }));
}

/** Map the signature → legacy AudienceProfile (real temperature_mix + top dispositions). */
function profileFromSignature(sig: AudienceSignature): AudienceProfile {
  const byDisposition: Partial<Record<Disposition, number>> = {};
  for (const p of sig.audience.personas) {
    byDisposition[p.disposition] = (byDisposition[p.disposition] ?? 0) + p.share;
  }
  const top_dispositions = (Object.entries(byDisposition) as [Disposition, number][])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([d]) => d);

  return {
    temperature_mix: sig.audience.temperature_mix,
    top_dispositions,
    follower_tier: sig.audience.follower_tier,
  };
}

// ─── Input / result types ────────────────────────────────────────────────────────

export interface CalibrationInput {
  /** @handle — required for Personal; optional reference profile for Target. */
  handle?: string;
  type: AudienceType;
  platform: AudiencePlatform;
  goalIntent: GoalIntent;
  name: string;
  description?: string;
  /**
   * false: a thin account with a handle is the thin fallback, with no niche search standing in for it. The funnel
   * (spec 2026-12-07 handle-first, §3) treats a thin own account as unreadable, and a niche-built audience would
   * spend the visitor's one free build on strangers' videos. Default true (today's /audience/new).
   */
  nicheFallback?: boolean;
}

/**
 * The phases of a calibration, announced as each one BEGINS.
 *
 * WHY: the caller (the SSE route) awaits ONE opaque promise covering scrape + omni-watch +
 * synthesis, so it cannot see the boundaries from outside. It used to guess: it sent "Reading
 * your followers…", awaited the whole pipeline, and only THEN sent "Building your audience
 * profile…" — right before the DB write. Live (@zachking, 2026-07-14) that meant the user read
 * "Reading your followers…" for 126 SECONDS while the app was actually watching videos and
 * synthesizing, then "Building your audience profile…" flashed for 1s while a row was saved.
 * The staged SSE exists precisely so a 1-3 min run is never opaque (Pitfall 4) — so the stages
 * have to come from the code that can actually see them. This is that seam.
 */
export type CalibrationStage = "scraping" | EnrichStage;

/** Injection points for tests — defaults wire to the real Apify + enrichment stack. */
export interface CalibrationDeps {
  /** One profile bundle, read on `opts.platform` (TikTok's profile scraper, or Instagram's profile + reel actors). */
  scrapeBundle?: (
    handle: string,
    limit?: number,
    onPartial?: ScrapePartial,
    opts?: { platform: VideoPlatform },
  ) => Promise<ProfileBundle>;
  scrapeNiche?: (query: string, limit?: number) => Promise<VideoData[]>;
  enrich?: (input: EnrichInput, deps?: EnrichDeps) => Promise<AudienceSignature>;
  /** Progress reporter. Threaded into enrichment so its two phases report themselves. */
  onStage?: (stage: CalibrationStage) => void;
  /**
   * Evidence reporter — fires the moment the scrape returns, with the account we actually pulled
   * and the posts we are about to watch.
   *
   * Calibration takes ~2 minutes and used to show a single line of text for all of it, even
   * though within seconds it is holding the creator's avatar, follower count and every video
   * cover. Those are the strongest proof that the work is real, so they go to the client the
   * instant they exist. Purely additive: an absent callback changes nothing.
   */
  onEvidence?: (evidence: CalibrationEvidence) => void;
  /**
   * Raw-bundle reporter — fires with the scraped ProfileBundle on the real-scrape branch only
   * (never the niche fallback: those videos belong to strangers, not the account). The P4
   * one-scrape seam: the caller persists account_posts / snapshots from the SAME bundle the
   * calibration read instead of running a second Apify scrape. Purely additive.
   */
  onBundle?: (bundle: ProfileBundle) => void;
}

/** What the scrape actually pulled — shown during the wait, not just used and hidden. */
// `ScrapePartial` (the bundle's onPartial) has one definition since 2026-12-07: @/lib/scraping/types.
export type { ScrapePartial } from "@/lib/scraping/types";

export interface CalibrationEvidence {
  handle: string;
  displayName: string;
  avatarUrl: string;
  followerCount: number;
  /** Account-level total likes (TikTok heart count) — the reveal's Likes figure. */
  heartCount: number;
  /** The account's total posted videos (profile-level, not the scraped window). */
  videoCount: number;
  /**
   * The platform's verified badge, straight off the scraped profile.
   *
   * Optional because a pre-2026-08-05 payload has no such field, and because the honest
   * rendering of "we don't know" is identical to the rendering of "not verified" — no tick.
   * Never inferred from follower count.
   */
  verified?: boolean;
  /** The posts we are about to watch, newest-first as the scraper returned them. */
  videos: { coverUrl: string | null; views: number }[];
}

export interface CalibrationFallback {
  fallback: "general";
  reason: "thin";
}
export interface CalibrationError {
  /**
   * `scrape_failed`        — Apify/network failure. The handle may be wrong; retry is sensible.
   * `synthesis_failed`     — the scrape SUCCEEDED and the model step did not. The handle is fine
   *                          and re-entering it changes nothing, so the copy must not ask for it
   *                          — every retry re-runs a paid Apify scrape we already paid for once.
   * `platform_unsupported` — the requested platform CANNOT be calibrated (see PLATFORM guard in
   *                          calibrateFromScrape). Retrying changes nothing; the copy must not
   *                          tell the user to "check the handle" — the handle is fine.
   */
  error: "scrape_failed" | "synthesis_failed" | "platform_unsupported";
  message?: string;
}
/**
 * Lightweight "it's real" reveal payload (§P.5) — the actual scraped account + its top
 * posts by engagement, shown on the reveal screen as proof. Derived from the scrape; never
 * fabricated. Empty `posts` on the niche/target-no-handle path (no single account).
 */
export interface RevealData {
  profile: {
    handle: string;
    displayName: string;
    bio: string;
    avatarUrl: string;
    verified: boolean;
    followerCount: number;
    heartCount: number;
    videoCount: number;
  };
  /** saveRate / shareRate: null where the platform publishes no saves or shares (Instagram), never drawn as 0%. */
  posts: Array<{ plays: number; saveRate: number | null; shareRate: number | null; caption: string }>;
}

export interface CalibrationSuccess {
  audience: Omit<Audience, "id" | "created_at" | "updated_at">;
  /** Reveal showcase (§P.5) — present on the account-scrape path; posts empty for niche. */
  reveal?: RevealData;
}
export type CalibrationResult =
  | CalibrationSuccess
  | CalibrationFallback
  | CalibrationError;

// ─── Helpers ───────────────────────────────────────────────────────────────────

/** A bundle is "thin" when there's no follower tier AND too few videos to read. */
function isThin(profile: ProfileData, videos: VideoData[]): boolean {
  return getFollowerTier(profile.followerCount) === null && videos.length < THIN_MIN_VIDEOS;
}

/** Derive a niche search query from hashtags → bio → name (for the fallback path). */
function nicheQuery(profile: ProfileData, videos: VideoData[], name: string, description?: string): string {
  const tags = [...new Set(videos.flatMap((v) => v.hashtags))].filter(Boolean).slice(0, 3);
  if (tags.length) return tags.join(" ");
  const text = (description ?? profile.bio ?? name).trim();
  return text.split(/\s+/).slice(0, 5).join(" ");
}

/** A synthetic profile for niche/target paths that have no single scraped account. */
function syntheticProfile(name: string, handle: string | undefined, description: string | undefined, videos: VideoData[]): ProfileData {
  return {
    handle: handle ?? normalizeHandle(name),
    displayName: name,
    bio: description ?? "",
    avatarUrl: "",
    verified: false,
    followerCount: 0,
    followingCount: 0,
    heartCount: 0,
    videoCount: videos.length,
  };
}

// ─── Main calibration ──────────────────────────────────────────────────────────

/**
 * Calibrate an audience into a real, signature-backed Audience object (no id — caller
 * persists via createAudience). Never throws — all failures are typed returns.
 */
export async function calibrateFromScrape(
  input: CalibrationInput,
  deps: CalibrationDeps = {},
): Promise<CalibrationResult> {
  const { handle, type, platform, goalIntent, name, description } = input;

  const scrapeBundle =
    deps.scrapeBundle ??
    ((h: string, limit?: number, onPartial?: ScrapePartial, opts?: { platform: VideoPlatform }) =>
      new ApifyScrapingProvider().scrapeProfileBundle(h, limit, onPartial, opts));
  const scrapeNiche =
    deps.scrapeNiche ?? ((q: string, limit?: number) => new ApifyScrapingProvider().scrapeVideos(q, limit ?? 20, "search"));
  const enrich = deps.enrich ?? enrichSignature;
  const onStage = deps.onStage;
  const onEvidence = deps.onEvidence;
  const onBundle = deps.onBundle;

  // ── PLATFORM guard — YouTube has no post scraper ───────────────────────────────────────
  //
  // Live, before the first guard (2026-07-14): calibrating @zachking with platform:"instagram" ran the
  // TikTok scraper and returned a full audience labelled Instagram, built from TikTok's numbers. A handle
  // is NOT one identity across platforms (@foo on Instagram and @foo on TikTok are usually different
  // people), so that built a stranger's audience and called it the user's own.
  //
  // Instagram now has its own reel scraper (`scrapeInstagramBundle`, spec 2026-12-07 §1.2) and the
  // platform is passed to the scrape below, so the account read is the account named. YouTube still has
  // a profile actor only (no videos), and enrichment needs videos: refuse it — an honest "not yet" beats
  // a confident fabrication. Its words are the spec's (§2-A): the old "only … from a TikTok account" stops being
  // true. `custom` stays allowed: it is the DESCRIBED path, which claims no platform provenance; a handle given
  // with it is read on TikTok.
  if (platform === "youtube") {
    return {
      error: "platform_unsupported",
      message: "YouTube can't be read into an audience yet.",
    };
  }
  const scrapePlatform: VideoPlatform = platform === "instagram" ? "instagram" : "tiktok";

  // With no handle the only path left is the niche search, TikTok's discover actor: it would build an
  // "Instagram" audience from strangers' TikToks. Refused before any spend, as the TikTok-only guard did.
  if (scrapePlatform === "instagram" && !handle) {
    return {
      error: "platform_unsupported",
      message: "An Instagram audience is read from an Instagram handle. Add the handle, or describe the audience instead.",
    };
  }

  // ── The Instagram account name, before any spend ──────────────────────────────────────
  // The reel actor takes any string, and a pasted link would reach its single-reel mode. So `@name`,
  // `name` and `instagram.com/name` all become `name`; anything else (a reel link, a TikTok profile, text
  // that is no handle) is refused here, unscraped. The tag lets the route say "check the handle": the
  // fault is in what was typed, not ours. A TikTok handle is passed on exactly as given, as before.
  const igRef = scrapePlatform === "instagram" && handle ? parseHandle(handle, "instagram") : undefined;
  if (igRef === null || (igRef && igRef.platform !== "instagram")) {
    return { error: "scrape_failed", message: "[apify:not_found_or_private] not an Instagram handle" };
  }
  const accountHandle = igRef ? igRef.handle : handle;

  // Every path below starts by hitting Apify — including the niche fallback's second call.
  onStage?.("scraping");

  // Resolved by the path below into { profile, videos, subCoverage, source, scrapedHandle }.
  let profile: ProfileData;
  let videos: VideoData[];
  let subCoverage: string;
  let source: "scrape" | "niche";
  let scrapedHandle: string | undefined;

  try {
    // ── Profile-first: Personal always, Target when a reference handle is given ──
    if (accountHandle) {
      // ── Show the account WHILE it is being read ──────────────────────────────────────────
      // The scrape is a single Apify run producing the profile and the posts together, and it
      // takes ~78s. Waiting for it meant the longest screen in onboarding sat empty for its
      // first minute and then filled all at once. `onPartial` fires as the run's dataset
      // fills — same run, no extra spend — so the avatar lands within seconds of the crawler
      // reaching the account, and the covers appear as they are actually read.
      //
      // Guarded on `onEvidence`: with no listener there is nothing to show, and polling would
      // be pure cost for no benefit — so the blocking `.call()` path stays in use.
      const emitPartial: ScrapePartial | undefined = onEvidence
        ? ({ profile: p, videos: vs }) => {
            if (!p) return;
            onEvidence({
              handle: p.handle || accountHandle,
              displayName: p.displayName,
              avatarUrl: p.avatarUrl,
              followerCount: p.followerCount,
              heartCount: p.heartCount,
              videoCount: p.videoCount,
              verified: p.verified,
              videos: vs.map((v) => ({ coverUrl: v.coverUrl ?? null, views: v.views })),
            });
          }
        : undefined;

      const bundle = await scrapeBundle(accountHandle, undefined, emitPartial, { platform: scrapePlatform });

      if (isThin(bundle.profile, bundle.videos)) {
        if (input.nicheFallback === false) return { fallback: "general", reason: "thin" };
        // The niche search is TikTok's discover actor: for an Instagram account it would build from
        // strangers' TikToks under an Instagram label. A thin Instagram account is told so, as a TikTok
        // account is when its niche is thin too (spec 2026-12-07 §2-A).
        if (scrapePlatform === "instagram") return { fallback: "general", reason: "thin" };
        // Thin account → niche fallback (§P.4 — never dead-end to General yet).
        const query = nicheQuery(bundle.profile, bundle.videos, name, description);
        const nicheVideos = query ? await scrapeNiche(query) : [];
        if (nicheVideos.length < THIN_MIN_VIDEOS) {
          return { fallback: "general", reason: "thin" }; // both too thin → honest General
        }
        profile = syntheticProfile(name, accountHandle, description, nicheVideos);
        videos = nicheVideos;
        subCoverage = "0/0";
        source = "niche";
        scrapedHandle = accountHandle;
      } else {
        profile = bundle.profile;
        videos = bundle.videos;
        subCoverage = bundle.subCoverage;
        source = "scrape";
        scrapedHandle = bundle.profile.handle || accountHandle;

        // The account is real and in hand — show it, ~2 minutes before the audience it produces.
        // Only on the real-scrape branch: the niche fallback builds a SYNTHETIC profile (no real
        // account was found), and showing that as "the account we read" would be a lie.
        onEvidence?.({
          handle: scrapedHandle,
          displayName: bundle.profile.displayName,
          avatarUrl: bundle.profile.avatarUrl,
          followerCount: bundle.profile.followerCount,
          heartCount: bundle.profile.heartCount,
          videoCount: bundle.profile.videoCount,
          verified: bundle.profile.verified,
          videos: bundle.videos.map((v) => ({
            coverUrl: v.coverUrl ?? null,
            views: v.views,
          })),
        });
        // Same branch, same honesty rule: the raw bundle goes to the caller so persistence
        // (account_posts, snapshots) reads the ONE scrape instead of running another.
        onBundle?.(bundle);
      }
    } else {
      // ── Target with no reference handle → niche search from the description ──
      const query = nicheQuery(
        { bio: description ?? "" } as ProfileData,
        [],
        name,
        description,
      );
      const nicheVideos = query ? await scrapeNiche(query) : [];
      if (nicheVideos.length < THIN_MIN_VIDEOS) {
        return { fallback: "general", reason: "thin" };
      }
      profile = syntheticProfile(name, undefined, description, nicheVideos);
      videos = nicheVideos;
      subCoverage = "0/0";
      source = "niche";
    }
  } catch (err) {
    return {
      error: "scrape_failed",
      message: err instanceof Error ? err.message : "scrape failed",
    };
  }

  // ── Enrich → frozen signature (one-time, temp 0 + seed) ────────────────────────
  let signature: AudienceSignature;
  try {
    signature = await enrich(
      {
        handle: scrapedHandle ?? normalizeHandle(name),
        profile,
        videos,
        subCoverage,
        goalIntent,
        platform: scrapePlatform,
      },
      // Thread the reporter in — enrichment owns the watch/synthesize boundary. This arg was
      // simply never passed before, so those two phases could not report themselves at all.
      { onStage },
    );
  } catch (err) {
    // NOT `scrape_failed`. Everything above this line succeeded — the account was read and the
    // posts are in hand; what failed is our own model step. Reporting it as a scrape failure
    // produced "Calibration failed. Check the handle and try again." for a public handle we had
    // just finished reading (observed live 2026-08-04, twice in five runs), which sends the
    // creator to re-enter a correct handle and pay for the scrape a second time.
    return {
      error: "synthesis_failed",
      message: err instanceof Error ? err.message : "enrichment failed",
    };
  }

  // ── Reveal payload (§P.5) — the real account + its top posts by engagement ────────
  // Ranked as the watch ranks them (`engagementScore`). A rate the platform does not publish (Instagram's
  // saves and shares) is null, never drawn as 0%.
  const rate = (n: number | null, plays: number) => (n === null ? null : Number(((n / plays) * 100).toFixed(2)));
  const topPosts = [...videos]
    .sort((a, b) => engagementScore(b) - engagementScore(a))
    .slice(0, 6)
    .map((v) => {
      const plays = v.views > 0 ? v.views : 1;
      return {
        plays: v.views,
        saveRate: rate(v.saves, plays),
        shareRate: rate(v.shares, plays),
        caption: v.caption,
      };
    });
  const reveal: RevealData = {
    profile: {
      handle: profile.handle,
      displayName: profile.displayName,
      bio: profile.bio,
      avatarUrl: profile.avatarUrl,
      verified: profile.verified,
      followerCount: profile.followerCount,
      heartCount: profile.heartCount,
      videoCount: profile.videoCount,
    },
    posts: source === "scrape" ? topPosts : [], // niche has no single account to show
  };

  // ── Reality-first weights (P-5): the DERIVED mix becomes the row's 4 weight cols ──
  const persona_weights = signature.audience.persona_weights;

  const audience: Omit<Audience, "id" | "created_at" | "updated_at"> = {
    user_id: "", // injected by the route from the session (CR-01)
    name,
    type,
    platform,
    mode: "socials", // PITFALL 1: a scrape-derived, non-general audience runs the Socials pack.
    goal_label: description ?? null,
    goal_intent: goalIntent,
    is_general: false,
    is_preset: false,
    persona_weights,
    personas: personasFromSignature(signature), // legacy back-compat
    profile: profileFromSignature(signature), // legacy back-compat
    creator_persona: signature.creator_persona,
    signature,
    calibration: {
      source: source === "scrape" ? "scrape" : "description",
      handle: scrapedHandle,
      scraped_at: signature.provenance.scraped_at,
      thin: false,
    },
  };

  return { audience, reveal };
}

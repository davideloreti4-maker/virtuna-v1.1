/**
 * grounding/orchestrator.ts — the gather-and-extract pipeline (§11f build step 1).
 *
 * Productizes the spike loop into a real subsystem call, adding the durable per-account
 * receipt (finding #2) and the §13 cache write:
 *
 *   scrape 30 (search) → cheap select (result-set-median) → follower_count per survivor
 *   (inline on the search result; a profile run only where it is missing) → durable receipt
 *   (views÷followers) + §12 ≥3× gate → extract teardowns (Qwen) → cache-write the rows that
 *   meet the library bar (outlier_teardowns) → RetrievedExample[]
 *
 * `platform: "instagram"` (find_videos only; gather-for-run scrapes TikTok alone) runs the same steps
 * on Instagram's own search (`instagramProvider` below).
 *
 * The RetrievedExample[] output is what feeds generation via the one additive
 * assembler.corpus field (§11f step 2). Honesty spine: an example is emitted ONLY for
 * a usable teardown of a real scraped outlier — never fabricated.
 *
 * MVP SCOPE (each an explicit, separable follow-on — NOT silently dropped):
 *  - Query expansion (§11c stage 1) is UPSTREAM — this takes the search query directly.
 *  - Audience-aware prune (§11c stage 2) is DEFERRED → fitLabel is a pre-prune
 *    placeholder ('adjacent'), not the real niche×audience label.
 *  - Embeddings land at cache-write (embedder.ts, DashScope text-embedding-v3 768d —
 *    not gemini), degrade-to-NULL on failure. Reading the cache back is retrieve.ts;
 *    gather-for-run tries it BEFORE calling this scrape pipeline.
 *
 * Runs against prod only after the §13 migration is applied (the upsert targets the new
 * tables). tsc-clean today; live-verified the spike way post-apply.
 */

import { randomUUID } from "node:crypto";
import { ApifyScrapingProvider } from "@/lib/scraping/apify-provider";
import { ApifyRunError } from "@/lib/scraping/apify-errors";
import { readInstagramProfile, searchInstagramReels } from "@/lib/scraping/instagram";
import type { ScrapingProvider, VideoData } from "@/lib/scraping/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RankedOutlier } from "@/lib/discover/outlier-compute";
import { roleModel } from "@/lib/engine/qwen/roles";
import { getCorpusClient, upsertOutlierTeardown } from "./corpus";
import { buildTeardownEmbeddingText, embedTexts } from "./embedder";
import { selectCandidates, accountMultiplier, passesOutlierGate, meetsLibraryBar } from "./outlier-gate";
import { buildVideoEvidence, evidenceMetric, type RunEvidence } from "@/lib/tools/evidence";
import { formatCount } from "@/lib/account-metrics/account-metrics";
import { extractTeardowns, isUsableTeardown, type ExtractionInput } from "./extract";
import {
  FACET_VOCAB_VERSION,
  type Teardown,
  type RetrievedExample,
  type FitLabel,
  type SourcePool,
} from "./types";

/** Scraped-pool trust (curated > competitor > scraped — §13). */
/**
 * How long the best-effort follower lookup may hold a grounded run.
 *
 * A healthy clockworks profile scrape returned in ~15s (the comment at step 3 budgeted "~15s"), so
 * 25s clears the working case with headroom while cutting the broken case from 90-130s. It is a
 * ceiling on the WAIT, never on the result: whatever has not arrived by then degrades to the cheap
 * metric, which step 4's gate already accepts.
 */
const PROFILE_ENRICH_TIMEOUT_MS = 25_000;

/**
 * Resolve `p`, or `null` if it takes longer than `ms`.
 *
 * Deliberately resolves rather than rejects: the caller's `catch` already means "no follower count"
 * and a timeout means exactly the same thing, so raising would only invite the two identical
 * outcomes to drift apart. The underlying request is left running — there is nothing to cancel
 * through the Apify client here, and it holds no lock; it simply stops being waited on.
 */
function withDeadline<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    p,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms).unref?.()),
  ]);
}

const TRUST_SCRAPED = 0.6;
/** Pre-prune placeholder fit (real §11c label lands with the audience-prune stage). */
const DEFAULT_FIT: FitLabel = "adjacent";

// ─── Small pure helpers ──────────────────────────────────────────────────────
/** Bare, lowercased @handle parsed from a TikTok video URL (always present; `VideoData.author` is not). */
export function handleFromUrl(url: string | null | undefined): string | null {
  const m = /@([A-Za-z0-9._]+)/.exec(url ?? "");
  return m?.[1] ? m[1].toLowerCase() : null;
}

/**
 * The author's handle, lower case. TikTok: from the link, as always. Instagram: the item's owner (`remapInstagramReel`),
 * since a reel link (`/reel/{code}/`) names no account.
 */
function handleOf(v: VideoData, platform: string): string | null {
  return platform === "instagram" ? (v.author?.handle?.toLowerCase() ?? null) : handleFromUrl(v.videoUrl);
}

/** (likes + comments + shares) / views — the shipped engagement_rate definition. */
function engagementRate(v: VideoData): number | null {
  if (!v.views || v.views <= 0) return null;
  return (v.likes + v.comments + (v.shares ?? 0)) / v.views;
}

/** Parse the opening line from a WEBVTT native-subtitle URL (Option A). null on any miss. */
async function fetchOpening(subtitleUrl?: string): Promise<string | null> {
  if (!subtitleUrl) return null;
  try {
    const res = await fetch(subtitleUrl);
    if (!res.ok) return null;
    const vtt = await res.text();
    const lines = vtt
      .split(/\r?\n/)
      .filter((l) => l.trim() && !/^WEBVTT/i.test(l) && !/-->/.test(l) && !/^\d+$/.test(l.trim()));
    const opening = lines.slice(0, 6).join(" ").replace(/\s+/g, " ").trim();
    return opening ? opening.slice(0, 240) : null;
  } catch {
    return null;
  }
}

// ─── Pure mapper (unit-testable without network) ─────────────────────────────
/** Assemble the generation-facing example from a torn-down survivor + its receipt. */
export function toRetrievedExample(args: {
  teardownId: string;
  platform: string;
  ranked: RankedOutlier;
  teardown: Teardown;
  multiplier: number | null;
  baselineLabel: string | null;
  fitLabel: FitLabel;
  sourcePool: SourcePool;
  trustWeight: number;
}): RetrievedExample {
  const { teardownId, platform, ranked, teardown, multiplier, baselineLabel, fitLabel, sourcePool, trustWeight } = args;
  return {
    teardownId,
    handle: handleOf(ranked, platform),
    videoUrl: ranked.videoUrl,
    coverUrl: ranked.coverUrl ?? null,
    platform,
    multiplier,
    views: ranked.views,
    baselineLabel,
    fitLabel,
    hookArchetype: teardown.hookArchetype,
    format: teardown.format,
    visualSetting: teardown.visualHook,
    editingStyle: teardown.editingStyle,
    // The scrape path has no niche classification — that is a corpus-side backfill, not an extraction.
    niche: null,
    spokenHook: teardown.spokenHook,
    hookTemplate: teardown.hookTemplate,
    template: teardown.template,
    idea: teardown.idea,
    whyItWorks: teardown.whyItWorks,
    sourcePool,
    trustWeight,
    fromPersonal: false,
    // Freshly scraped — this row was never matched against a query, so there is no similarity to state.
    similarity: null,
    // No Sandcastles collections either: the technique taxonomy is a property of the CURATED library,
    // and a video we just pulled off Apify was never catalogued by a human. Empty = not catalogued.
    hookTechniques: [],
  };
}

// ─── The pipeline ────────────────────────────────────────────────────────────
export interface GatherInput {
  /** The topic-core search query (query expansion is upstream). */
  query: string;
  platform?: string;
  /** Creator niche slug — stored on the teardown facet (fit label is deferred). */
  niche?: string | null;
  /** Survivors to profile-scrape + tear down (§11c "take ~8"). */
  topN?: number;
  scrapeCount?: number;
  /**
   * Fires once the broad scrape has landed and the survivors are chosen — roughly halfway
   * through a ~25s call the creator explicitly paid 5 credits for, and which until now showed
   * one static spine row for its whole duration.
   *
   * This is deliberately the SELECTION boundary, not the scrape boundary: the raw scrape is 30
   * rows of which most are about to be discarded, and showing them would advertise material the
   * run then drops. The survivors are the posts we are actually going to tear down.
   *
   * The caller emits the FINAL, warrant-stamped evidence itself once extraction completes; this
   * is the mid-flight view and is replaced by it. Absent ⇒ nothing is built.
   */
  onEvidence?: (evidence: RunEvidence) => void;
}

/** What the pipeline needs from a scraper: the search and one account's profile (its follower count). */
export type GatherProvider = Pick<ScrapingProvider, "scrapeVideos" | "scrapeProfile">;

/**
 * Instagram's search for the pipeline: the subject as one hashtag (reels), and one profile run per survivor for its
 * follower count, since a reel carries no account counters. A run per account, in parallel as step 3 asks, never one
 * run for all: single-account runs took 4.6 to 14.5 s (eight measured), while one run for 5 accounts took 53 s (live
 * check 2026-12-10), past PROFILE_ENRICH_TIMEOUT_MS, so no follower count landed and nothing could reach the library.
 *
 * A profile run still going at PROFILE_ENRICH_TIMEOUT_MS is aborted, not left to run (and charge) to its own wait:
 * step 3 stops waiting then anyway. A timer, not `AbortSignal.timeout`, so a test's fake clock drives it.
 */
function instagramProvider(): GatherProvider {
  return {
    scrapeVideos: (query, limit) => searchInstagramReels(query, limit ?? 20),
    scrapeProfile: async (handle) => {
      const budget = new AbortController();
      const timer = setTimeout(
        () => budget.abort(new ApifyRunError("timed_out", `no Instagram profile within ${PROFILE_ENRICH_TIMEOUT_MS / 1_000}s`)),
        PROFILE_ENRICH_TIMEOUT_MS,
      );
      try {
        return await readInstagramProfile(handle, {}, budget.signal);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export interface GatherStats {
  scraped: number;
  selected: number;
  withFollowers: number;
  gated: number;
  usable: number;
}

export interface GatherResult {
  examples: RetrievedExample[];
  stats: GatherStats;
}

/**
 * Gather live outliers for `query`, tear down the survivors, cache them, and return the
 * generation-facing examples. Provider + supabase are injectable (default: real Apify +
 * service client). extractTeardowns may throw on a hard LLM failure → the caller degrades
 * to no-grounding (honesty spine).
 */
export async function gatherAndExtract(
  input: GatherInput,
  deps: { provider?: GatherProvider; supabase?: SupabaseClient } = {},
): Promise<GatherResult> {
  const platform = input.platform ?? "tiktok";
  const topN = input.topN ?? 6;
  const scrapeCount = input.scrapeCount ?? 30;
  const provider = deps.provider ?? (platform === "instagram" ? instagramProvider() : new ApifyScrapingProvider());
  const supabase = deps.supabase ?? getCorpusClient();

  const empty = (scraped: number): GatherResult => ({
    examples: [],
    stats: { scraped, selected: 0, withFollowers: 0, gated: 0, usable: 0 },
  });

  // 1. scrape (broad, topical) — 2. cheap selection ranking.
  const videos = await provider.scrapeVideos(input.query, scrapeCount, "search");
  if (videos.length === 0) return empty(0);
  const survivors = selectCandidates(videos, topN);
  if (survivors.length === 0) return empty(videos.length);

  // Halfway. Put the survivors on the glass before spending the next ~15s profile-scraping them.
  //
  // Numberless headline (owner's rule, 2026-08-05): a scrape volume is our plumbing, not the
  // creator's business. The FINAL payload the caller emits does carry a count — "Reading shape
  // from 5 proven videos" — because that one is a claim about the creative input the cards are
  // built from, which is the thing they paid for. (The verb was "Borrowing" until 2026-08-13; it
  // asserted an outcome before the cards existed — F-4. The COUNT was never the problem.)
  //
  // No multiplier here, deliberately: it is not computed until follower counts land, and the
  // outlier gate has not run. Views are measured now and claim nothing.
  if (input.onEvidence) {
    try {
      const evidence = buildVideoEvidence(
        () => "Checking these against their accounts",
        survivors.map((v) => ({
          handle: handleOf(v, platform),
          image: v.coverUrl ?? null,
          metric: evidenceMetric({ views: v.views, formatCount }),
          href: v.videoUrl ?? null,
        })),
      );
      if (evidence) input.onEvidence(evidence);
    } catch {
      // Showing the work must never be able to take the work down. Grounding is an enhancement.
    }
  }

  // 3. follower_count per survivor (best-effort, parallel — §14 survivors-only).
  //
  // INLINE FIRST. A search result already carries its author's follower count
  // (`VideoData.author.fans`, from clockworks `authorMeta.fans`), so the profile run below is a
  // fallback for the rows that came without one — it used to run for EVERY survivor, a paid
  // Apify run each, to fetch a number already in hand. 0 is the provider's "unknown" (it
  // zero-fills a missing count), never a real one.
  //
  // ⏱️ BOUNDED, because "best-effort" was only ever true about the RESULT, never about the wait.
  // Measured 2026-08-14: clockworks profile mode returns 0 items for every handle — including
  // @khaby.lame — while the actor still reports SUCCEEDED. It does not fail fast; it retries each
  // URL ~12 times ("Failed to parse TikTok response: Unexpected end of JSON input", 145 of them in
  // one run) and then hands back an empty dataset after 90-130s. The catch below already turned
  // that into `null` correctly, so the OUTPUT was never wrong — but the creator still waited two
  // minutes for a value the enrichment could not produce, on every grounded run.
  //
  // The gate at step 4 keeps rows whose follower count is unknown (`!g.durable`), so a timeout
  // costs exactly what the catch already cost: the durable multiplier degrades to the cheap
  // metric. That is the same honest fallback, reached sooner. (Such a row is used for this run
  // and not written to the shared library — step 6.)
  //
  // A timeout rather than a feature flag or a removal: the upstream break is transient by nature
  // (TikTok changed something and clockworks will chase it), so the call must resume paying off by
  // itself the moment it works again. Deleting it would need a second change to undo.
  const followers = await Promise.all(
    survivors.map(async (v) => {
      const inline = v.author?.fans;
      if (typeof inline === "number" && Number.isFinite(inline) && inline > 0) return inline;
      const handle = handleOf(v, platform);
      if (!handle) return null;
      try {
        const p = await withDeadline(provider.scrapeProfile(handle), PROFILE_ENRICH_TIMEOUT_MS);
        return p?.followerCount ?? null;
      } catch {
        return null; // honest fallback to the cheap metric below
      }
    }),
  );

  // 4. durable receipt + §12 gate: drop only when we KNOW followers AND it fails ≥3×.
  const gated = survivors
    .map((v, i) => ({ v, followerCount: followers[i], durable: accountMultiplier(v.views, followers[i]) }))
    .filter((g) => !g.durable || passesOutlierGate(g.durable.multiplier));
  const withFollowers = gated.filter((g) => g.durable).length;
  if (gated.length === 0) {
    return { examples: [], stats: { scraped: videos.length, selected: survivors.length, withFollowers: 0, gated: 0, usable: 0 } };
  }

  // 5. extract teardowns (one Qwen call). Openings from native subs where present (mostly Option B).
  const openings = await Promise.all(gated.map((g) => fetchOpening(g.v.subtitleUrl)));
  const inputs: ExtractionInput[] = gated.map((g, i) => ({
    caption: g.v.caption,
    hashtags: g.v.hashtags,
    opening: openings[i] ?? null,
    views: g.v.views,
    multiplier: g.v.multiplier,
    baselineLabel: g.durable?.baselineLabel ?? g.v.baselineLabel,
  }));
  const teardowns = await extractTeardowns(inputs);

  // 5b. embed the usable teardowns (§13 topical formula, ONE batched call).
  // Degrade-safe: an embed failure writes embedding NULL — never blocks the gather.
  const usableIdx = teardowns
    .map((t, i) => (t && isUsableTeardown(t) ? i : -1))
    .filter((i) => i >= 0);
  const embeddings = new Map<number, number[]>();
  try {
    const texts = usableIdx.map((i) =>
      buildTeardownEmbeddingText({
        caption: gated[i]!.v.caption,
        hashtags: gated[i]!.v.hashtags,
        spokenHook: teardowns[i]!.spokenHook,
        ideaAngle: teardowns[i]!.idea?.angle,
      }),
    );
    const embeddable = usableIdx.filter((_, k) => texts[k]!.length > 0);
    const vectors = await embedTexts(texts.filter((t) => t.length > 0));
    embeddable.forEach((idx, k) => embeddings.set(idx, vectors[k]!));
  } catch {
    // embedding is an enhancement, not a gate — rows stay retrievable by facet/recency
  }

  // 6. cache-write each usable teardown that meets the library bar + build the example.
  //
  // The gate at step 4 decides what THIS RUN may use, and it is lenient on purpose: a row whose
  // followers are unknown stays in. The shared library is a different promise — it is read by
  // every later run as proven material — so it takes only a row with a durable "vs followers"
  // receipt at ≥3× and enough views to mean something (`meetsLibraryBar`). Until 2026-12-06 every
  // row that reached this loop was written, including ones admitted on the within-set figure alone.
  const capturedAt = new Date().toISOString();
  const examples: RetrievedExample[] = [];
  for (let i = 0; i < gated.length; i++) {
    const t = teardowns[i];
    if (!t || !isUsableTeardown(t)) continue;
    const { v, followerCount, durable } = gated[i]!;
    const multiplier = durable?.multiplier ?? v.multiplier;
    const baselineLabel = durable?.baselineLabel ?? v.baselineLabel;

    // A row kept out of the library still needs an id for this run. A uuid, because readers
    // filter `id in (…)` on a uuid column (gather-for-run's beat-transcript read): it names no
    // row, so it matches nothing, where any other string would fail that whole read.
    const inLibrary = meetsLibraryBar(v.views, durable);
    const teardownId = !inLibrary ? randomUUID() : await upsertOutlierTeardown(supabase, {
      platform,
      platformVideoId: v.platformVideoId,
      videoUrl: v.videoUrl,
      coverUrl: v.coverUrl ?? null,
      creatorHandle: handleOf(v, platform),
      sourcePool: "scraped",
      trustWeight: TRUST_SCRAPED,
      views: v.views,
      followerCount,
      outlierMultiplier: multiplier,
      baselineLabel,
      engagementRate: engagementRate(v),
      postedAt: v.postedAt.toISOString(),
      proofCapturedAt: capturedAt,
      niche: input.niche ?? null,
      hookArchetype: t.hookArchetype,
      format: t.format,
      visualHook: t.visualHook,
      editingStyle: t.editingStyle,
      signatureSeries: t.signatureSeries,
      spokenHook: t.spokenHook,
      hookTemplate: t.hookTemplate,
      hookSource: t.hookSource,
      idea: t.idea,
      template: t.template,
      whyItWorks: t.whyItWorks,
      teardown: t.raw,
      caption: v.caption,
      hashtags: v.hashtags,
      embedding: embeddings.get(i) ?? null,
      extractionTier: t.hookSource === "native_transcript" ? "transcript" : "caption",
      extractionVersion: `v${FACET_VOCAB_VERSION}`,
      model: roleModel("grounding.extract"),
      status: "extracted",
    });

    examples.push(
      toRetrievedExample({
        teardownId,
        platform,
        ranked: v,
        teardown: t,
        multiplier,
        baselineLabel,
        fitLabel: DEFAULT_FIT,
        sourcePool: "scraped",
        trustWeight: TRUST_SCRAPED,
      }),
    );
  }

  return {
    examples,
    stats: { scraped: videos.length, selected: survivors.length, withFollowers, gated: gated.length, usable: examples.length },
  };
}

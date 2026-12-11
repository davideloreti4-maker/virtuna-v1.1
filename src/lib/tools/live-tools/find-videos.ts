// src/lib/tools/live-tools/find-videos.ts
/**
 * find_videos (spec 2026-12-10-router-askback-tools §5): proven videos on a subject, searched on TikTok or Instagram live.
 *
 * `check` (free, before the runner claims a cap slot): the subject must be 2 to 80 characters; `platform` is tiktok
 * (the default) or instagram, and on Instagram the subject must have a hashtag form (instagram.ts `hashtagOf`).
 *
 * `run` (a claimed slot): the gather pipeline (grounding/orchestrator.ts): the platform's search, the survivors' account
 * receipts, a teardown each, and the write of the rows that meet the library bar to `outlier_teardowns`, which the
 * pipeline does itself. Instagram searches the subject as one hashtag, 20 results (the free plan's first page, the
 * probed size, 2026-12-10). The rows are written with no niche: the asking creator's niche
 * says nothing about the videos a search on a subject turned up. Only rows 3x or more against the baseline they state
 * are returned (a row the pipeline kept with no follower count carries the within-search figure, which can be under
 * 1x). The model gets a compact list; the creator gets the
 * source card `search_corpus` draws (`corpusReferencesBlock`), so the numbers on screen are the rows', never the
 * model's, with no fit label: nothing measured these videos against the creator's audience.
 *
 * No Stop or deadline reaches the pipeline (it takes no signal): its runs end at their own waits (41 s measured).
 */
import { gatherAndExtract, type GatherInput, type GatherResult } from "@/lib/grounding/orchestrator";
import { MAX_PRINTABLE_MULTIPLIER, MIN_OUTLIER_MULTIPLIER } from "@/lib/grounding/outlier-gate";
import { spokenLine } from "@/lib/grounding/spoken-line";
import { apifyFailureKind } from "@/lib/scraping/apify-errors";
import { hashtagOf } from "@/lib/scraping/instagram";
import { createLogger } from "@/lib/logger";
import { corpusReferencesBlock, type CorpusReferencesBlock } from "@/lib/tools/blocks";
import type { LiveToolContext, LiveToolResult } from "@/lib/tools/live-tools";

const log = createLogger({ module: "tools.live-tools.find-videos" });

/** The pipeline, injectable for tests. Production uses the real one. */
export interface FindVideosDeps {
  gather?: (input: GatherInput) => Promise<GatherResult>;
}

const MIN_QUERY = 2;
const MAX_QUERY = 80;
/** Videos handed to the model; the card shows its own (fewer). */
const MAX_VIDEOS = 6;
/** Each text the model reads is at most this long. */
const MAX_TEXT = 200;
/** Results the search reads, per platform. Instagram: the free plan's first page (20 probed, 2026-12-10). */
const SCRAPE_COUNT = { tiktok: 30, instagram: 20 } as const;
type SearchPlatform = keyof typeof SCRAPE_COUNT;
const PLATFORM_NAME: Record<SearchPlatform, string> = { tiktok: "TikTok", instagram: "Instagram" };

const BAD_QUERY = {
  ok: false,
  error: "find_videos needs a short subject in `query` (2 to 80 characters)",
  tell_the_creator: "Tell me the subject in a few words and I'll search for it.",
} as const satisfies LiveToolResult;
const BAD_PLATFORM = {
  ok: false,
  error: "find_videos searches `platform` tiktok or instagram only",
  tell_the_creator: "I can search TikTok and Instagram only.",
} as const satisfies LiveToolResult;
const STOPPED = { ok: false, error: "stopped before the search ran" } as const satisfies LiveToolResult;
const searchFailed = (platform: SearchPlatform): LiveToolResult => ({
  ok: false,
  error: "the live search failed",
  tell_the_creator: `I couldn't search ${PLATFORM_NAME[platform]} just now.`,
});

/** The platform asked for, lower case; none given is TikTok. null for anything else. */
function platformOf(args: Record<string, unknown>): SearchPlatform | null {
  if (args.platform == null) return "tiktok";
  const p = typeof args.platform === "string" ? args.platform.trim().toLowerCase() : "";
  return p === "tiktok" || p === "instagram" ? p : null;
}

/** The subject, trimmed, or null when there is none of a usable length (or, on Instagram, no hashtag form). */
function queryOf(args: Record<string, unknown>, platform: SearchPlatform): string | null {
  const q = typeof args.query === "string" ? args.query.trim() : "";
  if (q.length < MIN_QUERY || q.length > MAX_QUERY) return null;
  return platform === "instagram" && !hashtagOf(q) ? null : q;
}

/** The checked arguments, or the refusal. */
function argsOf(args: Record<string, unknown>): { query: string; platform: SearchPlatform } | LiveToolResult {
  const platform = platformOf(args);
  if (!platform) return { ...BAD_PLATFORM };
  const query = queryOf(args, platform);
  return query ? { query, platform } : { ...BAD_QUERY };
}

function clip(text: string | null | undefined): string | null {
  const t = typeof text === "string" ? text.trim() : "";
  if (!t) return null;
  return t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT - 1).trimEnd()}…` : t;
}

/**
 * The multiplier the model may state: below 3x it proves nothing (a row admitted on the cheap within-search figure),
 * above 100x it is capped, as `search_corpus` hands it over (corpus-tool.ts `bandedForModel`). One decimal.
 */
function bandedMultiplier(m: number | null): number | null {
  if (typeof m !== "number" || !Number.isFinite(m) || m < MIN_OUTLIER_MULTIPLIER) return null;
  return Number(Math.min(m, MAX_PRINTABLE_MULTIPLIER).toFixed(1));
}

/**
 * The card with no fit label on its rows. The pipeline's `adjacent` is a placeholder for an audience prune that never
 * ran (orchestrator.ts DEFAULT_FIT), and the receipt draws a fit glyph only for a label (proof-schema.ts: null = not
 * measured).
 */
function withoutFit(block: CorpusReferencesBlock): CorpusReferencesBlock {
  return { ...block, props: { ...block.props, sources: block.props.sources.map((s) => ({ ...s, fitLabel: null })) } };
}

export function check(args: Record<string, unknown>, ctx: LiveToolContext): LiveToolResult | null {
  if (ctx.signal?.aborted) return { ...STOPPED };
  const checked = argsOf(args);
  return "query" in checked ? null : checked;
}

/** The live search. Spends Apify search + profile runs and one extraction call; writes library rows. */
export async function run(args: Record<string, unknown>, ctx: LiveToolContext, deps: FindVideosDeps = {}): Promise<LiveToolResult> {
  const checked = argsOf(args);
  if (!("query" in checked)) return checked;
  const { query, platform } = checked;
  if (ctx.signal?.aborted) return { ...STOPPED };
  const gather = deps.gather ?? gatherAndExtract;

  let found: GatherResult;
  try {
    found = await gather({ query, platform, niche: null, topN: MAX_VIDEOS, scrapeCount: SCRAPE_COUNT[platform] });
  } catch (err) {
    // An Apify error's message carries no token; the kind says whose failure it was.
    log.warn("search_failed", { platform, kind: apifyFailureKind(err) ?? "unknown", error: err instanceof Error ? err.name : "unknown" });
    return searchFailed(platform);
  }

  // Only a row that is 3x or more against the baseline it states is a proven video. The pipeline keeps a row whose
  // follower count never arrived, on the within-search figure ("vs niche"), which can be anything (1.0x measured).
  const examples = found.examples.filter(
    (e) => typeof e.multiplier === "number" && Number.isFinite(e.multiplier) && e.multiplier >= MIN_OUTLIER_MULTIPLIER,
  );
  if (examples.length === 0) {
    return { ok: true, result: { searched: query, found: 0, note: "no proven videos turned up for that search" } };
  }
  return {
    ok: true,
    result: {
      searched: query,
      found: examples.length,
      videos: examples.slice(0, MAX_VIDEOS).map((e) => ({
        handle: e.handle,
        views: e.views,
        multiplier: bandedMultiplier(e.multiplier),
        baseline: e.baselineLabel,
        hook: clip(spokenLine(e.spokenHook)),
        format: clip(e.format),
        why: clip(e.whyItWorks),
      })),
    },
    // A live search on the subject: these rows are about it (topical), as a grounded library search's are.
    blocks: [withoutFit(corpusReferencesBlock(query, "topical", examples))],
  };
}

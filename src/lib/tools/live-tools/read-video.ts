// src/lib/tools/live-tools/read-video.ts
/**
 * read_video (spec 2026-12-10-router-askback-tools §5): one TikTok or Instagram video from its link: what is said, its
 * timed beats and why it worked.
 *
 * `check` (free, before the runner claims a cap slot): the link must be a TikTok or Instagram video, and a video the
 * library already holds (`outlier_teardowns`, matched on platform + id) is answered from its row and stored words. A
 * row with no stored beat sentence gives the model nothing to cite, so it goes live. A shortlink carries no id, so it
 * cannot be looked up and goes live; a failed library read goes live too.
 *
 * `run` (a claimed slot): the remix pipeline's own path (remix-runner.ts): resolve + re-host the mp4 (Apify), omni
 * reads it, decode says why it worked, and the blueprint gives the timed beats. The temp mp4 is removed in a finally,
 * whatever happened (derive-and-drop, resolve-and-rehost.ts). A blueprint built from the fabricated fixed-bucket grid
 * sends no beats: its times describe no video.
 *
 * The result goes to the chat model as JSON, so every text is clipped and the lists are short.
 */
import { randomUUID } from "node:crypto";
import { analyzeVideoWithOmni } from "@/lib/engine/qwen/omni-analysis";
import { buildBlueprint } from "@/lib/engine/remix/blueprint";
import { omniOutputToStructuralInput, runDecode } from "@/lib/engine/remix/decode";
import { resolveAndRehost, type ResolveAndRehostResult } from "@/lib/engine/remix/resolve-and-rehost";
import { fetchBeatTranscripts, getCorpusClient } from "@/lib/grounding/corpus";
import { createLogger } from "@/lib/logger";
import { parseVideoLink, type VideoLink, type VideoPlatform } from "@/lib/platform/video-link";
import type { LiveToolContext, LiveToolResult } from "@/lib/tools/live-tools";

const log = createLogger({ module: "tools.live-tools.read-video" });

/** The library row read for a hit (prod `outlier_teardowns`). Numeric columns may come back as strings. */
export interface LibraryRow {
  id: string;
  creator_handle: string | null;
  views: number | string | null;
  outlier_multiplier: number | string | null;
  baseline_label: string | null;
  spoken_hook: string | null;
  format: string | null;
  why_it_works: string | null;
}

/** Every I/O step, injectable for tests. Production uses the real ones. */
export interface ReadVideoDeps {
  findInLibrary?: (platform: VideoPlatform, id: string) => Promise<LibraryRow | null>;
  beatTranscripts?: (ids: string[]) => Promise<Map<string, string[][]>>;
  resolve?: (url: string, requestId: string) => Promise<ResolveAndRehostResult>;
  analyze?: typeof analyzeVideoWithOmni;
  decode?: typeof runDecode;
  newId?: () => string;
}

/** Each text the chat model reads is at most this long. */
const MAX_TEXT = 300;
const MAX_LIBRARY_BEATS = 8;
const MAX_LIVE_BEATS = 12;
const MAX_REPEATABLE = 6;

const NOT_A_LINK = {
  ok: false,
  error: "not a TikTok or Instagram video link",
  tell_the_creator: "That link is not a TikTok or Instagram video.",
} as const satisfies LiveToolResult;
const STOPPED = { ok: false, error: "stopped before the video was read" } as const satisfies LiveToolResult;
const RESOLVE_FAILED = {
  ok: false,
  error: "the video could not be opened",
  tell_the_creator: "I couldn't open that video. It may be private or removed.",
} as const satisfies LiveToolResult;
const DECODE_FAILED = {
  ok: false,
  error: "the video's structure could not be read",
  tell_the_creator: "I couldn't read that video's structure.",
} as const satisfies LiveToolResult;

async function findInLibrary(platform: VideoPlatform, id: string): Promise<LibraryRow | null> {
  const { data, error } = await getCorpusClient()
    .from("outlier_teardowns")
    .select("id, creator_handle, views, outlier_multiplier, baseline_label, spoken_hook, format, why_it_works")
    .eq("platform", platform)
    .eq("platform_video_id", id)
    .limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? []) as LibraryRow[])[0] ?? null;
}

const DEFAULTS: Required<ReadVideoDeps> = {
  findInLibrary,
  beatTranscripts: (ids) => fetchBeatTranscripts(getCorpusClient(), ids),
  resolve: (url, requestId) => resolveAndRehost(url, requestId),
  analyze: analyzeVideoWithOmni,
  decode: runDecode,
  newId: randomUUID,
};

function clip(text: string | null | undefined): string | null {
  const t = typeof text === "string" ? text.trim() : "";
  if (!t) return null;
  return t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT - 1).trimEnd()}…` : t;
}

function numberOrNull(value: unknown, decimals?: number): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(n)) return null;
  return decimals === undefined ? n : Number(n.toFixed(decimals));
}

/** The link in the args, or the refusal to answer instead. */
function linkOf(args: Record<string, unknown>): VideoLink | LiveToolResult {
  if (typeof args.url !== "string" || !args.url.trim()) return { ok: false, error: "read_video needs the video's link in `url`" };
  return parseVideoLink(args.url) ?? { ...NOT_A_LINK };
}

const isLink = (v: VideoLink | LiveToolResult): v is VideoLink => "canonicalUrl" in v;

/** A library hit (free, no slot), a refusal, or null: go on, claim a slot and read the video live. */
export async function check(args: Record<string, unknown>, ctx: LiveToolContext, deps: ReadVideoDeps = {}): Promise<LiveToolResult | null> {
  if (ctx.signal?.aborted) return { ...STOPPED };
  const link = linkOf(args);
  if (!isLink(link)) return link;
  if (!link.id) return null; // a shortlink: the id is only known once the actor follows it

  const d = { ...DEFAULTS, ...deps };
  let row: LibraryRow | null;
  try {
    row = await d.findInLibrary(link.platform, link.id);
  } catch (err) {
    log.warn("library_read_failed", { error: err instanceof Error ? err.message : String(err) });
    return null;
  }
  if (!row) return null;

  // Each stored section's words as one beat (fetchBeatTranscripts degrades to an empty map on its own).
  const sections = (await d.beatTranscripts([row.id])).get(row.id) ?? [];
  const beats = sections
    .map((sentences) => clip(sentences.join(" ")))
    .filter((s): s is string => s !== null)
    .slice(0, MAX_LIBRARY_BEATS);
  // A hit must carry at least one beat sentence; a row without one is read live instead.
  if (beats.length === 0) return null;

  return {
    ok: true,
    result: {
      from: "library",
      handle: row.creator_handle,
      views: numberOrNull(row.views),
      multiplier: numberOrNull(row.outlier_multiplier, 1),
      baseline: row.baseline_label,
      hook: clip(row.spoken_hook),
      format: clip(row.format),
      why: clip(row.why_it_works),
      beats,
    },
  };
}

/** The live read: resolve, omni, decode, blueprint. Spends one Apify resolve and the model calls. */
export async function run(args: Record<string, unknown>, ctx: LiveToolContext, deps: ReadVideoDeps = {}): Promise<LiveToolResult> {
  const link = linkOf(args);
  if (!isLink(link)) return link;
  if (ctx.signal?.aborted) return { ...STOPPED };
  const d = { ...DEFAULTS, ...deps };

  let resolved: ResolveAndRehostResult;
  try {
    resolved = await d.resolve(link.canonicalUrl, d.newId());
  } catch (err) {
    // An IngestError's message carries the link; its name and kind are enough to tell failures apart.
    const kind = (err as { kind?: unknown } | null)?.kind;
    log.warn("resolve_failed", { error: err instanceof Error ? err.name : "unknown", ...(typeof kind === "string" ? { kind } : {}) });
    return { ...RESOLVE_FAILED };
  }

  // Which step failed, for the log: an error's message may echo the signed mp4 link, so it is never logged.
  let step: "omni" | "decode" | "blueprint" = "omni";
  try {
    // Stop between the paid steps spends nothing more.
    if (ctx.signal?.aborted) return { ...STOPPED };
    const omni = await d.analyze(resolved.signedUrl, { platform: link.platform });
    const structural = omniOutputToStructuralInput(omni);
    if (!structural) return { ...DECODE_FAILED };
    if (ctx.signal?.aborted) return { ...STOPPED };
    step = "decode";
    const decode = await d.decode(structural);
    if (!decode) return { ...DECODE_FAILED };
    step = "blueprint";
    const blueprint = buildBlueprint(structural);

    // A fixed-bucket grid (or no grid at all) is no timed perception: no beats, and its duration may be invented.
    const timed = !blueprint.from_fixed_buckets && blueprint.beats.length > 0;
    return {
      ok: true,
      result: {
        from: "live",
        handle: resolved.handle ?? null,
        views: resolved.views ?? null,
        duration_s: timed ? blueprint.duration_s : resolved.durationSeconds || null,
        has_speech: timed ? blueprint.has_speech : null,
        beats: timed
          ? blueprint.beats.slice(0, MAX_LIVE_BEATS).map((b) => ({
              start: b.t_start,
              end: b.t_end,
              role: b.role,
              said: clip(b.spoken),
              on_screen: clip(b.on_screen_text),
              shows: clip(b.visual_event),
            }))
          : [],
        ...(timed ? {} : { note: "no timed beats could be read from this video" }),
        why: clip(decode.whyPlain),
        beat_notes: decode.beats.map((b) => ({ beat: b.id, note: clip(b.body), verdict: b.verdict })),
        repeatable: decode.repeatable.slice(0, MAX_REPEATABLE).map(clip).filter((s): s is string => s !== null),
      },
    };
  } catch (err) {
    log.warn("decode_failed", { error: err instanceof Error ? err.name : "unknown", step });
    return { ...DECODE_FAILED };
  } finally {
    try {
      await resolved.cleanup();
    } catch (err) {
      log.warn("cleanup_failed", { error: err instanceof Error ? err.message : String(err) });
    }
  }
}

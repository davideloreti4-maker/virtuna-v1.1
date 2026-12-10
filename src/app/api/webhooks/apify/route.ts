import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ApifyClient } from "apify-client";
import { createServiceClient } from "@/lib/supabase/service";
import { createLogger } from "@/lib/logger";
import { rehostCovers } from "@/lib/scraping/rehost-cover";

/**
 * Constant-time string comparison for the webhook secret. JavaScript `!==`
 * short-circuits on the first character mismatch, leaking the secret's prefix
 * length via response-latency timing. timingSafeEqual operates on fixed-length
 * Buffers — the length-guard early-exit is itself non-timing-safe but only
 * reveals "your secret is the wrong length", not which character mismatched.
 *
 * Fails closed when EITHER side is undefined / empty so a misconfigured
 * APIFY_WEBHOOK_SECRET env var (e.g., `""`) never accepts unauthenticated
 * payloads of `{"secret": ""}`.
 */
function safeSecretEqual(
  a: string | undefined | null,
  b: string | undefined | null,
): boolean {
  if (!a || !b) return false;
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

const log = createLogger({ module: "webhook/apify" });

interface ApifyVideoItem {
  id: string;
  webVideoUrl?: string;
  authorMeta?: { name?: string; profileUrl?: string };
  text?: string;
  playCount?: number;
  diggCount?: number;
  shareCount?: number;
  commentCount?: number;
  musicMeta?: { musicName?: string; musicAuthor?: string; playUrl?: string };
  hashtags?: Array<{ name: string }>;
  videoMeta?: { duration?: number; coverUrl?: string };
  // Phase 8 D-08 + RESEARCH Finding 3 — schema-gap fields populated at insert time
  categoryType?: string;
  category?: string;
  createTimeISO?: string;
  [key: string]: unknown;
}

/**
 * RESEARCH Finding 3 Strategy A — same 10-slug mapping as Plan 01 migration UPDATE.
 * Maps Apify-provided category strings to NICHE_TREE primary slugs.
 * Returns null when category is missing or doesn't match any known prefix; rows
 * with null primary_niche are excluded from the retrieval pool by design.
 */
function deriveNicheSlug(category: string | null | undefined): string | null {
  if (!category) return null;
  const c = category.toLowerCase().trim();
  if (["beauty", "makeup", "skincare"].includes(c)) return "beauty";
  if (["fitness", "gym", "workout"].includes(c)) return "fitness";
  if (["education", "learning", "edu"].includes(c)) return "education";
  if (["comedy", "funny", "humor"].includes(c)) return "comedy";
  if (["lifestyle", "vlog", "daily"].includes(c)) return "lifestyle";
  if (["tech", "technology", "gadgets"].includes(c)) return "tech-gadgets";
  if (["gaming", "game", "esports"].includes(c)) return "gaming";
  if (["fashion", "style", "outfit"].includes(c)) return "fashion-style";
  if (["music", "song", "dance"].includes(c)) return "music-performance";
  if (["food", "cooking", "recipe", "eat"].includes(c)) return "food-cooking";
  return null;
}

/**
 * POST /api/webhooks/apify
 *
 * Receives webhook from Apify when a scrape run completes.
 * Fetches the dataset and upserts videos into scraped_videos.
 */
export async function POST(request: Request) {
  try {
    const payload = await request.json();

    // TREND-07: Verify webhook secret (timing-safe — see safeSecretEqual).
    if (!safeSecretEqual(payload.secret, process.env.APIFY_WEBHOOK_SECRET)) {
      log.warn("Invalid secret received");
      return NextResponse.json({ error: "Invalid secret" }, { status: 401 });
    }

    const { resource } = payload;
    if (!resource?.defaultDatasetId) {
      return NextResponse.json(
        { error: "Missing dataset ID" },
        { status: 400 }
      );
    }

    const client = new ApifyClient({ token: process.env.APIFY_TOKEN });
    const dataset = client.dataset(resource.defaultDatasetId);

    // Fetch all items from the dataset
    const { items } = await dataset.listItems();

    if (!items || items.length === 0) {
      return NextResponse.json({ received: true, upserted: 0 });
    }

    const supabase = createServiceClient();

    // Map Apify items to scraped_videos schema and upsert in batches
    const BATCH_SIZE = 50;
    let upsertedCount = 0;
    let errorCount = 0;

    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      const batch = items.slice(i, i + BATCH_SIZE);

      const records = batch
        .filter((item): item is ApifyVideoItem => Boolean(item.id))
        .map((item) => {
          const author = item.authorMeta?.name ?? null;
          return {
            platform: "tiktok" as const,
            platform_video_id: item.id,
            video_url: item.webVideoUrl ?? null,
            author,
            author_url: item.authorMeta?.profileUrl ?? null,
            description: item.text ?? null,
            views: item.playCount ?? null,
            likes: item.diggCount ?? null,
            shares: item.shareCount ?? null,
            comments: item.commentCount ?? null,
            sound_name: item.musicMeta?.musicName ?? null,
            sound_url: item.musicMeta?.playUrl ?? null,
            hashtags: item.hashtags?.map((h) => h.name) ?? null,
            duration_seconds: item.videoMeta?.duration ?? null,
            metadata: {
              apify_dataset_id: resource.defaultDatasetId,
              apify_run_id: resource.id,
              scraped_at: new Date().toISOString(),
              scrape_hashtags: payload.scrape_hashtags ?? null,
              // Ephemeral cover — rehosted to the durable `covers` bucket just below (before
              // upsert) so the feed tile keeps a real thumbnail instead of 403-ing days later.
              cover_url: item.videoMeta?.coverUrl ?? null,
            },
            // Phase 8 D-08 + RESEARCH Finding 3 schema-gap columns
            creator_handle: author,
            primary_niche: deriveNicheSlug(item.categoryType ?? item.category ?? null),
            posted_at: item.createTimeISO ?? null,
            // Phase 2.1: measured engagement for the feed filter/sort (same definition as the
            // per-channel ingest helper) — keeps new trending rows sortable by engagement.
            engagement_rate:
              (item.playCount ?? 0) > 0
                ? ((item.diggCount ?? 0) + (item.commentCount ?? 0) + (item.shareCount ?? 0)) /
                  (item.playCount ?? 1)
                : null,
            // No corpus embedder runs here: rows are written with embedding=null (the
            // old Gemini embed step was a stub that always threw and landed in a
            // null-embedding catch; removed 2026-12-10). supabase-js types vector(768)
            // as `string | null` on the wire.
            embedding: null as string | null,
          };
        });

      if (records.length === 0) continue;

      // Durable covers: re-host each ephemeral TikTok cover into the public `covers` bucket WHILE
      // the scrape signature is still valid, then overwrite metadata.cover_url with the permanent
      // URL. Each rehost degrades to null independently → the row keeps its raw URL (which will
      // 403 later) rather than losing the reference entirely. Mirrors channels/ingest.ts.
      const rehosted = await rehostCovers(
        supabase,
        records.map((r) => ({
          sourceUrl: r.metadata.cover_url,
          key: `tiktok/${r.platform_video_id}`,
        })),
      );
      records.forEach((r, j) => {
        r.metadata.cover_url = rehosted[j] ?? r.metadata.cover_url ?? null;
      });

      // KNOWN ISSUE (WR-05): a re-scraped platform_video_id is upserted with
      // `ignoreDuplicates: false`, which overwrites every column, `embedding` included,
      // so a stored embedding goes back to NULL. Fix when a corpus embedder returns: a
      // BEFORE UPDATE trigger that keeps OLD.embedding when NEW.embedding IS NULL.
      const { error } = await supabase
        .from("scraped_videos")
        .upsert(records, {
          onConflict: "platform,platform_video_id",
          ignoreDuplicates: false,
        });

      if (error) {
        log.error("Batch upsert error", { offset: i, error: error.message });
        errorCount += records.length;
      } else {
        upsertedCount += records.length;
      }
    }

    log.info("Processed items", {
      total: items.length,
      upsertedCount,
      errorCount,
    });

    return NextResponse.json({
      received: true,
      total: items.length,
      upserted: upsertedCount,
      errors: errorCount,
    });
  } catch (error) {
    log.error("Handler error", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

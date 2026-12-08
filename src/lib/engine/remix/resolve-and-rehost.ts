/**
 * Phase 03 Plan 01 — Resolve and Rehost Helper.
 *
 * Extracted from src/lib/engine/pipeline.ts:529-609 (inline tiktok_url hop).
 * Preserves ALL security invariants from the source:
 *
 *   T-03-01 (token non-leak): the Apify token is used ONLY by the server-side mp4 download, and
 *     there only in an Authorization header sent to Apify hosts; the URL is never edited
 *     (fetch-video-media.ts). A TikTok mp4 is an Apify key-value-store URL that needs it; an
 *     Instagram mp4 is the CDN's own signed URL, fetched without it. The token NEVER reaches the
 *     Omni-facing URL (a Supabase signed URL).
 *   T-03-02 (derive-and-drop): cleanup() unconditionally removes the temp mp4 object.
 *     NEVER sets video_storage_path. cleanup() must be called in a finally block.
 *
 * NOTE: This helper extracts the existing inline code. It does NOT refactor pipeline.ts
 * to use it — that is intentionally left for Plan 02 (the decode route) to consume first,
 * avoiding any score-path regression this plan.
 *
 * Usage:
 *   const { signedUrl, cleanup } = await resolveAndRehost(sourceUrl, requestId);
 *   try {
 *     // ... use signedUrl with analyzeVideoWithOmni ...
 *   } finally {
 *     await cleanup(); // unconditional delete of temp mp4
 *   }
 */
import { createLogger, errorCause } from "@/lib/logger";
import { createServiceClient } from "@/lib/supabase/service";
import { uploadRehost } from "@/lib/storage/rehost-upload";
import { ApifyScrapingProvider } from "@/lib/scraping/apify-provider";
import { fetchVideoMedia } from "@/lib/scraping/fetch-video-media";
import { IngestError } from "@/lib/scraping/types";

const log = createLogger({ module: "engine.remix.resolve-and-rehost" });

/** The post a link resolved to, as the actor returned it: what the wait can show before the file is fetched. */
export interface ResolvedPost {
  handle?: string;
  coverUrl?: string;
  views?: number;
  sourceUrl?: string;
  /** Seconds, as the actor measured it; 0 when it gave none. */
  durationSeconds: number;
}

export interface ResolveAndRehostResult {
  /** Supabase signed URL (no token — safe to pass to Omni/DashScope). T-03-01. */
  signedUrl: string;
  /**
   * Source video cover thumbnail (resolveVideoUrl: clockworks' videoMeta.coverUrl on TikTok, the
   * reel actor's displayUrl on Instagram). An ephemeral image on the platform's CDN, display-only
   * (the Remix card's source thumbnail). NOT a media reference — never fetched/rehosted; undefined
   * when the rehost item had no cover.
   */
  coverUrl?: string;
  /**
   * Who made the source post and how it did (resolveVideoUrl: clockworks' author and play count on
   * TikTok, the reel actor's owner and plays on Instagram). Display-only attribution for the Remix
   * card's receipt — the cover alone showed the post without ever naming its creator. Undefined
   * when the actor item carried no author block; the card then renders with no receipt at all
   * rather than an unattributed one.
   */
  handle?: string;
  views?: number;
  sourceUrl?: string;
  /** The video's length as the actor measured it (seconds); 0 or absent when it gave none. */
  durationSeconds?: number;
  /**
   * Unconditionally deletes the temp mp4 object from the videos bucket.
   * MUST be called in a finally block (derive-and-drop, T-03-02 / pitfall C4).
   * Failure to call this leaves a temp object in the bucket — treat as a bug.
   */
  cleanup: () => Promise<void>;
}

/**
 * Resolves a TikTok or Instagram video link to a short-lived Supabase signed URL by:
 *   1. Resolving to an mp4 URL via ApifyScrapingProvider (SSRF-validated)
 *   2. Downloading mp4 bytes server-side (the Apify token goes to Apify hosts only, fetch-video-media.ts)
 *   3. Re-hosting bytes to videos bucket at a temp path
 *   4. Minting a 1-hour signed URL from the temp path
 *
 * The returned cleanup() MUST be called unconditionally in a finally block.
 * NEVER sets video_storage_path (derive-and-drop — source media is not owned).
 *
 * @param sourceUrl - The TikTok or Instagram video link to resolve and re-host
 * @param requestId - Unique ID for the temp path (prevents concurrent collision)
 * @param opts.onPost - Called once with the post (cover, @handle, views, link, length) as soon as the
 *   actor returns, before the mp4 is downloaded and re-hosted. Never fails the resolve.
 * @throws Error/IngestError on resolve, download, upload, or sign failure
 */
export async function resolveAndRehost(
  sourceUrl: string,
  requestId: string,
  opts: { onPost?: (post: ResolvedPost) => void } = {},
): Promise<ResolveAndRehostResult> {
  const supabase = createServiceClient();

  // Step 1: Resolve URL via ApifyScrapingProvider.resolveVideoUrl (SSRF-validated).
  // The returned mp4Url is, for TikTok, a private Apify key-value-store URL (needs the token) and,
  // for Instagram, the reel's signed *.cdninstagram.com / *.fbcdn.net URL (needs none).
  const resolver = new ApifyScrapingProvider();
  const resolved = await resolver.resolveVideoUrl(sourceUrl);
  const post: ResolvedPost = {
    ...(resolved.handle ? { handle: resolved.handle } : {}),
    ...(resolved.coverUrl ? { coverUrl: resolved.coverUrl } : {}),
    ...(resolved.views ? { views: resolved.views } : {}),
    ...(resolved.videoUrl ? { sourceUrl: resolved.videoUrl } : {}),
    durationSeconds: resolved.durationSeconds > 0 ? resolved.durationSeconds : 0,
  };

  // The post is in hand now; the file is not. Our own download and re-host of the mp4 can take as long as
  // the scrape did (live run 2026-12-08: actor done at +42 s, re-host done at ~+80 s), so the caller hears
  // of the post here, before either. A caller that throws costs it nothing: the video still comes.
  if (opts.onPost) {
    try {
      opts.onPost(post);
    } catch (err) {
      log.warn("on_post_failed", { error: err instanceof Error ? err.message : String(err) });
    }
  }

  // Step 2: Download mp4 bytes SERVER-SIDE (fetch-video-media.ts). The Apify token rides in an
  // Authorization header to Apify hosts only (a TikTok store URL); an Instagram CDN URL is fetched
  // without it. The URL itself is never edited.
  // T-03-01: The token is ONLY used for this server-side fetch and NEVER appears in the signedUrl
  // returned from this function.
  // A download that THROWS (DNS, TLS, reset, abort) is download_failed too: the post was found, its
  // file would not come. Logged like a refusal (status null), host only, never the signed query.
  let fetchResp: Response;
  try {
    fetchResp = await fetchVideoMedia(resolved.mp4Url);
  } catch (err) {
    log.warn("mp4_download_failed", {
      status: null,
      host: new URL(resolved.mp4Url).hostname,
      error: String(err),
      cause: errorCause(err),
    });
    throw new IngestError("download_failed", sourceUrl, err);
  }
  if (!fetchResp.ok) {
    // The post was found; its file would not download (spec 2026-12-07 §4). Logged with the status:
    // a 403 from Instagram's CDN on Vercel is the risk the first prod Instagram Test checks.
    log.warn("mp4_download_failed", { status: fetchResp.status, host: new URL(resolved.mp4Url).hostname });
    throw new IngestError(
      "download_failed",
      sourceUrl,
      new Error(`mp4 download failed: HTTP ${fetchResp.status}`),
    );
  }
  const mp4Bytes = await fetchResp.arrayBuffer();

  // Step 3: Re-host bytes to the videos bucket at a temp path.
  // Path uses the requestId so concurrent requests never collide.
  // NEVER sets video_storage_path — this is a derive-and-drop temp object.
  const rehostPath = `remix-temp/${requestId}.mp4`;
  // Retried once on a dropped connection; logs its own failures with the cause, size and time.
  await uploadRehost(supabase.storage.from("videos"), rehostPath, mp4Bytes, "remix");

  // Step 4: Mint a short-lived signed URL (1 hour).
  // This is the URL safe to hand to analyzeVideoWithOmni (Supabase signed URL, no token).
  // T-03-01: signedUrl contains NO Apify token.
  const { data: signedData, error: signedError } = await supabase
    .storage
    .from("videos")
    .createSignedUrl(rehostPath, 3600);
  if (signedError || !signedData?.signedUrl) {
    // Upload succeeded but sign failed — set up cleanup before throwing
    const pathToClean = rehostPath;
    void supabase
      .storage
      .from("videos")
      .remove([pathToClean])
      .catch((err: unknown) => {
        log.warn("rehost_cleanup_on_sign_failure", {
          err: err instanceof Error ? err.message : String(err),
          path: pathToClean,
        });
      });
    throw new Error(
      `re-host signed URL failed: ${signedError?.message ?? "no URL returned"}`,
    );
  }

  const signedUrl = signedData.signedUrl;

  // Step 5: Return cleanup function (MUST be called in finally — derive-and-drop).
  // T-03-02: cleanup unconditionally removes the temp object.
  // Does NOT consult storage_retention_opted_in — non-owned media never persists.
  const cleanup = async (): Promise<void> => {
    await supabase
      .storage
      .from("videos")
      .remove([rehostPath])
      .catch((err: unknown) => {
        log.warn("rehost_cleanup_failed", {
          err: err instanceof Error ? err.message : String(err),
          path: rehostPath,
        });
      });
  };

  return { signedUrl, cleanup, ...post };
}

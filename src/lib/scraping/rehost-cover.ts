/**
 * rehost-cover.ts — durable scraped-image persistence (video covers + profile avatars).
 *
 * Scraped TikTok images (covers AND avatars) are short-lived SIGNED CDN URLs (`x-expires` ~2 weeks
 * out); once past expiry they 403 everywhere and cards/tiles fall through to a poster or initials.
 * These helpers download the image at INGEST time (while the signature is still valid) and re-host
 * the bytes into a public bucket, returning a permanent public URL that never expires.
 *
 * Security: SSRF allowlist (image CDN host suffixes only, HTTPS only) mirrors the mp4 guard in
 * enrich-signature.ts (prepareWatchUrl). Failure is total — any error returns null so the caller
 * simply keeps the ephemeral URL (or null) and the surface degrades to its fallback. Idempotent: a
 * URL already in our bucket is returned unchanged (a re-scrape re-uploads to the same stable key).
 */
import { createLogger } from "@/lib/logger";
import { coverThumbPath } from "@/lib/covers/thumb";
import type { SupabaseClient } from "@supabase/supabase-js";

const log = createLogger({ module: "scraping.rehost-cover" });

export const COVERS_BUCKET = "covers";
export const AVATARS_BUCKET = "avatars";

/** Image CDN hosts a scraped cover may live on (TikTok + Instagram signed image CDNs). SSRF
 *  allowlist. Instagram was added 2026-07-24: the grounding corpus carries IG receipts, whose
 *  covers live on `scontent*.cdninstagram.com` / `*.fbcdn.net` and expire via an `oe=` param the
 *  same way TikTok's `x-expires` does. Without these suffixes an IG cover fails the guard and is
 *  never rehosted, so every IG-sourced ProofReceipt renders its placeholder tile forever. */
const COVER_HOST_SUFFIXES = [
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".ibyteimg.com",
  ".ttwstatic.com",
  ".cdninstagram.com",
  ".fbcdn.net",
];

const MAX_BYTES = 5 * 1024 * 1024; // 5MB cap — covers are ~50-300KB; this only guards pathology
const FETCH_TIMEOUT_MS = 8_000;

/** TikTok serves the SAME asset from per-region image CDNs — `tiktokcdn-us`, `tiktokcdn-eu`, … —
 *  and which one you get depends on where the request lands. Enumerating them one at a time is how
 *  the 2026-07-24 corpus backfill failed every row: oEmbed handed back `p16-common-sign.
 *  tiktokcdn-eu.com` and the guard rejected TikTok's own CDN. Match the regional family instead,
 *  still anchored to a `.com` TikTok CDN suffix so this stays an allowlist, not a wildcard. */
const TIKTOK_REGIONAL_CDN = /(^|\.)tiktokcdn(-[a-z0-9]+)?\.com$/;

/** YouTube channel avatars (connected YouTube accounts, added 2026-11-26). EXACT hostnames, not
 *  suffixes: `googleusercontent.com` as a suffix would admit arbitrary user-hosted content. */
const EXACT_IMAGE_HOSTS = new Set(["yt3.ggpht.com", "yt3.googleusercontent.com"]);

function isAllowedCoverHost(u: URL): boolean {
  if (u.protocol !== "https:") return false;
  if (TIKTOK_REGIONAL_CDN.test(u.hostname)) return true;
  if (EXACT_IMAGE_HOSTS.has(u.hostname)) return true;
  return COVER_HOST_SUFFIXES.some(
    (s) => u.hostname === s.slice(1) || u.hostname.endsWith(s),
  );
}

/** Storage object keys allow `/`; strip anything else to keep the path clean + collision-free. */
function safeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._/-]/g, "_");
}

/**
 * Download an ephemeral scraped image and re-host it to a public bucket. Returns a permanent public
 * URL, or null on any failure (caller keeps its fallback). Shared core for covers + avatars.
 *
 * @param key    stable object key WITHOUT extension — a re-scrape re-uploads to the same key
 *               (upsert), so the URL is stable across ingests.
 * @param bucket target public bucket (COVERS_BUCKET | AVATARS_BUCKET).
 */
async function rehostImage(
  service: SupabaseClient,
  sourceUrl: string | null | undefined,
  key: string,
  bucket: string,
): Promise<string | null> {
  if (!sourceUrl) return null;
  // Already rehosted (idempotent) — our own public bucket URL, nothing to fetch.
  if (sourceUrl.includes(`/storage/v1/object/public/${bucket}/`)) return sourceUrl;

  let u: URL;
  try {
    u = new URL(sourceUrl);
  } catch {
    return null;
  }
  if (!isAllowedCoverHost(u)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(sourceUrl, { signal: controller.signal });
    if (!res.ok) {
      log.warn("image fetch failed", { status: res.status, key, bucket });
      return null;
    }
    const type = res.headers.get("content-type") ?? "image/jpeg";
    if (!type.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES) return null;

    const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
    const path = `${safeKey(key)}.${ext}`;
    const { error } = await service.storage.from(bucket).upload(path, buf, {
      contentType: type,
      upsert: true,
      cacheControl: "31536000", // 1y — the bytes are immutable for a given key
    });
    if (error) {
      log.warn("image upload failed", { error: error.message, key, bucket });
      return null;
    }
    if (bucket === COVERS_BUCKET) await storeCoverThumb(service, path, buf);
    const { data } = service.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl ?? null;
  } catch (err) {
    log.warn("image rehost error", { error: String(err), key, bucket });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A cover's small copy beside it (`thumbs/<key>.webp`, see `src/lib/covers/thumb.ts`), from the bytes
 * just stored. Best effort: a copy that cannot be made or stored is logged and skipped; the cards fall
 * back to the original (`useCoverSource`) and the backfill (`scripts/backfill-cover-thumbs.ts`) can make
 * it later. The resizer is loaded on first use, so a rehost of an avatar never loads it.
 */
async function storeCoverThumb(service: SupabaseClient, path: string, original: Buffer): Promise<void> {
  try {
    const { makeCoverThumb } = await import("./cover-thumb");
    const thumb = await makeCoverThumb(original);
    const { error } = await service.storage.from(COVERS_BUCKET).upload(coverThumbPath(path), thumb, {
      contentType: "image/webp",
      upsert: true,
      cacheControl: "31536000",
    });
    if (error) log.warn("cover thumb upload failed", { error: error.message, path });
  } catch (err) {
    log.warn("cover thumb not made", { error: String(err), path });
  }
}

/**
 * Re-host a single video cover into the public `covers` bucket.
 * @param key stable object key WITHOUT extension (e.g. `tiktok/<platformVideoId>`).
 */
export async function rehostCover(
  service: SupabaseClient,
  sourceUrl: string | null | undefined,
  key: string,
): Promise<string | null> {
  return rehostImage(service, sourceUrl, key, COVERS_BUCKET);
}

/**
 * Re-host a batch of covers in parallel, preserving order. Each entry independently degrades to
 * `null` on failure. Callers map the result back onto their rows by index.
 */
export async function rehostCovers(
  service: SupabaseClient,
  items: Array<{ sourceUrl: string | null | undefined; key: string }>,
): Promise<Array<string | null>> {
  return Promise.all(items.map((it) => rehostCover(service, it.sourceUrl, it.key)));
}

/**
 * Re-host a competitor/channel profile avatar into the public `avatars` bucket. Same ephemeral-URL
 * problem as covers: the daily refresh cron re-stamps a signed TikTok avatar URL that 403s within
 * days, dropping the card to initials. Keyed by handle so a re-scrape overwrites the same object.
 * Returns a permanent public URL, or null on failure (caller keeps the ephemeral URL / initials).
 */
export async function rehostAvatar(
  service: SupabaseClient,
  sourceUrl: string | null | undefined,
  handle: string,
): Promise<string | null> {
  return rehostImage(service, sourceUrl, `competitor/${handle}`, AVATARS_BUCKET);
}

/** Object-key segment for a connected account's handle / a post id: lower case, no leading "@". */
const accountSegment = (value: string) => value.replace(/^@/, "").toLowerCase();

/**
 * Re-host a CONNECTED ACCOUNT's profile picture (the creator's own TikTok/IG/YouTube account) into
 * the public `avatars` bucket under `account/<platform>/<handle>`. Separate namespace from
 * competitors (`competitor/<handle>`) and from user uploads (`<userId>/…`) so neither overwrites
 * the other. Returns our permanent public URL, or null on any failure.
 */
export async function rehostAccountAvatar(
  service: SupabaseClient,
  sourceUrl: string | null | undefined,
  platform: string,
  handle: string,
): Promise<string | null> {
  return rehostImage(
    service,
    sourceUrl,
    `account/${accountSegment(platform)}/${accountSegment(handle)}`,
    AVATARS_BUCKET,
  );
}

/**
 * Re-host a connected account's post covers into the public `covers` bucket under
 * `account/<platform>/<postId>`, at most `concurrency` downloads in flight (an account archive
 * is ~30 posts; unbounded Promise.all would open 30 CDN fetches at once). Order preserved; each
 * entry degrades to null independently and the call never throws.
 */
export async function rehostAccountCovers(
  service: SupabaseClient,
  platform: string,
  items: Array<{ postId: string; sourceUrl: string | null | undefined }>,
  concurrency = 4,
): Promise<Array<string | null>> {
  const out: Array<string | null> = new Array(items.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      const it = items[i]!;
      out[i] = await rehostCover(
        service,
        it.sourceUrl,
        `account/${accountSegment(platform)}/${it.postId}`,
      ).catch(() => null);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, worker));
  return out;
}

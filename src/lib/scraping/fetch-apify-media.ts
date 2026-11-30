/**
 * Download a video the TikTok scraper stored in its key-value store, server-side.
 *
 * The record URL (`mediaUrls[0]`, an `api.apify.com/v2/key-value-stores/…/records/….mp4`) now comes
 * with its own query (`?signature=…`). The old `${url}?token=${APIFY_TOKEN}` made a second `?`, so the
 * token was never read and Apify answered `403 insufficient-permissions` — every Remix and every
 * TikTok-link Analyze failed at "Resolve failed: scrape_failed" (measured 2026-11-30).
 *
 * The token goes in the Authorization header instead: valid whatever query the URL carries, and the
 * token is never part of a URL (so it cannot reach a log line or a later hop). Server-side only.
 */
export function fetchApifyMedia(mediaUrl: string): Promise<Response> {
  const token = process.env.APIFY_TOKEN ?? "";
  return fetch(mediaUrl, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
}

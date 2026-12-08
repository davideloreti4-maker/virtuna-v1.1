/**
 * Download a scraped video file, server-side.
 *
 * Two kinds of file reach here: a TikTok video the clockworks actor stored in Apify's key-value store
 * (`api.apify.com/v2/key-value-stores/…/records/….mp4`, readable only with the Apify token), and an
 * Instagram reel's own CDN file (`scontent-*.cdninstagram.com`, `*.fna.fbcdn.net`: signed in its
 * query, no auth). The token goes ONLY to an Apify host, over https. The old `fetchApifyMedia` sent it
 * to any URL it was handed, which would have given a full-access Apify token to Instagram's CDN on
 * every Instagram Test.
 *
 * The token rides in the Authorization header, never in the URL: the record URL carries its own
 * `?signature=…`, and `${url}?token=` made a second `?` that Apify never read (403, measured
 * 2026-11-30). A header also cannot reach a log line or a later hop.
 */

/** api.apify.com and any other *.apify.com host; not `evilapify.com`, not `apify.com.evil.io`. */
const APIFY_HOST = /(^|\.)apify\.com$/;

function isApifyHost(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return u.protocol === "https:" && APIFY_HOST.test(u.hostname.toLowerCase());
}

/** The caller's headers as a plain object, whatever form they came in. */
function plainHeaders(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers) return {};
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return { ...headers };
}

/**
 * `init` passes through to `fetch` (its `signal` included). The headers always reach `fetch` as a
 * plain object: the caller's own, plus `Authorization: Bearer <APIFY_TOKEN>` when, and only when,
 * the URL is https on an Apify host.
 */
export function fetchVideoMedia(url: string, init: RequestInit = {}): Promise<Response> {
  const token = process.env.APIFY_TOKEN ?? "";
  const headers = plainHeaders(init.headers);
  if (token && isApifyHost(url)) headers.Authorization = `Bearer ${token}`;
  return fetch(url, { ...init, headers });
}

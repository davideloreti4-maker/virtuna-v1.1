/**
 * media-hosts.ts — where a scraped video file may be fetched from (the SSRF allow-list), shared by the
 * TikTok resolver (apify-provider.ts) and the Instagram one (instagram.ts). Moved out of
 * apify-provider.ts on 2026-12-07 so both check ONE list.
 *
 *   - .apify.com            — spike 2026-06-01: mediaUrls[0] is a private Apify KV-store record
 *   - .apifyusercontent.com — Apify public CDN (additive resilience)
 *   - .tiktokcdn.com        — TikTok CDN suffix (fallback resilience)
 *   - .tiktokcdn-us.com     — TikTok US CDN suffix (fallback resilience)
 *   - .cdninstagram.com     — probe 2026-12-07: reel `videoUrl` on scontent-*.cdninstagram.com
 *   - .fbcdn.net            — probe 2026-12-07: reel `videoUrl` on instagram.*.fna.fbcdn.net
 *
 * HTTPS only, a labelled subdomain only (never the bare apex), never a private address.
 */
export const SSRF_ALLOWLIST_SUFFIXES = [
  ".apify.com",
  ".apifyusercontent.com",
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".cdninstagram.com",
  ".fbcdn.net",
] as const;

/** Internal IP ranges and loopback that must never reach the fetcher. */
export const PRIVATE_IP_PATTERNS = [
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^::1$/,
  /^fc00:/,
  /^fe80:/,
  /^localhost$/i,
];

export function isAllowedMp4Host(mp4Url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(mp4Url);
  } catch {
    return false;
  }

  // Require HTTPS
  if (parsed.protocol !== "https:") return false;

  const host = parsed.hostname;

  // Reject private/internal IPs
  if (PRIVATE_IP_PATTERNS.some((re) => re.test(host))) return false;

  // Must match an allowlisted suffix as a labeled subdomain.
  // #9: require `endsWith(".apify.com")` — resolved mp4 hosts are always subdomains
  // (api.apify.com, vXX.tiktokcdn.com); reject the bare apex (apify.com / tiktokcdn.com),
  // which the old `host === suffix.slice(1)` clause needlessly permitted.
  return SSRF_ALLOWLIST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

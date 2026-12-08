import { parseHandle } from "@/lib/platform/video-link";

import type { FunnelPlatform } from "./step";

/**
 * A handle typed into the landing's field, or a pasted profile link (spec §1, screen 1): the link's site sets the
 * platform; a bare handle has none until the funnel's platform card asks. Read by Instagram parity PR1's
 * `parseHandle` (the app's one rule: TikTok `HANDLE_PATTERN`, Instagram `[a-z0-9._]{1,30}`), behind this file's
 * guard for the links it reads wider than the funnel does (sent to that session):
 *
 * A link counts only when it is a profile: TikTok on tiktok.com, www. or m. with the path `/@handle` (a video or
 * photo under it reads as the handle); Instagram on instagram.com, www. or m. with a first path segment that is
 * not a reserved one (`/_u/<handle>`, the app-open link, reads its second). Any other link (other hosts and
 * subdomains, share links, non-profile paths) reads as nothing.
 */
export interface FunnelHandle {
  platform: FunnelPlatform;
  handle: string;
}

const TIKTOK_HOSTS = new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com"]);
const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com"]);
/** Instagram's first path segments that are pages, not accounts. `parseHandle` knows the first eight. */
const IG_NOT_A_PROFILE = new Set([
  "p", "reel", "reels", "tv", "stories", "explore", "accounts", "direct", "about", "legal", "developer", "challenge",
  "web", "s", "ar", "create", "oauth", "emails", "session", "your_activity", "privacy", "terms", "graphql", "api",
  "static", "locations", "audio",
]);
const IG_APP_OPEN = "_u";
/** `parseHandle`'s own refusal (a space, a line break or a control character inside): the URL parser would drop a
 *  line break silently, so the guard never reads such a text as a link. */
const INNER_BREAK = /[\s\u0000-\u001f\u007f]/;

/**
 * What `parseHandle` reads: a bare handle as typed; a link as typed, or `instagram.com/<handle>` for an app-open
 * link; null for a link the funnel does not take (another subdomain of either site, a reserved Instagram path, first
 * or after `/_u/`, an Instagram link with no path).
 * Anything else `parseHandle` refuses on its own.
 */
function guarded(raw: string): string | null {
  const text = raw.trim();
  if (!text.includes("/") || INNER_BREAK.test(text)) return raw;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const onTikTok = host === "tiktok.com" || host.endsWith(".tiktok.com");
  const onInstagram = host === "instagram.com" || host.endsWith(".instagram.com");
  if ((onTikTok && !TIKTOK_HOSTS.has(host)) || (onInstagram && !INSTAGRAM_HOSTS.has(host))) return null;
  if (!onInstagram) return text;
  const [first = "", second = ""] = url.pathname.split("/").filter(Boolean).map((segment) => segment.toLowerCase());
  // The app-open link reads its second segment, under the same reserved set as a first one.
  const name = first === IG_APP_OPEN ? second : first;
  if (!name || IG_NOT_A_PROFILE.has(name)) return null;
  return first === IG_APP_OPEN ? `instagram.com/${name}` : text;
}

/** A handle, and its platform when a profile link named it or the caller picked one. */
export type TypedHandle = Omit<FunnelHandle, "platform"> & { platform?: FunnelPlatform };

/**
 * With a platform picked (the unreadable card's creator field: the funnel's), a bare handle takes it. With none (the
 * landing's field, owner 2026-12-08: the platform is asked after the @), a bare handle keeps none, and passes when
 * it is a handle on either platform: TikTok's rule, which holds Instagram's. The build route reads it per platform.
 */
export function readHandle(raw: string, picked: FunnelPlatform): FunnelHandle | null;
export function readHandle(raw: string, picked?: FunnelPlatform): TypedHandle | null;
export function readHandle(raw: string, picked?: FunnelPlatform): TypedHandle | null {
  const text = guarded(raw);
  const ref = text === null ? null : parseHandle(text, picked);
  return ref ? { platform: ref.platform ?? picked, handle: ref.handle } : null;
}

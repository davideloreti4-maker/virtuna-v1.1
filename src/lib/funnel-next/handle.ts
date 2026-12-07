import { HANDLE_PATTERN } from "@/lib/posted/posted";

import type { FunnelPlatform } from "./step";

/**
 * A handle typed into the landing's field, or a pasted profile link (spec §1, screen 1): the link's site sets the
 * platform; a bare handle takes the switch's. TikTok keeps the app's own rule (`HANDLE_PATTERN`); Instagram's is
 * `[a-z0-9._]{1,30}` (the Instagram parity spec §1.1). Replaced by that session's `parseHandle` in Task 17.
 *
 * A link counts only when it is a profile: TikTok on tiktok.com, www. or m. with the path `/@handle` (a video or
 * photo under it reads as the handle); Instagram on instagram.com, www. or m. with a first path segment that is
 * not a reserved one (`/_u/<handle>`, the app-open link, reads its second). Any other link (other hosts and
 * subdomains, share links, non-profile paths) reads as nothing and never flips the platform.
 */
export interface FunnelHandle {
  platform: FunnelPlatform;
  handle: string;
}

const IG_HANDLE = /^[a-z0-9._]{1,30}$/;
const TIKTOK_HOSTS = new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com"]);
const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com"]);
const TIKTOK_PROFILE_PATH = /^\/@([a-z0-9._]+)(?:\/|$)/i;
const IG_NOT_A_PROFILE = new Set([
  "p", "reel", "reels", "tv", "stories", "explore", "accounts", "direct", "about", "legal", "developer", "challenge",
  "web", "s", "ar", "create", "oauth", "emails", "session", "your_activity", "privacy", "terms", "graphql", "api",
  "static", "locations", "audio",
]);
const IG_APP_OPEN = "_u";

/** The text as a link, or null when it is not one (a bare handle has no "/" after a dotted host). */
function linkOf(raw: string): URL | null {
  const t = raw.trim();
  if (!/^(https?:\/\/)?[^\s/]+\.[a-z]{2,}\//i.test(t)) return null;
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    return null;
  }
}

function asHandle(platform: FunnelPlatform, handle: string): FunnelHandle | null {
  return (platform === "tiktok" ? HANDLE_PATTERN : IG_HANDLE).test(handle) ? { platform, handle } : null;
}

/** A profile link's platform and handle; null for every other link. */
function profileOf(url: URL): FunnelHandle | null {
  const host = url.hostname.toLowerCase();
  if (TIKTOK_HOSTS.has(host)) {
    const name = TIKTOK_PROFILE_PATH.exec(url.pathname)?.[1];
    return name ? asHandle("tiktok", name.toLowerCase()) : null;
  }
  if (INSTAGRAM_HOSTS.has(host)) {
    const segments = url.pathname.split("/").filter(Boolean).map((s) => s.toLowerCase());
    const name = (segments[0] === IG_APP_OPEN ? segments[1] : segments[0]) ?? "";
    return IG_NOT_A_PROFILE.has(name) ? null : asHandle("instagram", name);
  }
  return null;
}

/** The platform of a pasted profile link; null for anything else (a bare handle and a non-profile link included). */
export function linkPlatformOf(raw: string): FunnelPlatform | null {
  const url = linkOf(raw);
  return url ? (profileOf(url)?.platform ?? null) : null;
}

export function readHandle(raw: string, picked: FunnelPlatform): FunnelHandle | null {
  const url = linkOf(raw);
  if (url) return profileOf(url);
  return asHandle(picked, raw.trim().replace(/^@/, "").toLowerCase());
}

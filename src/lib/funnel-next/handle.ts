import { HANDLE_PATTERN } from "@/lib/posted/posted";
import { normalizeHandle } from "@/lib/schemas/competitor";

import type { FunnelPlatform } from "./step";

/**
 * A handle typed into the landing's field, or a pasted profile link (spec §1, screen 1): the link's site sets the
 * platform; a bare handle takes the switch's. TikTok keeps the app's own rule (`HANDLE_PATTERN`); Instagram's is
 * `[a-z0-9._]{1,30}` (the Instagram parity spec §1.1). Replaced by that session's `parseHandle` in Task 17.
 */
export interface FunnelHandle {
  platform: FunnelPlatform;
  handle: string;
}

const IG_HANDLE = /^[a-z0-9._]{1,30}$/;
const IG_NOT_A_PROFILE = new Set(["p", "reel", "reels", "tv", "stories", "explore", "accounts"]);

function urlOf(raw: string): URL | null {
  const t = raw.trim();
  if (!/^(https?:\/\/)?[^\s/]+\.[a-z]{2,}\//i.test(t)) return null;
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    return null;
  }
}

const onSite = (host: string, site: string) => host === site || host.endsWith(`.${site}`);

/** The platform of a pasted profile link; null for anything else (a bare handle included). */
export function linkPlatformOf(raw: string): FunnelPlatform | null {
  const url = urlOf(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (onSite(host, "tiktok.com")) return "tiktok";
  if (onSite(host, "instagram.com")) return "instagram";
  return null;
}

function tiktok(raw: string): FunnelHandle | null {
  const handle = normalizeHandle(raw);
  return HANDLE_PATTERN.test(handle) ? { platform: "tiktok", handle } : null;
}

function instagram(handle: string): FunnelHandle | null {
  return IG_HANDLE.test(handle) ? { platform: "instagram", handle } : null;
}

export function readHandle(raw: string, picked: FunnelPlatform): FunnelHandle | null {
  const site = linkPlatformOf(raw);
  if (site === "tiktok") return tiktok(raw);
  if (site === "instagram") {
    const first = urlOf(raw)!.pathname.split("/").filter(Boolean)[0]?.toLowerCase() ?? "";
    return IG_NOT_A_PROFILE.has(first) ? null : instagram(first);
  }
  if (urlOf(raw)) return null; // a link to anywhere else
  return picked === "tiktok" ? tiktok(raw) : instagram(raw.trim().replace(/^@/, "").toLowerCase());
}

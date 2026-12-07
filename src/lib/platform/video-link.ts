/**
 * video-link.ts — the ONE answer to "which platform is this video link / handle on?".
 *
 * Client and server import this same function, `parseVideoLink` (composer, thread field, offer hero,
 * simulate intake, /api/analyze, the scraper's dispatch), so the two sides judge a link the same way
 * and cannot drift. Built on `parseSourceUrl` (remix/source-platform.ts),
 * which stays the embed parser; this file adds the rules for a link we will SCRAPE:
 *
 *   - https/http only; exact-or-subdomain host (`evil-tiktok.com`, `instagram.com.evil.io` are not ours);
 *     no space, line break or control character inside (the URL parser drops a line break silently,
 *     so "https://www.tik\ntok.com/…" would otherwise read as tiktok.com).
 *   - TikTok: `/@h/video/{id}` on any TikTok host, the old mobile `/v/{id}.html`, and the shortlinks
 *     `/t/{code}` and `vm.`/`vt.tiktok.com/{code}` (id null: the actor follows the redirect). A profile,
 *     a photo post or the home page is not a video link.
 *   - Instagram: `/reel/`, `/reels/`, `/p/`, `/tv/`, optionally after a username, any query dropped.
 *     `canonicalUrl` is always `https://www.instagram.com/reel/{code}/`.
 *   - YouTube and everything else: null.
 */

import { parseSourceUrl } from "@/lib/remix/source-platform";
import { HANDLE_PATTERN } from "@/lib/posted/posted";

export type VideoPlatform = "tiktok" | "instagram";

export interface VideoLink {
  platform: VideoPlatform;
  /** TikTok's numeric id or Instagram's shortcode. null on a TikTok shortlink (the id is not in the URL). */
  id: string | null;
  /** The link handed to the scraper and hashed by the cache: https, no query, no fragment. */
  canonicalUrl: string;
}

export interface HandleRef {
  /** From the URL when there was one, else the caller's argument, else null (a bare handle). */
  platform: VideoPlatform | null;
  /** Lowercased, no "@". */
  handle: string;
}

/**
 * The video link a run reads, picked by `input_mode`: `video_url` mode → `video_url`, `tiktok_url` mode →
 * `tiktok_url`, any other mode → undefined. Never `video_url ?? tiktok_url`: the schema and the route's gate
 * validate only the field that matches the mode, so a foreign field beside it is unvalidated input.
 */
export function videoLinkOf(input: { input_mode: string; video_url?: string; tiktok_url?: string }): string | undefined {
  if (input.input_mode === "video_url") return input.video_url;
  if (input.input_mode === "tiktok_url") return input.tiktok_url;
  return undefined;
}

export const PLATFORM_LABEL: Record<VideoPlatform, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
};

/** Instagram's own username rule: 1–30 of a-z, 0-9, "." and "_" (lowercased before the test). */
export const INSTAGRAM_HANDLE_PATTERN = /^[a-z0-9._]{1,30}$/;

const MAX_CHARS = 2048;
/** A space, a line break or another control character inside the text. */
const INNER_BREAK = /[\s\u0000-\u001f\u007f]/;
const TIKTOK_ID = /^\d+$/;
const TIKTOK_MOBILE_PAGE = /^(\d+)\.html$/;
/** First path segments on instagram.com that are pages, not accounts. */
const INSTAGRAM_NOT_A_HANDLE = new Set(["p", "reel", "reels", "tv", "explore", "stories", "accounts", "direct"]);

/** Exact host match against the registrable domain (same rule as source-platform.ts). */
function hostIs(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** The text trimmed, when it may be read as a link or handle at all; else null. */
function cleanText(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (text === "" || text.length > MAX_CHARS || INNER_BREAK.test(text)) return null;
  return text;
}

function tiktokLink(url: URL): VideoLink | null {
  const host = url.hostname.toLowerCase();
  const seg = url.pathname.split("/").filter(Boolean);
  const plain = `https://${host}${url.pathname}`;

  // /@handle/video/{id} — anchored on the literal "video" marker, as parseSourceUrl does.
  const v = seg.indexOf("video");
  const id = v >= 0 ? seg[v + 1] : undefined;
  if (id && TIKTOK_ID.test(id)) {
    const owner = v > 0 && seg[v - 1]!.startsWith("@") ? seg[v - 1] : null;
    return {
      platform: "tiktok",
      id,
      canonicalUrl: owner ? `https://www.tiktok.com/${owner}/video/${id}` : plain,
    };
  }

  // m.tiktok.com/v/{id}.html — the old mobile share page.
  const mobile = seg.length === 2 && seg[0] === "v" ? TIKTOK_MOBILE_PAGE.exec(seg[1]!) : null;
  if (mobile) return { platform: "tiktok", id: mobile[1]!, canonicalUrl: plain };

  // Shortlinks: real TikTok, the id is not in the URL, the actor follows the redirect.
  if (seg.length === 2 && seg[0] === "t") return { platform: "tiktok", id: null, canonicalUrl: plain };
  if ((host === "vm.tiktok.com" || host === "vt.tiktok.com") && seg.length === 1) {
    return { platform: "tiktok", id: null, canonicalUrl: plain };
  }

  return null;
}

/**
 * The platform and post a pasted video link points at, or null when it is not a TikTok or
 * Instagram video link. Never throws.
 */
export function parseVideoLink(raw: string | null | undefined): VideoLink | null {
  const text = cleanText(raw);
  if (!text) return null;
  const parsed = parseSourceUrl(text);
  if (!parsed || parsed.platform === "youtube") return null;
  if (parsed.platform === "instagram") {
    if (!parsed.videoId) return null;
    return {
      platform: "instagram",
      id: parsed.videoId,
      canonicalUrl: `https://www.instagram.com/reel/${parsed.videoId}/`,
    };
  }
  // parseSourceUrl already parsed this text, so the constructor cannot throw here.
  return tiktokLink(new URL(text));
}

function handleFits(handle: string, platform: VideoPlatform | null): boolean {
  return platform === "instagram" ? INSTAGRAM_HANDLE_PATTERN.test(handle) : HANDLE_PATTERN.test(handle);
}

/**
 * A creator handle from `@name`, `name`, `tiktok.com/@name` or `instagram.com/name` (scheme optional).
 * The platform comes from the URL when there is one, else from `platform`; a bare handle with no
 * `platform` comes back with `platform: null`. Returns null for anything that is not a handle.
 */
export function parseHandle(raw: string | null | undefined, platform?: VideoPlatform): HandleRef | null {
  const text = cleanText(raw);
  if (!text) return null;

  if (!text.includes("/")) {
    const handle = text.replace(/^@/, "").toLowerCase();
    const p = platform ?? null;
    return handleFits(handle, p) ? { platform: p, handle } : null;
  }

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  const first = url.pathname.split("/").filter(Boolean)[0];
  if (!first) return null;

  if (hostIs(host, "tiktok.com")) {
    if (!first.startsWith("@")) return null;
    const handle = first.slice(1).toLowerCase();
    return handleFits(handle, "tiktok") ? { platform: "tiktok", handle } : null;
  }
  if (hostIs(host, "instagram.com")) {
    const handle = first.toLowerCase();
    if (INSTAGRAM_NOT_A_HANDLE.has(handle)) return null;
    return handleFits(handle, "instagram") ? { platform: "instagram", handle } : null;
  }
  return null;
}

/**
 * True when `url` is an http(s) link on TikTok itself: tiktok.com or any subdomain of it (www, vm,
 * vt, m), whatever the path. Wider than `parseVideoLink` on purpose: a profile or photo link on a
 * TikTok host counts here. Use it to tell "not a TikTok link" apart from "a TikTok link";
 * `parseVideoLink` stays the format gate of /api/analyze.
 */
export function isTikTokHost(url: string): boolean {
  let host: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    host = u.hostname.toLowerCase();
  } catch {
    return false;
  }
  return host === "tiktok.com" || host.endsWith(".tiktok.com");
}

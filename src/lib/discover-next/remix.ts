/**
 * Remix and "Test on my viewers": where each is offered. Pure.
 */

import { parseVideoLink } from "@/lib/platform/video-link";

import { webAddress } from "./video-words";

/**
 * The platforms a library video may be remixed from: TikTok alone. The remix route fetches the source
 * video with the TikTok scraper (`resolveAndRehost` → `resolveVideoUrl`, `clockworks/tiktok-scraper`)
 * whatever platform it is sent, so an Instagram or YouTube link comes back with nothing (seen live). The
 * route's `platform` is the run's target, for the audience's grounding, not the source's.
 */
export const REMIX_PLATFORMS: ReadonlySet<string> = new Set(["tiktok"]);

/** Remix is offered on a video of such a platform with a web address to hand the engine. */
export function remixOffered(platform: string | null | undefined, videoUrl: string | null | undefined): boolean {
  return REMIX_PLATFORMS.has((platform ?? "").trim().toLowerCase()) && webAddress(videoUrl) !== null;
}

/** "Test on my viewers" (funnel spec 3.3): a TikTok or Instagram video whose link the Test's link mode
 *  reads, of the video's own platform (spec 2026-12-07 §2-C). Remix stays TikTok-only (REMIX_PLATFORMS). */
export function testOffered(platform: string | null | undefined, videoUrl: string | null | undefined): boolean {
  const link = parseVideoLink((videoUrl ?? "").trim());
  return link !== null && link.platform === (platform ?? "").trim().toLowerCase();
}

/** The longest brief the Remix sheet takes: the Remix dialog's `MAX_BRIEF` (a client module this
 *  one cannot import; a test pins the two together). */
export const REMIX_BRIEF_MAX = 200;


/**
 * Remix and "Test on my viewers": where each is offered. Pure.
 */

import { TIKTOK_URL_PATTERN } from "@/lib/tiktok-url";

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

/** "Test on my viewers" (funnel spec 3.3): a TikTok video whose link the Test's link mode reads. */
export function testOffered(platform: string | null | undefined, videoUrl: string | null | undefined): boolean {
  return (platform ?? "").trim().toLowerCase() === "tiktok" && TIKTOK_URL_PATTERN.test((videoUrl ?? "").trim());
}

/** The longest brief the Remix sheet takes: the Remix dialog's `MAX_BRIEF` (a client module this
 *  one cannot import; a test pins the two together). */
export const REMIX_BRIEF_MAX = 200;


/**
 * Remix and "Test on my viewers": where each is offered. Pure.
 */

import { parseVideoLink } from "@/lib/platform/video-link";

/**
 * The platforms a library video may be remixed from: TikTok and Instagram (spec 2026-12-07 §3 PR2). The
 * remix route reads the source with the scraper of the link's own platform (`resolveVideoUrl` dispatches:
 * TikTok → clockworks, Instagram → the reel actor) and refuses any other link (`parseVideoLink`). YouTube
 * stays out. The route's `platform` is the run's target, for the audience, not the source's.
 */
export const REMIX_PLATFORMS: ReadonlySet<string> = new Set(["tiktok", "instagram"]);

/** Is this (stored, any case) platform one Remix reads? */
export function remixReadsPlatform(platform: string | null | undefined): boolean {
  return REMIX_PLATFORMS.has((platform ?? "").trim().toLowerCase());
}

/** Remix is offered on a video of such a platform whose link the remix route reads: a TikTok or Instagram
 *  video link of the video's own platform (`parseVideoLink`, the route's gate), as `testOffered` below. */
export function remixOffered(platform: string | null | undefined, videoUrl: string | null | undefined): boolean {
  const link = parseVideoLink((videoUrl ?? "").trim());
  return remixReadsPlatform(platform) && link !== null && link.platform === (platform ?? "").trim().toLowerCase();
}

/** "Test on my viewers" (funnel spec 3.3): a TikTok or Instagram video whose link the Test's link mode
 *  reads, of the video's own platform (spec 2026-12-07 §2-C). Remix reads the same two (REMIX_PLATFORMS). */
export function testOffered(platform: string | null | undefined, videoUrl: string | null | undefined): boolean {
  const link = parseVideoLink((videoUrl ?? "").trim());
  return link !== null && link.platform === (platform ?? "").trim().toLowerCase();
}

/** The longest brief the Remix sheet takes: the Remix dialog's `MAX_BRIEF` (a client module this
 *  one cannot import; a test pins the two together). */
export const REMIX_BRIEF_MAX = 200;


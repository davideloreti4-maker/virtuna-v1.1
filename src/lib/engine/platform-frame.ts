// src/lib/engine/platform-frame.ts
/**
 * platform-frame.ts — the words a prompt uses for the platform a video is watched on, and which
 * platform a run is (spec 2026-12-07 §2-D).
 *
 * TikTok renders exactly the words the prompts always used, so a TikTok run's prompts stay
 * byte-identical (guard: __tests__/platform-prompts.test.ts). Instagram renders "Instagram Reels"
 * for the feed and "Instagram Reel" for one video. Only the NAME changes: the viewer model (hook
 * window, what counts as a stop) is the same for both — a real Instagram behaviour model is its own
 * spec, after parity ships.
 */
import type { VideoPlatform } from "@/lib/platform/video-link";

export const PLATFORM_FRAME = {
  tiktok: { feed: "TikTok", video: "TikTok" },
  instagram: { feed: "Instagram Reels", video: "Instagram Reel" },
} as const satisfies Record<VideoPlatform, { feed: string; video: string }>;

/** One video, as a noun: "TikTok video" (the prompts' words) / "Instagram Reel" (a Reel is a video). */
export function oneVideo(platform: VideoPlatform): string {
  return platform === "tiktok" ? `${PLATFORM_FRAME.tiktok.video} video` : PLATFORM_FRAME[platform].video;
}

/** The indefinite article that reads right before a name: "a TikTok", "an Instagram Reels". */
export function withArticle(name: string): string {
  return /^[aeiou]/i.test(name) ? `an ${name}` : `a ${name}`;
}

export interface RunPlatformInput {
  input_mode: "text" | "tiktok_url" | "video_url" | "video_upload";
  /** The parsed link's platform (`parseVideoLink(link)?.platform`); null without a parsable link. */
  linkPlatform: VideoPlatform | null;
  /** `platform` as the request sent it. Honoured for an upload only. */
  requested: VideoPlatform | null | undefined;
  /** `audiences.platform` of the audience the run is tested on (tiktok | instagram | youtube | custom). */
  audiencePlatform: string | null | undefined;
}

/**
 * The run's platform. A link is always its own platform (anything sent is ignored); an upload is
 * what the client sent, else its audience's platform when that is Instagram; text and everything
 * else is TikTok.
 */
export function resolveRunPlatform(input: RunPlatformInput): VideoPlatform {
  switch (input.input_mode) {
    case "video_url":
    case "tiktok_url":
      return input.linkPlatform ?? "tiktok";
    case "video_upload":
      if (input.requested) return input.requested;
      return input.audiencePlatform === "instagram" ? "instagram" : "tiktok";
    case "text":
    default:
      // Zod's enum guards input_mode at the boundary; a value cast past it is still a TikTok run, never undefined.
      return "tiktok";
  }
}

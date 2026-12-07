// src/lib/engine/__tests__/platform-frame.test.ts
import { describe, expect, it } from "vitest";
import {
  PLATFORM_FRAME,
  oneVideo,
  resolveRunPlatform,
  withArticle,
  type RunPlatformInput,
} from "../platform-frame";

describe("PLATFORM_FRAME — the words a prompt uses for where the video is watched", () => {
  it("TikTok keeps the exact words the prompts always used", () => {
    expect(PLATFORM_FRAME.tiktok).toEqual({ feed: "TikTok", video: "TikTok" });
    expect(oneVideo("tiktok")).toBe("TikTok video");
    expect(withArticle(PLATFORM_FRAME.tiktok.feed)).toBe("a TikTok");
  });

  it("Instagram is the Reels feed, and one video is a Reel", () => {
    expect(PLATFORM_FRAME.instagram).toEqual({ feed: "Instagram Reels", video: "Instagram Reel" });
    expect(oneVideo("instagram")).toBe("Instagram Reel");
    expect(withArticle(PLATFORM_FRAME.instagram.feed)).toBe("an Instagram Reels");
  });
});

describe("resolveRunPlatform — which platform a run is", () => {
  const cases: Array<[string, RunPlatformInput, "tiktok" | "instagram"]> = [
    ["an Instagram link is Instagram, whatever was asked", { input_mode: "video_url", linkPlatform: "instagram", requested: "tiktok", audiencePlatform: "tiktok" }, "instagram"],
    ["a TikTok link is TikTok, whatever was asked", { input_mode: "video_url", linkPlatform: "tiktok", requested: "instagram", audiencePlatform: "instagram" }, "tiktok"],
    ["an older client's tiktok_url holding an Instagram link is Instagram", { input_mode: "tiktok_url", linkPlatform: "instagram", requested: null, audiencePlatform: null }, "instagram"],
    ["an older client's TikTok link on an Instagram audience is TikTok", { input_mode: "tiktok_url", linkPlatform: "tiktok", requested: undefined, audiencePlatform: "instagram" }, "tiktok"],
    ["a link that did not parse is TikTok", { input_mode: "video_url", linkPlatform: null, requested: "instagram", audiencePlatform: "instagram" }, "tiktok"],
    ["an upload sent as Instagram is Instagram", { input_mode: "video_upload", linkPlatform: null, requested: "instagram", audiencePlatform: "tiktok" }, "instagram"],
    ["an upload sent as TikTok is TikTok, even on an Instagram audience", { input_mode: "video_upload", linkPlatform: null, requested: "tiktok", audiencePlatform: "instagram" }, "tiktok"],
    ["an upload with nothing sent takes an Instagram audience's platform", { input_mode: "video_upload", linkPlatform: null, requested: undefined, audiencePlatform: "instagram" }, "instagram"],
    ["an upload on a TikTok audience is TikTok", { input_mode: "video_upload", linkPlatform: null, requested: undefined, audiencePlatform: "tiktok" }, "tiktok"],
    ["an upload on a custom audience is TikTok", { input_mode: "video_upload", linkPlatform: null, requested: null, audiencePlatform: "custom" }, "tiktok"],
    ["an upload on a YouTube audience is TikTok", { input_mode: "video_upload", linkPlatform: null, requested: null, audiencePlatform: "youtube" }, "tiktok"],
    ["an upload on General (no audience) is TikTok", { input_mode: "video_upload", linkPlatform: null, requested: null, audiencePlatform: null }, "tiktok"],
    ["text is TikTok, whatever was asked or pinned", { input_mode: "text", linkPlatform: null, requested: "instagram", audiencePlatform: "instagram" }, "tiktok"],
  ];

  it.each(cases)("%s", (_what, input, expected) => {
    expect(resolveRunPlatform(input)).toBe(expected);
  });

  it("a mode the switch does not know (a cast past the type) is TikTok, never undefined", () => {
    const unknownMode = { input_mode: "carrier_pigeon", linkPlatform: "instagram", requested: "instagram", audiencePlatform: "instagram" };
    expect(resolveRunPlatform(unknownMode as unknown as RunPlatformInput)).toBe("tiktok");
  });
});

/**
 * Unit tests for AnalysisInputSchema — mode enum, default, and remix+text refine.
 * Task 1 (RED): these tests fail against the current schema (no mode field yet).
 * Phase 02-01, REMIX-01/REMIX-02.
 */
import { describe, it, expect } from "vitest";
import { AnalysisInputSchema } from "@/lib/engine/types";

describe("AnalysisInputSchema — mode field", () => {
  it("accepts mode='remix' with tiktok_url input_mode", () => {
    const result = AnalysisInputSchema.parse({
      input_mode: "tiktok_url",
      tiktok_url: "https://www.tiktok.com/@creator/video/1234567890",
      content_type: "video",
      mode: "remix",
    });
    expect(result.mode).toBe("remix");
  });

  it("defaults mode to 'score' when omitted", () => {
    const result = AnalysisInputSchema.parse({
      input_mode: "tiktok_url",
      tiktok_url: "https://www.tiktok.com/@creator/video/1234567890",
      content_type: "video",
    });
    expect(result.mode).toBe("score");
  });

  it("rejects mode='remix' combined with input_mode='text' (refine)", () => {
    expect(() =>
      AnalysisInputSchema.parse({
        input_mode: "text",
        content_text: "some hook idea",
        content_type: "video",
        mode: "remix",
      })
    ).toThrow("Remix mode requires a video or link source, not text");
  });

  it("rejects invalid mode enum value", () => {
    expect(() =>
      AnalysisInputSchema.parse({
        input_mode: "tiktok_url",
        tiktok_url: "https://www.tiktok.com/@creator/video/1234567890",
        content_type: "video",
        mode: "bogus",
      })
    ).toThrow();
  });

  it("accepts mode='score' with video_upload input_mode", () => {
    const result = AnalysisInputSchema.parse({
      input_mode: "video_upload",
      video_storage_path: "user-abc/video.mp4",
      content_type: "video",
      mode: "score",
    });
    expect(result.mode).toBe("score");
  });

  it("accepts mode='remix' with video_upload input_mode", () => {
    const result = AnalysisInputSchema.parse({
      input_mode: "video_upload",
      video_storage_path: "user-abc/viral.mp4",
      content_type: "video",
      mode: "remix",
    });
    expect(result.mode).toBe("remix");
  });
});

describe("AnalysisInputSchema — video_url (spec 2026-12-07 §2-C)", () => {
  const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==";

  it("accepts an Instagram reel link", () => {
    const result = AnalysisInputSchema.parse({ input_mode: "video_url", video_url: REEL, content_type: "video" });
    expect(result.input_mode).toBe("video_url");
    expect(result.video_url).toBe(REEL);
  });

  it("accepts a TikTok video link", () => {
    const result = AnalysisInputSchema.parse({
      input_mode: "video_url",
      video_url: "https://www.tiktok.com/@creator/video/1234567890",
      content_type: "video",
    });
    expect(result.input_mode).toBe("video_url");
  });

  it("refuses video_url mode with no link", () => {
    expect(() => AnalysisInputSchema.parse({ input_mode: "video_url", content_type: "video" })).toThrow(
      "Required field missing for selected input_mode",
    );
  });

  it("refuses a link that is not TikTok or Instagram", () => {
    expect(() =>
      AnalysisInputSchema.parse({
        input_mode: "video_url",
        video_url: "https://www.youtube.com/shorts/dQw4w9WgXcQ",
        content_type: "video",
      }),
    ).toThrow("Paste a TikTok or Instagram video link.");
  });

  it("still accepts tiktok_url from older clients", () => {
    const result = AnalysisInputSchema.parse({
      input_mode: "tiktok_url",
      tiktok_url: "https://www.tiktok.com/@creator/video/1234567890",
      content_type: "video",
    });
    expect(result.input_mode).toBe("tiktok_url");
  });

  it("takes an optional platform of tiktok or instagram, nothing else", () => {
    const upload = { input_mode: "video_upload", video_storage_path: "user-abc/clip.mp4", content_type: "video" };
    expect(AnalysisInputSchema.parse({ ...upload, platform: "instagram" }).platform).toBe("instagram");
    expect(AnalysisInputSchema.parse(upload).platform).toBeUndefined();
    expect(() => AnalysisInputSchema.parse({ ...upload, platform: "youtube" })).toThrow();
  });
});

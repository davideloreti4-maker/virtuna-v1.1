/**
 * The mp4 allow-list both resolvers check. Real hosts: Apify's key-value store, TikTok's CDNs, and
 * the two Instagram CDNs the 2026-12-07 probe's `videoUrl`s came from. Pure unit.
 */
import { describe, expect, it } from "vitest";

import { isAllowedMp4Host } from "../media-hosts";

describe("isAllowedMp4Host", () => {
  it.each([
    "https://api.apify.com/v2/key-value-stores/kv1/records/video-1.mp4?signature=abc",
    "https://v16-webapp.tiktokcdn.com/video-1.mp4",
    "https://v16m.tiktokcdn-us.com/video-1.mp4",
    "https://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4?oe=6B18B1F4",
    "https://instagram.flov2-1.fna.fbcdn.net/v/t16/Dgh9rnOB1TS.mp4?oe=6B18B1F4",
  ])("allows %s", (url) => {
    expect(isAllowedMp4Host(url)).toBe(true);
  });

  it.each([
    "http://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4",
    "https://cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4",
    "https://fbcdn.net/v/t16/Dgh9RgKBJN2.mp4",
    "https://evil-fbcdn.net/v/t16/x.mp4",
    "https://scontent.cdninstagram.com.evil.io/x.mp4",
    "https://www.instagram.com/reel/DgkqUK1xkF0/",
    "https://127.0.0.1/video.mp4",
    "https://192.168.1.1/video.mp4",
    "file:///etc/passwd",
    "not a url",
  ])("refuses %s", (url) => {
    expect(isAllowedMp4Host(url)).toBe(false);
  });
});

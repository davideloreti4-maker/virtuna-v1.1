/**
 * Real link shapes only: every string is a form a creator pastes, the corpus holds, or an attack
 * the old gates were written against (posted.test.ts AGREE table, source-platform.test.ts). Pure
 * unit, no stand-ins.
 */
import { describe, expect, it } from "vitest";

import {
  PLATFORM_LABEL,
  parseHandle,
  parseVideoLink,
  videoLinkOf,
  type HandleRef,
  type VideoLink,
} from "../video-link";

const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";
const reel = (id = "DgkqUK1xkF0"): VideoLink => ({
  platform: "instagram",
  id,
  canonicalUrl: `https://www.instagram.com/reel/${id}/`,
});

describe("parseVideoLink — TikTok (every form /api/analyze or Remix accepts today keeps working)", () => {
  it.each<[string, VideoLink]>([
    [
      "https://www.tiktok.com/@zachking/video/7386776370245815560",
      { platform: "tiktok", id: "7386776370245815560", canonicalUrl: "https://www.tiktok.com/@zachking/video/7386776370245815560" },
    ],
    [
      "https://www.tiktok.com/@a.b_c/video/7386776370245815560/?is_from_webapp=1&sender_device=pc",
      { platform: "tiktok", id: "7386776370245815560", canonicalUrl: "https://www.tiktok.com/@a.b_c/video/7386776370245815560" },
    ],
    ["https://tiktok.com/@x/video/123456789", { platform: "tiktok", id: "123456789", canonicalUrl: "https://www.tiktok.com/@x/video/123456789" }],
    ["http://www.tiktok.com/@x/video/123456789", { platform: "tiktok", id: "123456789", canonicalUrl: "https://www.tiktok.com/@x/video/123456789" }],
    ["https://WWW.TIKTOK.COM/@x/video/123456789", { platform: "tiktok", id: "123456789", canonicalUrl: "https://www.tiktok.com/@x/video/123456789" }],
    ["https://m.tiktok.com/@x/video/123456789", { platform: "tiktok", id: "123456789", canonicalUrl: "https://www.tiktok.com/@x/video/123456789" }],
    [
      "https://m.tiktok.com/v/7301444403323456789.html",
      { platform: "tiktok", id: "7301444403323456789", canonicalUrl: "https://m.tiktok.com/v/7301444403323456789.html" },
    ],
    ["https://vm.tiktok.com/ZMhKQwPqR/", { platform: "tiktok", id: null, canonicalUrl: "https://vm.tiktok.com/ZMhKQwPqR/" }],
    ["https://vt.tiktok.com/ZSmadeup2/", { platform: "tiktok", id: null, canonicalUrl: "https://vt.tiktok.com/ZSmadeup2/" }],
    ["https://www.tiktok.com/t/ZTRabcdef/", { platform: "tiktok", id: null, canonicalUrl: "https://www.tiktok.com/t/ZTRabcdef/" }],
    ["  https://vm.tiktok.com/ZMhKQwPqR/  ", { platform: "tiktok", id: null, canonicalUrl: "https://vm.tiktok.com/ZMhKQwPqR/" }],
    // The exact links the remix route, composer, discover-next/remix and sim-door suites send today.
    ["https://vm.tiktok.com/ZMabc123/", { platform: "tiktok", id: null, canonicalUrl: "https://vm.tiktok.com/ZMabc123/" }],
    ["https://vt.tiktok.com/ZSabc123/", { platform: "tiktok", id: null, canonicalUrl: "https://vt.tiktok.com/ZSabc123/" }],
    [
      "https://m.tiktok.com/v/7301234567890123456.html",
      { platform: "tiktok", id: "7301234567890123456", canonicalUrl: "https://m.tiktok.com/v/7301234567890123456.html" },
    ],
    [
      "https://tiktok.com/@braedan.health/video/1",
      { platform: "tiktok", id: "1", canonicalUrl: "https://www.tiktok.com/@braedan.health/video/1" },
    ],
  ])("%s", (raw, expected) => {
    expect(parseVideoLink(raw)).toEqual(expected);
  });
});

describe("parseVideoLink — Instagram", () => {
  it.each<[string, VideoLink]>([
    [REEL, reel()],
    ["https://www.instagram.com/reels/DgkqUK1xkF0/", reel()],
    ["https://www.instagram.com/p/DgkqUK1xkF0/", reel()],
    ["https://www.instagram.com/tv/DgkqUK1xkF0/", reel()],
    ["https://www.instagram.com/zachking/reel/DgkqUK1xkF0/", reel()],
    ["https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==", reel()],
    ["https://instagram.com/reel/DgkqUK1xkF0", reel()],
    ["http://www.instagram.com/p/DgAng-EhZZ6/", reel("DgAng-EhZZ6")],
    ["https://www.instagram.com/reel/DgRkKApBhG_/", reel("DgRkKApBhG_")],
  ])("%s", (raw, expected) => {
    expect(parseVideoLink(raw)).toEqual(expected);
  });
});

describe("parseVideoLink — everything else is null", () => {
  it.each([
    "https://evil-tiktok.com/@x/video/123456789",
    "https://www.tiktok.com.evil.io/@x/video/123456789",
    "https://tiktok.com.example.org/@creator/video/1",
    "https://www.tiktok.com./@x/video/123456789",
    "https://www.instagram.com.evil.io/reel/DgkqUK1xkF0/",
    "https://evil-instagram.com/reel/DgkqUK1xkF0/",
    "https://www.tiktok.com/@zachking",
    "https://www.tiktok.com/@x/photo/7386776370245815560",
    "https://www.tiktok.com/",
    "https://www.instagram.com/zachking/",
    "https://www.instagram.com/explore/",
    "https://www.youtube.com/shorts/abc123DEF45",
    "https://youtu.be/abc123DEF45",
    "javascript:alert(1)",
    "javascript://www.tiktok.com/%0Aalert(1)",
    "data:text/html,https://www.tiktok.com/",
    "ftp://www.tiktok.com/@x/video/123456789",
    "www.tiktok.com/@x/video/123456789",
    "https://www.tik\ntok.com/@x/video/123456789",
    "https://www.instagram.com/reel/DgkqUK1xkF0/ and more",
    "not a link",
    "",
    "   ",
  ])("%j", (raw) => {
    expect(parseVideoLink(raw)).toBeNull();
  });

  it("null and undefined", () => {
    expect(parseVideoLink(null)).toBeNull();
    expect(parseVideoLink(undefined)).toBeNull();
  });
});

describe("parseHandle", () => {
  it.each<[string, "tiktok" | "instagram" | undefined, HandleRef]>([
    ["@zachking", undefined, { platform: null, handle: "zachking" }],
    ["zachking", "instagram", { platform: "instagram", handle: "zachking" }],
    ["@Zach.King_", "instagram", { platform: "instagram", handle: "zach.king_" }],
    ["  @ZachKing ", "tiktok", { platform: "tiktok", handle: "zachking" }],
    ["https://www.tiktok.com/@zachking", undefined, { platform: "tiktok", handle: "zachking" }],
    ["https://www.tiktok.com/@zachking/video/7386776370245815560", undefined, { platform: "tiktok", handle: "zachking" }],
    // The URL's platform wins over the argument.
    ["tiktok.com/@zachking", "instagram", { platform: "tiktok", handle: "zachking" }],
    ["https://www.instagram.com/zachking/", undefined, { platform: "instagram", handle: "zachking" }],
    ["instagram.com/ZachKing?igsh=abc", "tiktok", { platform: "instagram", handle: "zachking" }],
    ["a".repeat(31), "tiktok", { platform: "tiktok", handle: "a".repeat(31) }],
  ])("%j (%s)", (raw, platform, expected) => {
    expect(parseHandle(raw, platform)).toEqual(expected);
  });

  it.each<[string, "tiktok" | "instagram" | undefined]>([
    ["a".repeat(31), "instagram"], // Instagram allows 30
    ["a".repeat(51), "tiktok"], // TikTok's HANDLE_PATTERN allows 50
    ["zach king", undefined],
    ["zach-king", "instagram"],
    ["@", undefined],
    ["", undefined],
    ["https://www.instagram.com/reel/DgkqUK1xkF0/", undefined], // a reel link is not an account
    ["https://www.instagram.com/p/DgkqUK1xkF0/", undefined],
    ["https://www.tiktok.com/t/ZTRabcdef/", undefined],
    ["https://www.youtube.com/@mkbhd", undefined],
    ["https://evil-instagram.com/zachking", undefined],
    ["javascript:alert(1)", undefined],
  ])("refuses %j (%s)", (raw, platform) => {
    expect(parseHandle(raw, platform)).toBeNull();
  });
});

describe("PLATFORM_LABEL", () => {
  it("names both platforms the way the copy does", () => {
    expect(PLATFORM_LABEL).toEqual({ tiktok: "TikTok", instagram: "Instagram" });
  });
});

describe("videoLinkOf — the link a run reads is picked by input_mode, never by which field is filled", () => {
  const TT = "https://www.tiktok.com/@zachking/video/7386776370245815560";
  it.each<[string, { input_mode: string; video_url?: string; tiktok_url?: string }, string | undefined]>([
    ["video_url mode", { input_mode: "video_url", video_url: REEL }, REEL],
    ["tiktok_url mode", { input_mode: "tiktok_url", tiktok_url: TT }, TT],
    ["tiktok_url mode ignores a foreign video_url", { input_mode: "tiktok_url", tiktok_url: TT, video_url: REEL }, TT],
    ["video_url mode ignores a foreign tiktok_url", { input_mode: "video_url", video_url: REEL, tiktok_url: TT }, REEL],
    ["video_url mode with no video_url", { input_mode: "video_url", tiktok_url: TT }, undefined],
    ["text mode", { input_mode: "text", video_url: REEL, tiktok_url: TT }, undefined],
    ["video_upload mode", { input_mode: "video_upload", video_url: REEL }, undefined],
  ])("%s", (_name, input, expected) => {
    expect(videoLinkOf(input)).toBe(expected);
  });
});

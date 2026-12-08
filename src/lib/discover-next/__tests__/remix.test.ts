/** @vitest-environment happy-dom */

/**
 * Remix and "Test on my viewers": where each is offered, the brief's cap (the dialog's own, imported
 * here only to pin it), and the Test's words. happy-dom only because the two components imported to pin their values are client
 * modules; nothing is rendered.
 */
import { describe, expect, it } from "vitest";

import { MAX_BRIEF } from "@/components/discover/remix-brief-dialog";

import { DISCOVER_STRINGS } from "../discover-words";
import { REMIX_BRIEF_MAX, REMIX_PLATFORMS, remixOffered, remixReadsPlatform, testOffered } from "../remix";

describe("REMIX_PLATFORMS", () => {
  it("holds TikTok and Instagram: the remix route reads each with its own scraper (spec 2026-12-07 §3 PR2)", () => {
    expect([...REMIX_PLATFORMS]).toEqual(["tiktok", "instagram"]);
  });

  it("remixReadsPlatform: in any case, YouTube and others not", () => {
    expect(remixReadsPlatform("TikTok")).toBe(true);
    expect(remixReadsPlatform(" instagram ")).toBe(true);
    expect(remixReadsPlatform("youtube")).toBe(false);
    expect(remixReadsPlatform(null)).toBe(false);
  });
});

describe("remixOffered", () => {
  it("a TikTok video with its TikTok link", () => {
    expect(remixOffered("tiktok", "https://www.tiktok.com/@jay.makes/video/7301234567890123456")).toBe(true);
    expect(remixOffered("TikTok", " https://vm.tiktok.com/ZMabc123/ ")).toBe(true);
  });

  it("an Instagram reel with its Instagram link (the library's 333 are all /reel/)", () => {
    expect(remixOffered("instagram", "https://www.instagram.com/reel/DgkqUK1xkF0/")).toBe(true);
    expect(remixOffered("Instagram", "https://www.instagram.com/p/DgkqUK1xkF0/")).toBe(true);
  });

  it("a link of another platform than the video's: not offered (it would remix another video)", () => {
    expect(remixOffered("instagram", "https://www.tiktok.com/@jay.makes/video/7301234567890123456")).toBe(false);
    expect(remixOffered("tiktok", "https://www.instagram.com/reel/DgkqUK1xkF0/")).toBe(false);
  });

  it("YouTube and others: not offered", () => {
    expect(remixOffered("youtube", "https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe(false);
    expect(remixOffered("vimeo", "https://vimeo.com/1")).toBe(false);
    expect(remixOffered(null, "https://www.tiktok.com/@jay.makes/video/7301234567890123456")).toBe(false);
  });

  it("no link the route reads: not offered", () => {
    expect(remixOffered("tiktok", null)).toBe(false);
    expect(remixOffered("tiktok", "")).toBe(false);
    expect(remixOffered("tiktok", "javascript:alert(1)")).toBe(false);
    expect(remixOffered("tiktok", "not a link")).toBe(false);
    expect(remixOffered("tiktok", "https://www.tiktok.com/@jay.makes")).toBe(false);
  });
});

describe("the brief's cap", () => {
  it("is the Remix dialog's", () => {
    expect(REMIX_BRIEF_MAX).toBe(200);
    expect(REMIX_BRIEF_MAX).toBe(MAX_BRIEF);
  });
});


describe("Test on my viewers is offered", () => {
  it("on a TikTok video with a TikTok link", () => {
    expect(testOffered("tiktok", "https://www.tiktok.com/@a/video/1")).toBe(true);
    expect(testOffered("TikTok", " https://vm.tiktok.com/x/ ")).toBe(true);
  });
  it("on an Instagram reel too (spec 2026-12-07 §2-C), its own platform's link only", () => {
    expect(testOffered("instagram", "https://www.instagram.com/reel/DgkqUK1xkF0/")).toBe(true);
    expect(testOffered("Instagram", "https://www.instagram.com/p/DgkqUK1xkF0/")).toBe(true);
    expect(testOffered("instagram", "https://www.tiktok.com/@a/video/1")).toBe(false);
  });
  it("not elsewhere", () => {
    expect(testOffered("youtube", "https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe(false);
    expect(testOffered("tiktok", null)).toBe(false);
    expect(testOffered("tiktok", "https://example.com/v")).toBe(false);
  });
  it("its words are the action alone: no price, no credits", () => {
    expect(DISCOVER_STRINGS.video.test).toBe("Test on my viewers");
  });
});

/** @vitest-environment happy-dom */

/**
 * Remix and "Test on my viewers": where each is offered, the brief's cap (the dialog's own, imported
 * here only to pin it), and the Test's words. happy-dom only because the two components imported to pin their values are client
 * modules; nothing is rendered.
 */
import { describe, expect, it } from "vitest";

import { MAX_BRIEF } from "@/components/discover/remix-brief-dialog";

import { DISCOVER_STRINGS } from "../discover-words";
import { REMIX_BRIEF_MAX, REMIX_PLATFORMS, remixOffered, testOffered } from "../remix";

describe("REMIX_PLATFORMS", () => {
  it("holds TikTok alone: the remix route fetches the source video with the TikTok scraper, whatever platform it is sent", () => {
    expect([...REMIX_PLATFORMS]).toEqual(["tiktok"]);
  });
});

describe("remixOffered", () => {
  it("a platform in the set with a web address", () => {
    expect(remixOffered("tiktok", "https://www.tiktok.com/@jay.makes/video/1")).toBe(true);
  });

  it("Instagram and YouTube: not offered (their remix returned nothing)", () => {
    expect(remixOffered("instagram", "https://www.instagram.com/reel/abc/")).toBe(false);
    expect(remixOffered("youtube", "https://www.youtube.com/shorts/abc")).toBe(false);
  });

  it("the platform as stored in another case", () => {
    expect(remixOffered("TikTok", "https://www.tiktok.com/@jay.makes/video/1")).toBe(true);
  });

  it("another platform, or none: not offered", () => {
    expect(remixOffered("vimeo", "https://vimeo.com/1")).toBe(false);
    expect(remixOffered(null, "https://www.tiktok.com/@jay.makes/video/1")).toBe(false);
  });

  it("no web address: not offered", () => {
    expect(remixOffered("tiktok", null)).toBe(false);
    expect(remixOffered("tiktok", "")).toBe(false);
    expect(remixOffered("tiktok", "javascript:alert(1)")).toBe(false);
    expect(remixOffered("tiktok", "not a link")).toBe(false);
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

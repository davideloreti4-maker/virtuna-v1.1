import { describe, expect, it } from "vitest";
import { readHandle } from "../handle";

const PICKED = ["tiktok", "instagram"] as const;

/** A link that is not a profile reads as nothing, with a platform picked or none. */
function expectNotAProfile(raw: string) {
  for (const picked of PICKED) expect(readHandle(raw, picked), `${raw} (picked: ${picked})`).toBeNull();
  expect(readHandle(raw), raw).toBeNull();
}

/** A profile link reads as this handle on its own platform, whatever was picked, or with none. */
function expectProfile(raw: string, platform: "tiktok" | "instagram", handle: string) {
  for (const picked of PICKED) expect(readHandle(raw, picked), `${raw} (picked: ${picked})`).toEqual({ platform, handle });
  expect(readHandle(raw), raw).toEqual({ platform, handle });
}

describe("readHandle with a platform picked (the unreadable card: the funnel's)", () => {
  it("a handle typed with or without @ takes the picked platform", () => {
    expect(readHandle("@Nia.Tests", "tiktok")).toEqual({ platform: "tiktok", handle: "nia.tests" });
    expect(readHandle(" nia_tests ", "instagram")).toEqual({ platform: "instagram", handle: "nia_tests" });
  });
  it("a pasted profile link sets the platform, whatever was picked", () => {
    expect(readHandle("https://www.tiktok.com/@zachking?lang=en", "instagram")).toEqual({ platform: "tiktok", handle: "zachking" });
    expect(readHandle("tiktok.com/@zachking/video/7312345678901234567", "instagram")).toEqual({ platform: "tiktok", handle: "zachking" });
    expect(readHandle("https://www.instagram.com/zachking/?igsh=abc", "tiktok")).toEqual({ platform: "instagram", handle: "zachking" });
    expect(readHandle("instagram.com/zachking", "tiktok")).toEqual({ platform: "instagram", handle: "zachking" });
  });
  it("not a handle", () => {
    expect(readHandle("", "tiktok")).toBeNull();
    expect(readHandle("two words", "tiktok")).toBeNull();
    expect(readHandle("https://www.instagram.com/reel/C9xYz/", "tiktok")).toBeNull();
    expect(readHandle("a".repeat(31), "instagram")).toBeNull();
    expect(readHandle("https://evil-tiktok.com/@x", "instagram")).toEqual(null);
  });
  it("text around a link is not a handle (no link is dug out of a sentence)", () => {
    expect(readHandle("check tiktok.com/foryou", "tiktok")).toBeNull();
  });
  it("a line break inside a link is not dropped into a handle (the app's parseHandle rule)", () => {
    expectNotAProfile("instagram.com/zach\nking");
    expectNotAProfile("https://www.tik\ntok.com/@zachking");
  });
});

describe("readHandle with no platform picked (the landing's field: the platform is asked after the @, owner 2026-12-08)", () => {
  it("a handle typed with or without @ keeps no platform", () => {
    expect(readHandle("@Nia.Tests")).toEqual({ handle: "nia.tests" });
    expect(readHandle(" nia_tests ")?.platform).toBeUndefined();
  });
  it("takes a handle valid on either platform: TikTok's rule, which holds Instagram's", () => {
    expect(readHandle("a".repeat(30))).toEqual({ handle: "a".repeat(30) });
    // too long for Instagram, still a TikTok handle: the platform card and the build route tell later
    expect(readHandle("a".repeat(50))).toEqual({ handle: "a".repeat(50) });
    expect(readHandle("a".repeat(51))).toBeNull();
    expect(readHandle("two words")).toBeNull();
    expect(readHandle("")).toBeNull();
  });
  it("a pasted profile link names its platform", () => {
    expect(readHandle("https://www.tiktok.com/@ZachKing?lang=en")).toEqual({ platform: "tiktok", handle: "zachking" });
    expect(readHandle("instagram.com/zachking")).toEqual({ platform: "instagram", handle: "zachking" });
    expect(readHandle("https://www.instagram.com/reel/C9xYz/")).toBeNull();
    expect(readHandle("vm.tiktok.com/ZMabc123")).toBeNull();
  });
});

describe("TikTok links: a profile only on tiktok.com, www. and m., with the path /@handle", () => {
  const hosts = ["tiktok.com", "www.tiktok.com", "m.tiktok.com"];
  const notProfiles = [
    "/foryou",
    "/foryou?lang=en",
    "/explore",
    "/discover/funny-cats",
    "/tag/fyp",
    "/music/x-123",
    "/search?q=cats",
    "/live",
    "/following",
    "/login",
    "/embed/v2/7310000000000000000",
    "/v/7310000000000000000.html",
  ];
  it("share links read as nothing", () => {
    for (const raw of ["https://vm.tiktok.com/ZMabc123/", "vm.tiktok.com/ZMabc123", "https://vt.tiktok.com/ZSabc123/", "tiktok.com/t/ZTabc123/"])
      expectNotAProfile(raw);
  });
  it("non-profile paths read as nothing, on every profile host, with or without the scheme", () => {
    for (const host of hosts) for (const path of notProfiles) {
      expectNotAProfile(`https://${host}${path}`);
      expectNotAProfile(`${host}${path}`);
    }
  });
  it("an @ later in the path or in the query is not a profile", () => {
    expectNotAProfile("tiktok.com/foo/@zachking");
    expectNotAProfile("tiktok.com/redirect?url=tiktok.com/@evil");
  });
  it("other tiktok.com subdomains read as nothing", () => {
    for (const raw of ["support.tiktok.com/en/x", "newsroom.tiktok.com/en-us/", "ads.tiktok.com/business/"]) expectNotAProfile(raw);
  });
  it("a handle with a character TikTok does not allow is not cut short", () => {
    expectNotAProfile("tiktok.com/@zach-king");
    expectNotAProfile("tiktok.com/@");
    expectNotAProfile("https://www.tiktok.com/@/");
  });
  it("host and handle in any case read as the lower-case handle", () => {
    expectProfile("https://WWW.TIKTOK.COM/@ZachKing", "tiktok", "zachking");
    expectProfile("https://www.TikTok.com/@x", "tiktok", "x");
    expectProfile("Tiktok.com/@x", "tiktok", "x");
  });
  it("query strings, trailing slashes, fragments, http, and a video or photo under the profile all read as the handle", () => {
    for (const raw of [
      "https://www.tiktok.com/@x?lang=en&is_from_webapp=1",
      "tiktok.com/@x/",
      "https://www.tiktok.com/@x#top",
      "http://www.tiktok.com/@x",
      "m.tiktok.com/@x",
      "https://www.tiktok.com/@x/video/7310000000000000000",
      "https://www.tiktok.com/@x/photo/7310000000000000000",
    ])
      expectProfile(raw, "tiktok", "x");
  });
});

describe("Instagram links: a profile only on instagram.com, www. and m., outside the reserved paths", () => {
  const reserved = [
    "p", "reel", "reels", "tv", "stories", "explore", "accounts", "direct", "about", "legal", "developer", "challenge",
    "web", "s", "ar", "create", "oauth", "emails", "session", "your_activity", "privacy", "terms", "graphql", "api",
    "static", "locations", "audio",
  ];
  it("profile links on each profile host read as the handle", () => {
    expectProfile("https://m.instagram.com/zachking/", "instagram", "zachking");
    expectProfile("www.instagram.com/ZachKing", "instagram", "zachking");
    expectProfile("instagram.com/zachking", "instagram", "zachking");
  });
  it("other hosts and subdomains read as nothing", () => {
    expectNotAProfile("help.instagram.com/123");
    expectNotAProfile("about.instagram.com/blog");
    expectNotAProfile("https://instagram.com.evil.com/zachking");
  });
  it("each reserved path reads as nothing", () => {
    for (const seg of reserved) {
      expectNotAProfile(`https://www.instagram.com/${seg}/C9xYz/`);
      expectNotAProfile(`instagram.com/${seg}`);
    }
    expectNotAProfile("https://www.instagram.com/Reel/C9xYz/");
  });
  it("the app-open link /_u/<handle> reads its second segment", () => {
    expectProfile("instagram.com/_u/zachking", "instagram", "zachking");
    expectProfile("https://www.instagram.com/_u/ZachKing/", "instagram", "zachking");
    expectNotAProfile("instagram.com/_u/");
    expectNotAProfile("instagram.com/_u/reel");
    expectNotAProfile("instagram.com/_u/about");
    expectNotAProfile("https://www.instagram.com/_u/Legal/");
  });
});


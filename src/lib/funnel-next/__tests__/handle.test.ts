import { describe, expect, it } from "vitest";
import { linkPlatformOf, readHandle } from "../handle";

const SWITCHES = ["tiktok", "instagram"] as const;

/** A link that is not a profile reads as nothing under either switch, and flips no platform. */
function expectNotAProfile(raw: string) {
  for (const picked of SWITCHES) expect(readHandle(raw, picked), `${raw} (switch: ${picked})`).toBeNull();
  expect(linkPlatformOf(raw), raw).toBeNull();
}

/** A profile link reads as this handle under either switch, and sets the platform. */
function expectProfile(raw: string, platform: "tiktok" | "instagram", handle: string) {
  for (const picked of SWITCHES) expect(readHandle(raw, picked), `${raw} (switch: ${picked})`).toEqual({ platform, handle });
  expect(linkPlatformOf(raw), raw).toBe(platform);
}

describe("readHandle with the platform switch", () => {
  it("a handle typed with or without @ takes the switch's platform", () => {
    expect(readHandle("@Nia.Tests", "tiktok")).toEqual({ platform: "tiktok", handle: "nia.tests" });
    expect(readHandle(" nia_tests ", "instagram")).toEqual({ platform: "instagram", handle: "nia_tests" });
  });
  it("a pasted profile link sets the platform, whatever the switch says", () => {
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

describe("linkPlatformOf", () => {
  it("names the platform of a pasted profile link only", () => {
    expect(linkPlatformOf("https://www.instagram.com/zachking/")).toBe("instagram");
    expect(linkPlatformOf("m.tiktok.com/@zachking")).toBe("tiktok");
    expect(linkPlatformOf("zachking")).toBeNull();
  });
  it("a non-profile link never flips the switch", () => {
    expect(linkPlatformOf("https://www.instagram.com/reel/C9xYz/")).toBeNull();
    expect(readHandle("vm.tiktok.com/ZMabc123", "instagram")).toBeNull();
    expect(linkPlatformOf("vm.tiktok.com/ZMabc123")).toBeNull();
  });
});

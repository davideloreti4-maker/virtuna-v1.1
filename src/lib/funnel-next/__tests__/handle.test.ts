import { describe, expect, it } from "vitest";
import { linkPlatformOf, readHandle } from "../handle";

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
});

describe("linkPlatformOf", () => {
  it("names the platform of a pasted profile link only", () => {
    expect(linkPlatformOf("https://www.instagram.com/zachking/")).toBe("instagram");
    expect(linkPlatformOf("m.tiktok.com/@zachking")).toBe("tiktok");
    expect(linkPlatformOf("zachking")).toBeNull();
  });
});

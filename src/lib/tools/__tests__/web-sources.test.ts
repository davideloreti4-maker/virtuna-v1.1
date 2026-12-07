import { describe, expect, it } from "vitest";
import { MAX_WEB_SOURCES, hostOf, mergeWebSources, webPathKey, webSourceKey } from "@/lib/tools/web-sources";

describe("hostOf", () => {
  it("is the site of an http(s) address, lowercase, without www.", () => {
    expect(hostOf("https://www.TikTok.com/discover/x")).toBe("tiktok.com");
    expect(hostOf("http://support.tiktok.com/en/a")).toBe("support.tiktok.com");
  });
  it("is null for anything else", () => {
    expect(hostOf("javascript:alert(1)")).toBeNull();
    expect(hostOf("file:///etc/hosts")).toBeNull();
    expect(hostOf("tiktok.com")).toBeNull();
    expect(hostOf("")).toBeNull();
  });
});

describe("webSourceKey", () => {
  it("matches the same page across www., case, a trailing slash and a fragment", () => {
    const key = webSourceKey("https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools");
    expect(webSourceKey("https://www.SUPPORT.tiktok.com/en/using-tiktok/creating-videos/camera-tools/")).toBe(key);
    expect(webSourceKey("http://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools#top")).toBe(key);
  });
  it("keeps the query: two videos on one page are two pages (owner ruling 2026-12-07)", () => {
    expect(webSourceKey("https://www.youtube.com/watch?v=AAA")).not.toBe(webSourceKey("https://www.youtube.com/watch?v=BBB"));
    expect(webSourceKey("https://youtube.com/watch?v=AAA#t=10")).toBe(webSourceKey("https://www.youtube.com/watch?v=AAA"));
  });
  it("tells two pages on one site apart", () => {
    expect(webSourceKey("https://a.com/x")).not.toBe(webSourceKey("https://a.com/y"));
  });
  it("is null for a non-web address", () => {
    expect(webSourceKey("mailto:a@b.c")).toBeNull();
  });
});

describe("webPathKey", () => {
  it("is the site and path without the query: a tracking tag does not tell two addresses apart", () => {
    expect(webPathKey("https://www.obsbot.com/blog/x/?srsltid=abc#top")).toBe(webPathKey("https://obsbot.com/blog/x"));
    expect(webPathKey("https://a.com/x")).not.toBe(webPathKey("https://a.com/y"));
    expect(webPathKey("mailto:a@b.c")).toBeNull();
  });
});

describe("mergeWebSources", () => {
  it("keeps order, drops a page seen before, and stops at MAX_WEB_SOURCES", () => {
    const a = [{ url: "https://a.com/1", title: "A" }, { url: "https://b.com/1" }];
    const b = [{ url: "https://www.a.com/1/" }, ...["c", "d", "e", "f"].map((h) => ({ url: `https://${h}.com/1` }))];
    const merged = mergeWebSources([a, b]);
    expect(merged.map((s) => s.url)).toEqual(["https://a.com/1", "https://b.com/1", "https://c.com/1", "https://d.com/1", "https://e.com/1"]);
    expect(merged).toHaveLength(MAX_WEB_SOURCES);
    expect(merged[0]!.title).toBe("A");
  });
  it("keeps two videos on one page from two lookups as two sources", () => {
    const merged = mergeWebSources([[{ url: "https://www.youtube.com/watch?v=AAA" }], [{ url: "https://www.youtube.com/watch?v=BBB" }]]);
    expect(merged.map((s) => s.url)).toEqual(["https://www.youtube.com/watch?v=AAA", "https://www.youtube.com/watch?v=BBB"]);
  });
  it("drops an address that is not http(s)", () => {
    expect(mergeWebSources([[{ url: "javascript:x" }, { url: "https://a.com" }]])).toEqual([{ url: "https://a.com" }]);
  });
});

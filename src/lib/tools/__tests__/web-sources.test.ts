import { describe, expect, it } from "vitest";
import { MAX_WEB_SOURCES, hostOf, mergeWebSources, webSourceKey } from "@/lib/tools/web-sources";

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
  it("matches the same page across www., case, a trailing slash, a query and a fragment", () => {
    const key = webSourceKey("https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools");
    expect(webSourceKey("https://www.SUPPORT.tiktok.com/en/using-tiktok/creating-videos/camera-tools/")).toBe(key);
    expect(webSourceKey("http://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools?srsltid=abc#top")).toBe(key);
  });
  it("tells two pages on one site apart", () => {
    expect(webSourceKey("https://a.com/x")).not.toBe(webSourceKey("https://a.com/y"));
  });
  it("is null for a non-web address", () => {
    expect(webSourceKey("mailto:a@b.c")).toBeNull();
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
  it("drops an address that is not http(s)", () => {
    expect(mergeWebSources([[{ url: "javascript:x" }, { url: "https://a.com" }]])).toEqual([{ url: "https://a.com" }]);
  });
});

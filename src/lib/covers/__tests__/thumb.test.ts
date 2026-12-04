import { describe, expect, it } from "vitest";

import { COVER_THUMB_WIDTH, coverThumbPath, coverThumbUrl } from "../thumb";

const BASE = "https://qyxvxleheckijapurisj.supabase.co/storage/v1/object/public";

describe("coverThumbPath: where a cover's small copy is stored", () => {
  it("under thumbs/, same key, as webp", () => {
    expect(coverThumbPath("corpus/tiktok/7592682859895229727.jpg")).toBe("thumbs/corpus/tiktok/7592682859895229727.webp");
    expect(coverThumbPath("tiktok/123.png")).toBe("thumbs/tiktok/123.webp");
    expect(coverThumbPath("account/instagram/abc.webp")).toBe("thumbs/account/instagram/abc.webp");
  });

  it("a cover is drawn at most ~290px wide; the copy is wide enough for twice that", () => {
    expect(COVER_THUMB_WIDTH).toBeGreaterThanOrEqual(480);
    expect(COVER_THUMB_WIDTH).toBeLessThanOrEqual(720);
  });
});

describe("coverThumbUrl: the small copy's address for a stored cover", () => {
  it.each([
    [`${BASE}/covers/corpus/tiktok/7592682859895229727.jpg`, `${BASE}/covers/thumbs/corpus/tiktok/7592682859895229727.webp`],
    [`${BASE}/covers/corpus/instagram/C9x.png`, `${BASE}/covers/thumbs/corpus/instagram/C9x.webp`],
    [`${BASE}/covers/tiktok/7460113355847362834.JPG`, `${BASE}/covers/thumbs/tiktok/7460113355847362834.webp`],
  ])("%s", (original, thumb) => {
    expect(coverThumbUrl(original)).toBe(thumb);
  });

  it.each([
    ["a small copy already", `${BASE}/covers/thumbs/corpus/tiktok/1.webp`],
    ["an avatar (its own bucket, already small)", `${BASE}/avatars/competitor/khaby.lame.jpg`],
    ["a platform's own address", "https://p16-sign.tiktokcdn-us.com/obj/tos-useast5-p-0068/abc.jpeg?x-expires=1"],
    ["a YouTube still", "https://i.ytimg.com/vi/abc/hqdefault.jpg"],
    ["not an image", `${BASE}/covers/omni/a.mp3`],
  ])("%s is left as it is", (_, url) => {
    expect(coverThumbUrl(url)).toBe(url);
  });

  it("none stays none", () => {
    expect(coverThumbUrl(null)).toBeNull();
    expect(coverThumbUrl(undefined)).toBeNull();
    expect(coverThumbUrl("")).toBeNull();
  });
});

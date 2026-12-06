/**
 * The small copy of a cover, made by the real resizer (sharp) from real image bytes: what Discover's
 * grid, its collections, the Watchlist and Home's carousel draw instead of the 1080×1920 original
 * (~160 KB as JPEG, up to 1.2 MB as PNG, measured in the covers bucket 2026-12-04).
 */
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { COVER_THUMB_WIDTH } from "@/lib/covers/thumb";

import { makeCoverThumb } from "../cover-thumb";

/** A real image: a noisy gradient, so the encoder has something to compress (a flat fill is tiny anyway). */
async function image(width: number, height: number, format: "jpeg" | "png"): Promise<Buffer> {
  const channels = 3;
  const raw = Buffer.alloc(width * height * channels);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels;
      raw[i] = (x * 255) / width;
      raw[i + 1] = (y * 255) / height;
      raw[i + 2] = (x * y + x * 31 + y * 17) % 256;
    }
  }
  const img = sharp(raw, { raw: { width, height, channels } });
  return format === "jpeg" ? img.jpeg({ quality: 90 }).toBuffer() : img.png().toBuffer();
}

describe("makeCoverThumb", () => {
  it("a 1080×1920 JPEG cover becomes a webp the thumb's width wide, same shape, far lighter", async () => {
    const original = await image(1080, 1920, "jpeg");
    const thumb = await makeCoverThumb(original);
    const meta = await sharp(thumb).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(COVER_THUMB_WIDTH);
    expect(meta.height).toBe(Math.round((1920 * COVER_THUMB_WIDTH) / 1080));
    expect(thumb.byteLength).toBeLessThan(original.byteLength / 3);
  });

  it("a PNG cover (the heaviest in the bucket) becomes a webp too", async () => {
    const thumb = await makeCoverThumb(await image(1080, 1920, "png"));
    const meta = await sharp(thumb).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(COVER_THUMB_WIDTH);
  });

  it("a cover already narrower than the thumb is not blown up", async () => {
    const thumb = await makeCoverThumb(await image(320, 568, "jpeg"));
    expect((await sharp(thumb).metadata()).width).toBe(320);
  });

  it("bytes that are not an image are refused (the caller keeps the original)", async () => {
    await expect(makeCoverThumb(Buffer.from("not an image"))).rejects.toThrow();
  });
});

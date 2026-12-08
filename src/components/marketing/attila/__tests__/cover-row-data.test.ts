import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { COVERS } from "../cover-row-data";

const PUBLIC = fileURLToPath(new URL("../../../../../public", import.meta.url));

describe("the strip of real posts under the hero's button (formats.tsx)", () => {
  it("holds six real TikTok posts, each with a million views or more", () => {
    expect(COVERS).toHaveLength(6);
    for (const c of COVERS) {
      expect(c.views).toBeGreaterThanOrEqual(1_000_000);
      expect(c.url).toMatch(/^https:\/\/www\.tiktok\.com\/@[^/]+\/video\/\d+$/);
    }
    expect(new Set(COVERS.map((c) => c.url)).size).toBe(6);
  });

  it("serves each post's still from public/landing as a small 9:16 webp, and its clip, where TikTok served one, as a short muted mp4", () => {
    for (const c of COVERS) {
      expect(c.img).toMatch(/^\/landing\/fv?[1-6]\.webp$/);
      const file = `${PUBLIC}${c.img}`;
      expect(statSync(file).size).toBeLessThan(20_000);
      expect(readFileSync(file).subarray(8, 12).toString("ascii")).toBe("WEBP");
    }
    const clips = COVERS.filter((c) => c.video);
    // five of six: TikTok refused the sixth to our IP (cover-row-data.ts); its still stays
    expect(clips).toHaveLength(5);
    for (const c of clips) {
      expect(c.video).toMatch(/^\/landing\/fv[1-6]\.mp4$/);
      // its still is the clip's own first frame
      expect(c.img).toBe(c.video!.replace(/\.mp4$/, ".webp"));
      const file = `${PUBLIC}${c.video}`;
      // small enough for a phone on a slow line (6 s at 288 x 512)
      expect(statSync(file).size).toBeLessThan(300_000);
      expect(readFileSync(file).subarray(4, 8).toString("ascii")).toBe("ftyp");
    }
  });
});

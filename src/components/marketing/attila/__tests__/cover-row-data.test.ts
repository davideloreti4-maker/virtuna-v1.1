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

  it("serves each cover from public/landing as a small 9:16 webp (216 x 384, for a 104-120 px card at 2x)", () => {
    for (const c of COVERS) {
      expect(c.img).toMatch(/^\/landing\/f[1-6]\.webp$/);
      const file = `${PUBLIC}${c.img}`;
      expect(statSync(file).size).toBeLessThan(16_000);
      expect(readFileSync(file).subarray(8, 12).toString("ascii")).toBe("WEBP");
    }
  });
});

import { describe, expect, it } from "vitest";
import { COVERS_PER_TILE, SOMETHING_ELSE, isOutlier, pickTiles, type TeardownRow } from "../tiles";

const HOST = "abc.supabase.co";
let n = 0;
function row(p: Partial<TeardownRow>): TeardownRow {
  n += 1;
  return {
    id: `t${n}`,
    platform: "tiktok",
    video_url: `https://www.tiktok.com/@a/video/${n}`,
    cover_url: `https://${HOST}/storage/v1/object/public/covers/${n}.jpg`,
    niche: "comedy",
    views: 1000 * n,
    outlier_multiplier: 5,
    baseline_label: "vs followers",
    ...p,
  };
}

describe("isOutlier", () => {
  it("needs 2x or more on the creator's own numbers, with a cover in our bucket", () => {
    expect(isOutlier(row({}), HOST)).toBe(true);
    expect(isOutlier(row({ baseline_label: "vs their usual views", outlier_multiplier: 2 }), HOST)).toBe(true);
    expect(isOutlier(row({ outlier_multiplier: 1.9 }), HOST)).toBe(false);
    expect(isOutlier(row({ baseline_label: "vs niche" }), HOST)).toBe(false);
    expect(isOutlier(row({ baseline_label: null }), HOST)).toBe(false);
    expect(isOutlier(row({ cover_url: "https://p16-sign.tiktokcdn-us.com/x.jpg" }), HOST)).toBe(false);
  });
});

describe("pickTiles", () => {
  it("gives a niche with six outliers a tile; the rest fall into Something else", () => {
    const rows = [
      ...Array.from({ length: 6 }, () => row({ niche: "comedy" })),
      ...Array.from({ length: 2 }, () => row({ niche: "travel" })),
    ];
    const tiles = pickTiles(rows, HOST);
    expect(tiles.map((t) => t.niche)).toEqual(["comedy", SOMETHING_ELSE]);
    expect(tiles[0]!.count).toBe(6);
    expect(tiles[1]!.count).toBe(8);
  });
  it("counts comedy-entertainment as comedy (Discover's SAME_AS)", () => {
    const rows = [
      ...Array.from({ length: 3 }, () => row({ niche: "comedy" })),
      ...Array.from({ length: 3 }, () => row({ niche: "comedy-entertainment" })),
    ];
    expect(pickTiles(rows, HOST)[0]).toMatchObject({ niche: "comedy", label: "Comedy", count: 6 });
  });
  it("orders tiles by count, keeps at most eight covers, strongest first, with Discover's badge", () => {
    const rows = [
      ...Array.from({ length: 10 }, (_, i) => row({ niche: "business", outlier_multiplier: 3 + i })),
      ...Array.from({ length: 6 }, () => row({ niche: "comedy" })),
    ];
    const [first] = pickTiles(rows, HOST);
    expect(first!.niche).toBe("business");
    expect(first!.covers).toHaveLength(COVERS_PER_TILE);
    expect(first!.covers[0]!.badge).toBe("12×");
  });
  it("teaser = the TikTok outlier with the highest multiple", () => {
    const rows = [
      ...Array.from({ length: 5 }, () => row({ niche: "food", outlier_multiplier: 4 })),
      row({ niche: "food", outlier_multiplier: 40, platform: "instagram" }),
      row({ niche: "food", outlier_multiplier: 9, id: "best-tiktok" }),
    ];
    expect(pickTiles(rows, HOST)[0]!.teaser.id).toBe("best-tiktok");
  });
  it("a tile with no TikTok outlier takes the most viewed TikTok row with a stored cover", () => {
    const rows = [
      ...Array.from({ length: 6 }, () => row({ niche: "beauty-fashion", platform: "instagram" })),
      row({ niche: "beauty-fashion", baseline_label: "vs niche", views: 9_000_000, id: "fallback" }),
    ];
    expect(pickTiles(rows, HOST)[0]!.teaser.id).toBe("fallback");
  });
  it("drops a tile that has no TikTok video at all; its outliers still count in Something else", () => {
    const rows = [
      ...Array.from({ length: 6 }, () => row({ niche: "art-design", platform: "instagram" })),
      row({ niche: "travel" }),
    ];
    const tiles = pickTiles(rows, HOST);
    expect(tiles.map((t) => t.niche)).toEqual([SOMETHING_ELSE]);
    expect(tiles[0]!.count).toBe(7);
  });
});

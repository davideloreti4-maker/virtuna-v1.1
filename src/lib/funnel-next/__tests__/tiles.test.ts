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
  it("puts 100x-or-more rows after the rest, most viewed first, badged 100×+ as Discover prints them", () => {
    const rows = [
      row({ niche: "tech", outlier_multiplier: 300, views: 1_000, id: "huge-300" }),
      row({ niche: "tech", outlier_multiplier: 150, views: 50_000, id: "huge-150" }),
      row({ niche: "tech", outlier_multiplier: 12, id: "twelve" }),
      ...Array.from({ length: 3 }, () => row({ niche: "tech", outlier_multiplier: 4 })),
    ];
    const covers = pickTiles(rows, HOST)[0]!.covers;
    expect(covers[0]).toMatchObject({ teardownId: "twelve", badge: "12×" });
    expect(covers.slice(-2)).toEqual([
      expect.objectContaining({ teardownId: "huge-150", badge: "100×+" }),
      expect.objectContaining({ teardownId: "huge-300", badge: "100×+" }),
    ]);
  });
  it("prints no badge on an outlier under 3x, as Discover's library card shows none", () => {
    const rows = [
      row({ niche: "sports", outlier_multiplier: 2.5, id: "small" }),
      ...Array.from({ length: 5 }, () => row({ niche: "sports" })),
    ];
    const covers = pickTiles(rows, HOST)[0]!.covers;
    expect(covers.find((c) => c.teardownId === "small")).toMatchObject({ badge: null });
  });
  it("breaks a tie in count by niche key, so a rerun keeps the same order", () => {
    const rows = [
      ...Array.from({ length: 6 }, () => row({ niche: "travel" })),
      ...Array.from({ length: 6 }, () => row({ niche: "business" })),
    ];
    expect(pickTiles(rows, HOST).map((t) => [t.niche, t.sort])).toEqual([
      ["business", 0],
      ["travel", 1],
      [SOMETHING_ELSE, 2],
    ]);
  });
  it("teaser = the TikTok outlier with the highest multiple", () => {
    const rows = [
      ...Array.from({ length: 5 }, () => row({ niche: "food", outlier_multiplier: 4 })),
      row({ niche: "food", outlier_multiplier: 40, platform: "instagram" }),
      row({ niche: "food", outlier_multiplier: 9, id: "best-tiktok" }),
    ];
    expect(pickTiles(rows, HOST)[0]!.teaser.id).toBe("best-tiktok");
  });
  it("teaser skips a TikTok outlier at 100x or more for the strongest one under it, in Something else too", () => {
    const rows = [
      ...Array.from({ length: 4 }, () => row({ niche: "food", outlier_multiplier: 4 })),
      row({ niche: "food", outlier_multiplier: 150, views: 9_000_000, id: "huge" }),
      row({ niche: "food", outlier_multiplier: 9, id: "nine" }),
    ];
    const tiles = pickTiles(rows, HOST);
    expect(tiles.map((t) => [t.niche, t.teaser.id])).toEqual([
      ["food", "nine"],
      [SOMETHING_ELSE, "nine"],
    ]);
  });
  it("a tile whose TikTok outliers are all 100x or more takes the most viewed of them", () => {
    const rows = [
      ...Array.from({ length: 4 }, () => row({ niche: "finance", platform: "instagram", outlier_multiplier: 8 })),
      row({ niche: "finance", outlier_multiplier: 120, views: 1_000 }),
      row({ niche: "finance", outlier_multiplier: 300, views: 5_000, id: "most-viewed" }),
    ];
    expect(pickTiles(rows, HOST)[0]!.teaser.id).toBe("most-viewed");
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

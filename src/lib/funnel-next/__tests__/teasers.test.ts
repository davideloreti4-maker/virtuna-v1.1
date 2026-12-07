import { describe, expect, it } from "vitest";
import { teaserOfRow, type NicheTeaserRow } from "../teasers";

describe("teaserOfRow", () => {
  it("maps a stored row to what the cards read, without the audience", () => {
    // A row as `select *` would return it: the audience column is there, and must not reach the cards.
    const t = teaserOfRow({
      niche: "comedy",
      label: "Comedy",
      outlier_count: 80,
      covers: [{ teardownId: "a", coverUrl: "https://x/a.jpg", badge: "38×" }],
      teaser_teardown_id: "b",
      teaser_cover_url: "https://x/b.jpg",
      teaser_video_url: "https://www.tiktok.com/@a/video/1",
      result: { id: "teaser-comedy", heatmap: null },
      sort: 0,
      audience: { profile: { summary: "people who laugh" }, personas: [] },
    } as NicheTeaserRow);
    expect(t).toEqual({
      niche: "comedy",
      label: "Comedy",
      outlierCount: 80,
      covers: [{ teardownId: "a", coverUrl: "https://x/a.jpg", badge: "38×" }],
      teaser: { teardownId: "b", coverUrl: "https://x/b.jpg", videoUrl: "https://www.tiktok.com/@a/video/1" },
      result: { id: "teaser-comedy", heatmap: null },
      sort: 0,
    });
    expect("audience" in t).toBe(false);
  });
});

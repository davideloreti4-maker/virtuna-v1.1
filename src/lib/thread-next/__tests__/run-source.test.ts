import { describe, expect, it } from "vitest";

import { proof } from "@/components/thread-next/__tests__/fixtures/answers";

import { dropOfProof, platformOfUrl, runSourceOf, sourceFiguresOf, sourceStatsOf } from "../run-source";

const A = proof({
  handle: "mealprep.daily",
  videoUrl: "https://www.tiktok.com/@mealprep.daily/video/1",
  teardownId: "td-1",
  views: 2_100_000,
  multiplier: 14,
  baselineLabel: "vs followers",
});

describe("runSourceOf", () => {
  it("every item on the same corpus row: that proof", () => {
    expect(runSourceOf([A, { ...A }, { ...A }])).toBe(A);
    expect(runSourceOf([A])).toBe(A);
  });

  it("an item without a proof, or on another row: none (an old pack keeps its per-row lines)", () => {
    expect(runSourceOf([A, null, A])).toBeNull();
    expect(runSourceOf([A, undefined])).toBeNull();
    expect(runSourceOf([A, { ...A, teardownId: "td-2" }])).toBeNull();
    expect(runSourceOf([])).toBeNull();
  });

  it("proofs stored before the row id: the same video by its address", () => {
    const old = { ...A, teardownId: undefined };
    expect(runSourceOf([old, { ...old }])).toBe(old);
    expect(runSourceOf([old, { ...old, videoUrl: "https://www.tiktok.com/@x/video/2" }])).toBeNull();
  });

  it("a row id on some and not on others is not one source", () => {
    expect(runSourceOf([A, { ...A, teardownId: null }])).toBeNull();
    expect(runSourceOf([{ ...A, teardownId: null }, A])).toBeNull();
  });

  it("neither an id nor an address: nothing to call the same; no handle: nothing to name", () => {
    const bare = proof({ handle: "x" });
    expect(runSourceOf([bare, { ...bare }])).toBeNull();
    expect(runSourceOf([{ ...A, handle: "  " }])).toBeNull();
  });
});

describe("platformOfUrl", () => {
  it.each([
    ["https://www.tiktok.com/@a/video/1", "tiktok"],
    ["https://vm.tiktok.com/ZM123/", "tiktok"],
    ["https://www.instagram.com/reel/abc/", "instagram"],
    ["https://youtu.be/abc", "youtube"],
    ["https://www.youtube.com/shorts/abc", "youtube"],
    ["https://example.com/v/1", null],
    ["/clips/dij-arc", null],
    ["javascript:alert(1)", null],
    [null, null],
  ] as const)("%s → %s", (url, platform) => {
    expect(platformOfUrl(url)).toBe(platform);
  });
});

describe("dropOfProof", () => {
  it("the preview's card: the line, the handle without @, the views, the score and its basis, the platform", () => {
    const drop = dropOfProof({ ...A, handle: "@mealprep.daily", spokenHook: "Stop meal prepping on Sundays.", coverUrl: "/covers/c8.jpg" });
    expect(drop.contentId).toBe("td-1");
    expect(drop.videoUrl).toBe(A.videoUrl);
    expect(drop.card).toMatchObject({
      id: "td-1",
      handle: "mealprep.daily",
      spokenHook: "Stop meal prepping on Sundays.",
      coverUrl: "/covers/c8.jpg",
      views: 2_100_000,
      multiplier: 14,
      baselineLabel: "vs followers",
      proven: true,
      extreme: false,
      platform: "tiktok",
      formats: [],
    });
  });

  it("under the 3x bar, or against the niche: no score", () => {
    expect(dropOfProof({ ...A, multiplier: 2 }).card).toMatchObject({ proven: false, multiplier: null, baselineLabel: null });
    expect(dropOfProof({ ...A, baselineLabel: "vs the niche" }).card).toMatchObject({ proven: false, multiplier: null });
  });

  it("against the lifetime average likes (author-baseline's label): no score, however high", () => {
    for (const multiplier of [3, 14, 194.9]) {
      expect(dropOfProof({ ...A, multiplier, baselineLabel: "vs their lifetime average" }).card).toMatchObject({
        proven: false,
        multiplier: null,
        baselineLabel: null,
        extreme: false,
      });
    }
  });

  it("past 100: clamped, and marked extreme", () => {
    expect(dropOfProof({ ...A, multiplier: 240 }).card).toMatchObject({ multiplier: 100, extreme: true });
  });

  it("an address that is not a web address is no way out; no views read as 0", () => {
    const drop = dropOfProof({ ...A, videoUrl: "javascript:alert(1)", views: null, teardownId: null });
    expect(drop.videoUrl).toBeNull();
    expect(drop.card.views).toBe(0);
    expect(drop.contentId).toBe("mealprep.daily");
  });
});

// D4 (owner 2026-12-08): one source video, one reading. Every new-look surface that shows the video
// (the strip, the remix card's source row, a hook's sheet, a composed card's receipts and figures, a
// hook row's line) reads these, so these are the rules for all of them.
describe("sourceFiguresOf / sourceStatsOf", () => {
  it("the score with its basis, then the views", () => {
    expect(sourceFiguresOf(A)).toEqual({ score: "14×", basis: "their followers", views: "2.1M" });
    expect(sourceStatsOf(A)).toBe("14× their followers · 2.1M views");
    expect(sourceStatsOf({ ...A, multiplier: 10, views: 154_000, baselineLabel: "vs their usual views" })).toBe("10× their average · 154K views");
  });

  it("the D4 case: a 2.4x video reads as its views alone, on every surface", () => {
    const video = { ...A, multiplier: 2.4, views: 154_000, baselineLabel: "vs their usual views" };
    expect(sourceFiguresOf(video)).toEqual({ score: null, basis: null, views: "154K" });
    expect(sourceStatsOf(video)).toBe("154K views");
  });

  it("a multiplier only from the 3x bar; '100×+' from 100", () => {
    expect(sourceFiguresOf({ ...A, multiplier: 2.99 }).score).toBeNull();
    expect(sourceFiguresOf({ ...A, multiplier: 3 }).score).toBe("3×");
    expect(sourceFiguresOf({ ...A, multiplier: 5.24 }).score).toBe("5.2×");
    expect(sourceFiguresOf({ ...A, multiplier: 99.4 }).score).toBe("99×");
    expect(sourceFiguresOf({ ...A, multiplier: 100 }).score).toBe("100×+");
    expect(sourceStatsOf({ ...A, multiplier: 2594 })).toBe("100×+ their followers · 2.1M views");
  });

  it("never against the niche nor the lifetime average: views only", () => {
    expect(sourceStatsOf({ ...A, multiplier: 2594, baselineLabel: "vs niche" })).toBe("2.1M views");
    expect(sourceStatsOf({ ...A, multiplier: 194.9, baselineLabel: "vs their lifetime average" })).toBe("2.1M views");
  });

  it("never '0 views': a stored 0 (or none) is no count", () => {
    expect(sourceFiguresOf({ ...A, views: 0 }).views).toBeNull();
    expect(sourceStatsOf({ ...A, views: 0 })).toBe("14× their followers");
    expect(sourceStatsOf({ ...A, views: null, multiplier: 2 })).toBeNull();
    expect(sourceStatsOf({ ...A, views: Number.NaN, multiplier: null })).toBeNull();
  });

  it("a basis only beside a score", () => {
    expect(sourceFiguresOf({ ...A, multiplier: null }).basis).toBeNull();
    expect(sourceStatsOf({ ...A, baselineLabel: null })).toBe("14× · 2.1M views");
  });
});

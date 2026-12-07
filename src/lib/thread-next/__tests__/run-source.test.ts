import { describe, expect, it } from "vitest";

import { proof } from "@/components/thread-next/__tests__/fixtures/answers";

import { dropOfProof, platformOfUrl, runSourceOf } from "../run-source";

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

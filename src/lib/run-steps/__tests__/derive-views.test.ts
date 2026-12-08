/**
 * The picked video's views in its chip say the same number the hook cards say for the same video
 * (`viewsLabel`, multiple-words.ts: no decimal from 100K): "477K views", never "477.2K views" beside a
 * card's "477K views" (2026-12-08). The deriver is real.
 */
import { describe, it, expect } from "vitest";
import { deriveSteps, initialSteps } from "../derive";
import { viewsLabel } from "@/lib/multiple-words";

const chipOf = (views: number | null) =>
  deriveSteps(initialSteps("hooks"), { type: "source", handle: "nia.makes", image: null, href: null, views }).state.steps[0]!.evidence!.source!.metric;

describe("the source chip's views", () => {
  it.each([
    [477_200, "477K views"],
    [2_700_000, "2.7M views"],
    [12_400, "12.4K views"],
    [999_600, "1M views"],
  ])("%d → %s", (views, metric) => {
    expect(chipOf(views)).toBe(metric);
  });

  it("is the hook cards' label, whatever the count", () => {
    for (const views of [850, 12_400, 99_950, 100_000, 477_200, 854_321, 999_499, 1_000_000, 2_745_000, 1_250_000_000]) {
      expect(chipOf(views)).toBe(`${viewsLabel(views)} views`);
    }
  });

  it("no views, or none that count: no stat", () => {
    expect(chipOf(null)).toBeUndefined();
    expect(chipOf(0)).toBeUndefined();
  });
});

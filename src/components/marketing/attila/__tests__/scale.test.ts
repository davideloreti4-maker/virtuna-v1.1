import { describe, expect, it } from "vitest";

import { atLeast, DATASET_TICK_MS, datasetAt, SCALE } from "../scale";

const DAY = 86_400_000;
const since = Date.parse(SCALE.datasetSince);

describe("the dataset's live size", () => {
  it("is the counted figure on the day it was counted", () => {
    expect(datasetAt(since)).toBe(10_283_914);
  });

  it("grows at the low end of the owner's 10-20k a day, rounded down", () => {
    expect(SCALE.datasetPerDay).toBe(10_000);
    expect(datasetAt(since + DAY)).toBe(10_293_914);
    // two and a half videos' time: two videos
    expect(datasetAt(since + DATASET_TICK_MS * 2.5)).toBe(10_283_916);
  });

  it("never goes under the counted figure (a clock set back)", () => {
    expect(datasetAt(since - DAY)).toBe(10_283_914);
  });

  it("grows for at most 90 days, then holds until someone recounts (owner 2026-12-07)", () => {
    expect(SCALE.datasetMaxDays).toBe(90);
    expect(datasetAt(since + 90 * DAY)).toBe(11_183_914);
    expect(datasetAt(since + 200 * DAY)).toBe(11_183_914);
  });

  it("adds one video every 8.64 s", () => {
    expect(DATASET_TICK_MS).toBe(8_640);
  });
});

describe("a figure as a floor", () => {
  it("says whole units, rounded down, so the + is never more than the count", () => {
    expect(atLeast(SCALE.dataset)).toBe("10M+");
    expect(atLeast(10_999_999)).toBe("10M+");
    expect(atLeast(1_000_000)).toBe("1M+");
    expect(atLeast(SCALE.views)).toBe("41B+");
    expect(atLeast(7_463)).toBe("7K+");
    expect(atLeast(999)).toBe("999");
  });
});

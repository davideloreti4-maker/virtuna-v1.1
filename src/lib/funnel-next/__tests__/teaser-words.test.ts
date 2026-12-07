import { describe, expect, it } from "vitest";
import { audienceOf } from "@/lib/result/curve";
import { VIEWERS, pastOpening } from "@/lib/result/count";
import type { ResultRow } from "@/lib/result/types";
import opening from "@/lib/result/__tests__/fixtures/opening.json";
import ending from "@/lib/result/__tests__/fixtures/ending.json";
import { feedLine, teaserLine } from "../teaser-words";

describe("teaserLine", () => {
  it("counts who left by 0:03 from the stored Test, nothing typed", () => {
    for (const fixture of [opening, ending]) {
      const row = fixture as unknown as ResultRow;
      const left = VIEWERS - pastOpening(audienceOf(row)!);
      expect(teaserLine(row)).toBe(`${left.toLocaleString("en-US")} of 1,000 viewers left by 0:03`);
    }
  });
  it("says nothing for a row without a simulated audience", () => {
    expect(teaserLine({ id: "x", heatmap: null } as ResultRow)).toBeNull();
  });
});

describe("feedLine", () => {
  it("prints the count and the niche", () => {
    expect(feedLine(104, "Content creation")).toBe("104 outliers in Content creation");
    expect(feedLine(1, "Food")).toBe("1 outlier in Food");
  });
});

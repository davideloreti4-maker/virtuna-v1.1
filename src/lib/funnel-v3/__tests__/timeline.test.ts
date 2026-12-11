import { describe, expect, it } from "vitest";
import { getPlan } from "@/lib/pricing";
import { addDays, trialTimeline } from "../timeline";

describe("trialTimeline", () => {
  const creator = getPlan("starter");
  it("today, the reminder on day 2, the charge on day 3, each line short enough for one line on a phone", () => {
    const rows = trialTimeline(new Date("2026-12-10T15:00:00"), creator, "en-US");
    expect(rows.map((r) => r.when)).toEqual(["Today", "Dec 12", "Dec 13"]);
    expect(rows[0]).toMatchObject({ title: "Everything unlocked for $1", line: "1,000 simulated viewers and your first Test." });
    expect(rows[1]).toMatchObject({ title: "A reminder email", line: "The day before your trial ends." });
    expect(rows[2]).toMatchObject({ title: "Creator, $49/mo", line: "Cancel before and you pay nothing more." });
    // Measured in Inter 15 px: the longest (today's) is 301 px of the 310 a 390 px phone leaves the column.
    for (const r of rows) expect(r.line.length).toBeLessThanOrEqual(44);
  });
  it("the charge row names the plan", () => {
    expect(trialTimeline(new Date("2026-12-10T15:00:00"), getPlan("pro"), "en-US")[2]!.title).toBe("Pro, $99/mo");
  });
  it("crosses a month end", () => {
    expect(trialTimeline(new Date("2026-12-30T10:00:00"), creator, "en-US").map((r) => r.when)).toEqual(["Today", "Jan 1", "Jan 2"]);
  });
  it("reads in the page's English whatever the visitor's own language (a German phone said \"13. Dez.\", 2026-12-11)", () => {
    const original = Date.prototype.toLocaleDateString;
    // The browser's default locale, German: only an unnamed locale falls to it.
    Date.prototype.toLocaleDateString = function (this: Date, locale?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
      return original.call(this, locale ?? "de-DE", options);
    };
    try {
      expect(trialTimeline(new Date("2026-12-10T15:00:00"), creator).map((r) => r.when)).toEqual(["Today", "Dec 12", "Dec 13"]);
    } finally {
      Date.prototype.toLocaleDateString = original;
    }
  });
  it("addDays keeps the wall-clock time", () => {
    expect(addDays(new Date("2026-03-28T12:00:00"), 2).getDate()).toBe(30);
  });
});

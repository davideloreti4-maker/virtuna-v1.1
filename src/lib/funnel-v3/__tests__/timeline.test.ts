import { describe, expect, it } from "vitest";
import { getPlan } from "@/lib/pricing";
import { addDays, trialTimeline } from "../timeline";

describe("trialTimeline", () => {
  const creator = getPlan("starter");
  it("today, the reminder on day 2, the charge on day 3", () => {
    const rows = trialTimeline(new Date("2026-12-10T15:00:00"), creator, false, "en-US");
    expect(rows.map((r) => r.when)).toEqual(["Today", "Dec 12", "Dec 13"]);
    expect(rows[0]).toMatchObject({ title: "Everything unlocked for $1", line: "Your 1,000 simulated viewers built and your latest post tested." });
    expect(rows[1]).toMatchObject({ title: "A reminder email", line: "The day before your trial ends." });
    expect(rows[2]).toMatchObject({ title: "Creator, $49/mo", line: "Only if you keep it. Cancel before and you pay nothing more." });
  });
  it("crosses a month end", () => {
    expect(trialTimeline(new Date("2026-12-30T10:00:00"), creator, false, "en-US").map((r) => r.when)).toEqual(["Today", "Jan 1", "Jan 2"]);
  });
  it("no account: the first video, not the latest post", () => {
    expect(trialTimeline(new Date("2026-12-10T10:00:00"), creator, true, "en-US")[0]!.line).toBe(
      "Your 1,000 simulated viewers built and your first video tested.",
    );
  });
  it("addDays keeps the wall-clock time", () => {
    expect(addDays(new Date("2026-03-28T12:00:00"), 2).getDate()).toBe(30);
  });
});

import { describe, expect, it } from "vitest";

import { FUNNEL_CRON_JOBS } from "../cron-jobs";

describe("FUNNEL_CRON_JOBS", () => {
  it("runs the time-critical trial reminder before the abandoned mail", () => {
    expect(FUNNEL_CRON_JOBS.map((j) => j.name).slice(0, 2)).toEqual(["trial_reminder", "abandoned"]);
  });

  it("part 1's mails, then the build recovery, then the ready mails", () => {
    expect(FUNNEL_CRON_JOBS.map((j) => j.name)).toEqual(["trial_reminder", "abandoned", "build_recovery", "ready"]);
  });
});

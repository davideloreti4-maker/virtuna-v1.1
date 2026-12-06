import { describe, expect, it } from "vitest";

import {
  CURRENT_AUDIENCE_HREF,
  BUILDING_HREF,
  DISCOVER_GUIDE_HREF,
  guideScreenOf,
  isGuideActive,
  isGuideStep,
  resumeHrefOf,
  stepToReach,
} from "../guide-steps";

const q = (s = "") => new URLSearchParams(s);

describe("guideScreenOf — which guided screen an address is", () => {
  it.each([
    ["/audience/new", "guide=1", 1],
    ["/audience/new", "", null],
    ["/audience", "", 2],
    ["/audience/compare", "", null],
    ["/audience/current", "guide=1", null],
    ["/audience/00000000-0000-4000-8000-000000000001", "", 2],
    ["/feed", "", 3],
    ["/feed", "q=meal", 3],
    ["/feed", "tab=videos", 3],
    ["/feed", "tab=watchlist", null],
    ["/feed/video/abc", "", 4],
    ["/home", "", null],
    ["/feed/collection/x", "", null],
  ] as const)("%s?%s → %s", (path, search, screen) => {
    expect(guideScreenOf(path, q(search))).toBe(screen);
  });
});

describe("stepToReach — arriving raises the step, never lowers it", () => {
  it("/start's two arrivals (?guide=1) start a guide that has not started: the building screen, or Audience", () => {
    expect(stepToReach({ step: 0, dismissed: false }, 1, true)).toBe(1);
    expect(stepToReach({ step: 0, dismissed: false }, 2, true)).toBe(2);
  });
  it("nothing else starts it", () => {
    expect(stepToReach({ step: 0, dismissed: false }, 2, false)).toBeNull();
    expect(stepToReach({ step: 0, dismissed: false }, 3, false)).toBeNull();
  });
  it("a later screen raises a running guide", () => {
    expect(stepToReach({ step: 1, dismissed: false }, 3, false)).toBe(3);
  });
  it("an earlier screen leaves it", () => {
    expect(stepToReach({ step: 3, dismissed: false }, 2, true)).toBeNull();
  });
  it("a dismissed or finished guide is left alone", () => {
    expect(stepToReach({ step: 2, dismissed: true }, 3, false)).toBeNull();
    expect(stepToReach({ step: 5, dismissed: false }, 4, false)).toBeNull();
    expect(stepToReach({ step: 5, dismissed: false }, 1, true)).toBeNull();
  });
  it("no read, or not a guided screen: nothing", () => {
    expect(stepToReach(null, 1, true)).toBeNull();
    expect(stepToReach({ step: 1, dismissed: false }, null, true)).toBeNull();
  });
});

describe("the addresses agree with part 1's", () => {
  it("BUILDING_HREF and the Audience arrival are /start's", async () => {
    const start = await import("@/lib/onboarding/start-profile");
    expect(BUILDING_HREF).toBe(start.BUILDING_HREF);
    expect(start.AUDIENCE_GUIDE_HREF).toBe(`${CURRENT_AUDIENCE_HREF}?guide=1`);
  });
});

describe("isGuideActive / isGuideStep / resumeHrefOf", () => {
  it("active only for steps 1–4 and not dismissed", () => {
    expect(isGuideActive({ step: 1, dismissed: false })).toBe(true);
    expect(isGuideActive({ step: 4, dismissed: false })).toBe(true);
    expect(isGuideActive({ step: 0, dismissed: false })).toBe(false);
    expect(isGuideActive({ step: 5, dismissed: false })).toBe(false);
    expect(isGuideActive({ step: 2, dismissed: true })).toBe(false);
    expect(isGuideActive(null)).toBe(false);
  });
  it("accepts integers 0–5 only", () => {
    expect([0, 1, 5].every(isGuideStep)).toBe(true);
    expect([-1, 6, 1.5, "1", null].some(isGuideStep)).toBe(false);
  });
  it("Resume opens the screen of the step left", () => {
    expect(resumeHrefOf({ step: 1, hasAudience: false })).toBe(BUILDING_HREF);
    expect(resumeHrefOf({ step: 1, hasAudience: true })).toBe(CURRENT_AUDIENCE_HREF);
    expect(resumeHrefOf({ step: 2, hasAudience: true })).toBe(CURRENT_AUDIENCE_HREF);
    expect(resumeHrefOf({ step: 3, hasAudience: true })).toBe(DISCOVER_GUIDE_HREF);
    expect(resumeHrefOf({ step: 4, hasAudience: true })).toBe(DISCOVER_GUIDE_HREF);
  });
});

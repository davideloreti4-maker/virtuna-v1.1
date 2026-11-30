import { describe, expect, it } from "vitest";

import type { CardVideo } from "@/lib/discover-next/hub-data";

import { guideQueryOf } from "../guide-search";

const video = (id: string, spokenHook: string, niche = "food"): CardVideo => ({
  id, coverUrl: null, handle: `c${id}`, spokenHook, niche, platform: "tiktok", views: 1000, postedAt: null,
  multiplier: 5, baselineLabel: null, proven: true, extreme: false, formats: [],
});

const library = [
  video("1", "Budget meals for a week"),
  video("2", "Three budget dinners"),
  video("3", "My budget grocery haul"),
  video("4", "Student meals that cost nothing"),
  video("5", "Gym routine", "health-fitness"),
];

describe("guideQueryOf — Discover's first search, from the creator's words", () => {
  it("the whole phrase when it finds three or more", () => {
    expect(guideQueryOf("budget", library)).toBe("budget");
  });
  it("else the one word that finds the most (stop words skipped)", () => {
    expect(guideQueryOf("budget meals for students", library)).toBe("budget");
  });
  it("tags as comma-separated words work too", () => {
    expect(guideQueryOf("meal prep, budget cooking", library)).toBe("budget");
  });
  it("a phrase that finds one or two still beats nothing", () => {
    expect(guideQueryOf("student meals", library)).toBe("student meals");
  });
  it("nothing found, or no words: the whole library (empty search)", () => {
    expect(guideQueryOf("knitting patterns", library)).toBe("");
    expect(guideQueryOf(null, library)).toBe("");
    expect(guideQueryOf("   ", library)).toBe("");
  });
});

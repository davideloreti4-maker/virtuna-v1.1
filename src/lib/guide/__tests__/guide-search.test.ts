import { describe, expect, it } from "vitest";

import type { CardVideo } from "@/lib/discover-next/hub-data";

import { guideQueryOf, testableFirst } from "../guide-search";

const video = (id: string, spokenHook: string, niche = "food", over: Partial<CardVideo> = {}): CardVideo => ({
  id, coverUrl: null, handle: `c${id}`, spokenHook, niche, platform: "tiktok", views: 1000, postedAt: null,
  multiplier: 5, baselineLabel: null, proven: true, extreme: false, formats: [], ...over,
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

describe("guideQueryOf — never a fragment of the creator's words", () => {
  // Discover's search matches inside words: "gen" finds "oxygen" and "genius".
  const tagLibrary = [
    video("1", "Oxygen facials at home", "beauty"),
    video("2", "Genius kitchen hack"),
    video("3", "Gen Z slang explained", "comedy"),
    video("4", "Pop culture recap", "comedy"),
  ];

  it("gen z culture (audience tags): the word of four letters or more, never \"gen\"", () => {
    expect(guideQueryOf("gen z culture", tagLibrary)).toBe("culture");
  });
  it("nothing of four letters or more finds anything: no search, never a fragment", () => {
    expect(guideQueryOf("ai, gen", [tagLibrary[0]!, tagLibrary[1]!, tagLibrary[3]!])).toBe("");
  });
  it("budget meals for students: still the word that finds the most", () => {
    expect(guideQueryOf("budget meals for students", library)).toBe("budget");
  });
  it("ai news: \"news\", never \"ai\"", () => {
    const news = [
      video("1", "AI news today", "tech"),
      video("2", "Daily AI news", "tech"),
      video("3", "Tech news roundup", "tech"),
      video("4", "Said it again", "comedy"),
    ];
    expect(guideQueryOf("ai news", news)).toBe("news");
  });
  it("two words that find as many: the longer", () => {
    const meals = [
      video("1", "Budget meal one"),
      video("2", "Budget meal two"),
      video("3", "Budget meal three"),
    ];
    expect(guideQueryOf("meal budget", meals.concat(video("4", "Gym", "health-fitness")))).toBe("meal budget");
    expect(guideQueryOf("meal, budget, knitting", meals)).toBe("budget");
  });
});

describe("testableFirst — the guided grid opens on videos the Test can read", () => {
  it("videos the Test reads first, each group in its own order; none hidden", () => {
    const ig = (id: string) => video(id, `Line ${id}`, "food", { platform: "instagram" });
    const tt = (id: string) => video(id, `Line ${id}`, "food", { testable: true });
    const out = testableFirst([ig("1"), tt("2"), ig("3"), tt("4"), video("5", "Line 5")]);
    expect(out.map((v) => v.id)).toEqual(["2", "4", "1", "3", "5"]);
  });
  it("leaves its input as it was", () => {
    const input = [video("1", "a", "food", { platform: "instagram" }), video("2", "b", "food", { testable: true })];
    testableFirst(input);
    expect(input.map((v) => v.id)).toEqual(["1", "2"]);
  });
});

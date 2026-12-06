import { describe, expect, it } from "vitest";
import { ARCHETYPE_DISPLAY_NAME } from "@/lib/audience/archetype-names";
import { ARCHETYPES } from "@/lib/engine/wave3/persona-registry";
import { groupName } from "../format";
import { GROUP_NAME } from "../group-names";

describe("the new look's names for the ten groups", () => {
  it("names every group, in plain words", () => {
    expect(GROUP_NAME).toEqual({
      high_engager: "Commenters",
      saver: "Savers",
      lurker: "Silent viewers",
      sharer: "Sharers",
      tough_crowd: "Fast scrollers",
      purposeful_viewer: "Searchers",
      niche_deep_buyer: "Shoppers",
      niche_deep_scout: "Niche experts",
      loyalist: "Loyal followers",
      cross_niche_curiosity: "From other niches",
    });
    expect(Object.keys(GROUP_NAME).sort()).toEqual([...ARCHETYPES].sort());
  });

  it("groupName gives the table's name for each group", () => {
    for (const a of ARCHETYPES) expect(groupName(a)).toBe(GROUP_NAME[a]);
  });

  it("a slug outside the ten keeps the old fallback, in sentence case", () => {
    expect(groupName("night_owl_viewer")).toBe("Night owl viewer");
    expect(groupName("constructor")).toBe("Constructor");
  });

  it("leaves the flag-off names alone", () => {
    expect(ARCHETYPE_DISPLAY_NAME.lurker).toBe("Quiet Watchers");
    expect(ARCHETYPE_DISPLAY_NAME.tough_crowd).toBe("Tough Crowd");
  });
});

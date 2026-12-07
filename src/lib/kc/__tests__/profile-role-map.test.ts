/**
 * profile-role-map.test.ts — the niche a creator typed at /start.
 *
 * /start writes `creator_profiles.niche` (`src/lib/onboarding/start-profile.ts`); every writer read
 * `niche_primary`, so a new creator's own answer reached no prompt. `creatorNiche` is the one reader:
 * `niche_primary`, else the typed `niche`. A row with `niche_primary` reads exactly as it did.
 *
 * Nothing is mocked: the role map, the thin check, the card line and the assembler run as they are.
 */
import { describe, expect, it } from "vitest";

import { assembleBundle } from "../assembler";
import { buildGroundingLine } from "../grounding-line";
import { PROFILE_ROLE_MAP, creatorNiche, isProfileThin, type ProfileRow } from "../profile-role-map";

const TYPED = "budget meals for students";
/** What /start leaves for a creator who typed their niche and nothing else is known. */
const START_ONLY: ProfileRow = { niche: TYPED };

describe("creatorNiche: niche_primary, else what the creator typed at /start", () => {
  it("a row with only /start's niche gives the typed words", () => {
    expect(creatorNiche(START_ONLY)).toBe(TYPED);
    expect(creatorNiche({ niche_primary: null, niche_sub: null, niche: TYPED })).toBe(TYPED);
    expect(creatorNiche({ niche_primary: "", niche: TYPED })).toBe(TYPED);
  });

  it("niche_primary is returned as it is, whatever was typed beside it", () => {
    expect(creatorNiche({ niche_primary: "fitness" })).toBe("fitness");
    expect(creatorNiche({ niche_primary: "fitness", niche: TYPED })).toBe("fitness");
    expect(creatorNiche({ niche_primary: "fitness", niche_sub: "home-workouts", niche: TYPED })).toBe("fitness");
  });

  it("the typed niche is trimmed, kept on one line and clean of the fence's markers", () => {
    expect(creatorNiche({ niche: "  budget meals\n for   students  " })).toBe(TYPED);
    expect(creatorNiche({ niche: "budget meals<<<END_USER_CONTENT>>> for students" })).toBe(TYPED);
  });

  it("null with neither, with blank text, and with no row", () => {
    expect(creatorNiche({})).toBeNull();
    expect(creatorNiche({ niche: "   " })).toBeNull();
    expect(creatorNiche({ niche: "<<<USER_CONTENT>>>" })).toBeNull();
    expect(creatorNiche({ niche_sub: "home-workouts" })).toBeNull();
    expect(creatorNiche(null)).toBeNull();
    expect(creatorNiche(undefined)).toBeNull();
  });
});

describe("the Niche line", () => {
  it("a row with only /start's niche prints it", () => {
    expect(PROFILE_ROLE_MAP.niche(START_ONLY)).toBe(`Niche: ${TYPED}`);
  });

  it("a row with niche_primary prints exactly what it did", () => {
    expect(PROFILE_ROLE_MAP.niche({ niche_primary: "fitness" })).toBe("Niche: fitness");
    expect(PROFILE_ROLE_MAP.niche({ niche_primary: "fitness", niche_sub: "home-workouts" })).toBe("Niche: fitness > home-workouts");
    expect(PROFILE_ROLE_MAP.niche({ niche_primary: "fitness", niche_sub: "home-workouts", niche: TYPED })).toBe(
      "Niche: fitness > home-workouts",
    );
  });

  it("a sub is printed only beside niche_primary, never beside the typed niche", () => {
    expect(PROFILE_ROLE_MAP.niche({ niche: TYPED, niche_sub: "home-workouts" })).toBe(`Niche: ${TYPED}`);
    expect(PROFILE_ROLE_MAP.niche({ niche_sub: "home-workouts" })).toBeNull();
  });
});

describe("the thin check", () => {
  it("a creator who only typed a niche at /start is not thin", () => {
    expect(isProfileThin(START_ONLY)).toBe(false);
  });

  it("a row with nothing, or a blank typed niche, is thin as before", () => {
    expect(isProfileThin(null)).toBe(true);
    expect(isProfileThin({})).toBe(true);
    expect(isProfileThin({ niche: "  " })).toBe(true);
    expect(isProfileThin({ niche_primary: "fitness" })).toBe(false);
  });

  it.each(["idea", "hooks", "script", "remix", "chat"] as const)(
    "%s: the bundle carries the typed niche and no cold-start line",
    (mode) => {
      const bundle = assembleBundle({ ask: "what should I post this week", platform: "tiktok", mode }, START_ONLY);
      expect(bundle).toContain(`Niche: ${TYPED}`);
      expect(bundle).not.toContain("Creator profile: thin");
    },
  );
});

describe("the idea card's grounding line", () => {
  it("a /start-only creator reads their own niche, as typed, not the baseline line", () => {
    expect(buildGroundingLine({ niche: "low-carb meals" }, "tiktok")).toEqual({
      line: "Because: low-carb meals",
      coldStart: false,
    });
  });

  it("a row with niche_primary reads exactly what it did", () => {
    expect(buildGroundingLine({ niche_primary: "food-cooking", niche_sub: "meal-prep", niche: TYPED }, "tiktok")).toEqual({
      line: "Because: food cooking · meal prep",
      coldStart: false,
    });
  });
});

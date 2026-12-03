import { describe, expect, it } from "vitest";

import { fillProfileFromBuild } from "../profile-from-build";

function fake(profile: Record<string, unknown> | null) {
  const updates: Record<string, unknown>[] = [];
  return {
    updates,
    client: {
      from() {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const b: any = {
          select: () => b,
          eq: () => b,
          maybeSingle: async () => ({ data: profile, error: null }),
          update: (v: Record<string, unknown>) => {
            updates.push(v);
            return { eq: async () => ({ error: null }) };
          },
        };
        return b;
      },
    },
  };
}

const tags = ["meal_prep", "budget cooking"];

describe("the profile filled by a finished build", () => {
  it("'let Attila work it out': the niche comes from the audience, the name from the account", async () => {
    const f = fake({ niche: null, niche_source: "account", display_name: null });
    await fillProfileFromBuild(f.client as never, "u1", { type: "personal", interestTags: tags, displayName: "Nia Cooks" });
    expect(f.updates).toEqual([{ niche: "meal prep, budget cooking", display_name: "Nia Cooks" }]);
  });

  it("a typed niche and a name already there are never overwritten", async () => {
    const f = fake({ niche: "budget meals", niche_source: "typed", display_name: "Nia" });
    await fillProfileFromBuild(f.client as never, "u1", { type: "personal", interestTags: tags, displayName: "Nia Cooks" });
    expect(f.updates).toEqual([]);
  });

  it("another creator's account (target) fills nothing: it is not theirs", async () => {
    const f = fake({ niche: null, niche_source: "account", display_name: null });
    await fillProfileFromBuild(f.client as never, "u1", { type: "target", interestTags: tags, displayName: "Someone" });
    expect(f.updates).toEqual([]);
  });

  it("no row: nothing", async () => {
    const f = fake(null);
    await fillProfileFromBuild(f.client as never, "u1", { type: "personal", interestTags: tags, displayName: "Nia" });
    expect(f.updates).toEqual([]);
  });
});

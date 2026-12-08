import { describe, it, expect } from "vitest";
import { pickSource } from "../pick-source";
import { sourceProof } from "@/lib/tools/runners/build-proof";
import { HookProofSchema } from "@/lib/tools/proof-schema";
import type { RetrievedExample } from "../types";

function ex(over: Partial<RetrievedExample> = {}): RetrievedExample {
  return {
    teardownId: "t-a",
    handle: "maker",
    videoUrl: "https://tiktok.com/@maker/video/1",
    coverUrl: "https://cdn.example/a.jpg",
    platform: "tiktok",
    multiplier: 12,
    views: 1_000_000,
    baselineLabel: "vs followers",
    fitLabel: "adjacent",
    hookArchetype: "contrarian",
    format: "listicle",
    visualSetting: "studio_set",
    editingStyle: "office-room-yap",
    hookTechniques: [],
    niche: "health-fitness",
    similarity: 0.71,
    spokenHook: "Stop buying protein bars.",
    hookTemplate: "Stop buying [product category].",
    template: null,
    idea: null,
    whyItWorks: null,
    sourcePool: "scraped",
    trustWeight: 0.6,
    fromPersonal: false,
    ...over,
  };
}

describe("pickSource", () => {
  it("returns null when nothing can be opened", () => {
    expect(pickSource([])).toBeNull();
    expect(pickSource([ex({ videoUrl: null }), ex({ handle: null })])).toBeNull();
  });

  it("a proven row beats a closer unproven one", () => {
    const unproven = ex({ teardownId: "near", multiplier: 1.4, similarity: 0.9 });
    const proven = ex({ teardownId: "proven", multiplier: 8, similarity: 0.55 });
    expect(pickSource([unproven, proven])?.teardownId).toBe("proven");
  });

  it("among proven rows the closest wins", () => {
    const far = ex({ teardownId: "far", similarity: 0.52 });
    const near = ex({ teardownId: "near", similarity: 0.8 });
    expect(pickSource([far, near])?.teardownId).toBe("near");
  });

  it("a measured similarity beats an unmeasured one", () => {
    const scraped = ex({ teardownId: "scraped", similarity: null, multiplier: 40 });
    const matched = ex({ teardownId: "matched", similarity: 0.5, multiplier: 5 });
    expect(pickSource([scraped, matched])?.teardownId).toBe("matched");
  });

  it("a full tie keeps the retrieval's own order", () => {
    expect(pickSource([ex({ teardownId: "first" }), ex({ teardownId: "second" })])?.teardownId).toBe("first");
  });
});

describe("sourceProof", () => {
  it("carries the row id and the spoken opening, and parses", () => {
    const proof = sourceProof(ex());
    expect(proof).toMatchObject({ handle: "maker", teardownId: "t-a", spokenHook: "Stop buying protein bars.", multiplier: 12 });
    expect(HookProofSchema.safeParse(proof).success).toBe(true);
  });

  it("states no number under the 3x bar", () => {
    expect(sourceProof(ex({ multiplier: 2 }))).toMatchObject({ multiplier: null, baselineLabel: null });
  });

  it("is null for a row with no handle", () => {
    expect(sourceProof(ex({ handle: null }))).toBeNull();
  });

  it("an old proof without the new fields still parses", () => {
    const { teardownId: _t, spokenHook: _s, ...old } = sourceProof(ex())!;
    expect(HookProofSchema.safeParse(old).success).toBe(true);
  });
});

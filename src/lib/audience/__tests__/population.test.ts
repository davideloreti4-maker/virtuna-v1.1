/**
 * Audience Sim v2 — Stage 2 population math (pure core).
 *
 * Proves the two load-bearing behaviours the spike established (design §8.2), now on the
 * PRODUCTION `AudienceSignature` shape:
 *   - the TWO independent stop-drivers (a strong hook carries a low-attention scroller with
 *     ZERO topic interest; on-topic substance carries a patient niche viewer) — the asymmetry
 *     the flat interest-gate erased;
 *   - a believable, DIFFERENTIATED distribution across content (different hooks rotate which
 *     segment leads), produced by pure arithmetic — no LLM in the scoring loop.
 * Plus the mechanical guarantees: determinism, share-weighted counts, axis-guard, legacy skip.
 */

import { describe, it, expect } from "vitest";
import type { AudienceSignature, SignaturePersona } from "../audience-types";
import {
  signatureHasPopulationAxes,
  expandSignature,
  pStop,
  reactPopulation,
  type ContentVector,
  type PopulationIndividual,
} from "../population";
import { GENERAL_BASELINE_SIGNATURE } from "../general-baseline-signature";
import characterizedHooks from "./fixtures/characterized-hooks.fixture.json";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

function makeSignature(personas: SignaturePersona[], topicVocab: string[]): AudienceSignature {
  return {
    creator_persona: {
      content_description: "x",
      context: "x",
      writing_style_sample: "x",
      format_signature: "x",
    },
    audience: {
      follower_tier: "10k-100k",
      maturity: "established",
      temperature_mix: { cold: 0.4, warm: 0.4, hot: 0.2 },
      interest_tags: ["magic"],
      what_resonates: "x",
      what_falls_flat: "x",
      persona_weights: { fyp: 0.4, niche: 0.3, loyalist: 0.2, cross_niche: 0.1 },
      personas,
      topic_vocab: topicVocab,
    },
    summary: "x",
    provenance: {
      handle: "@x",
      scraped_at: "2026-07-16",
      videos_analyzed: 8,
      videos_watched: 4,
      sub_coverage: "6/8",
    },
  };
}

/** A low-attention scroller who lives on the hook and cares about no niche subject. */
const SCROLLER: SignaturePersona = {
  archetype: "lurker",
  share: 0.6,
  temperature: "cold",
  disposition: "scanner",
  reaction_frame: "x",
  evidence: "x",
  display_name: "Dopamine Scrollers",
  reaction: {
    interests: {}, // no topical affinity at all
    hookSensitivity: 0.2,
    noveltyBias: 0.5,
    skepticism: 0.2,
    attentionSpan: 0.1, // hookAppetite ≈ 0.9
  },
  behavior: { watchThrough: 0.2, sharePropensity: 0.5, commentPropensity: 0.3, savePropensity: 0.1 },
};

/** A patient craft student — deep interest in the niche subject, indifferent to raw spectacle. */
const CRAFT_NERD: SignaturePersona = {
  archetype: "niche_deep_buyer",
  share: 0.4,
  temperature: "hot",
  disposition: "collector",
  reaction_frame: "x",
  evidence: "x",
  display_name: "Frame-by-frame editors",
  reaction: {
    interests: { craft: 0.9 },
    hookSensitivity: 0.8,
    noveltyBias: 0.3,
    skepticism: 0.5,
    attentionSpan: 0.9, // hookAppetite ≈ 0.1
  },
  behavior: { watchThrough: 0.9, sharePropensity: 0.2, commentPropensity: 0.4, savePropensity: 0.9 },
};

const VOCAB = ["craft", "spectacle"];

/** A broad-spectacle strong hook that hits NO niche subject. */
const SPECTACLE_HOOK: ContentVector = {
  topics: { spectacle: 0.9 },
  hookStrength: 0.95,
  novelty: 0.5,
  hype: 0.2,
  slowness: 0.1,
};
/** An on-topic craft hook: weaker opening, slow payoff, deep subject. */
const CRAFT_HOOK: ContentVector = {
  topics: { craft: 0.9 },
  hookStrength: 0.4,
  novelty: 0.3,
  hype: 0.1,
  slowness: 0.7,
};

const indiv = (p: SignaturePersona): PopulationIndividual => ({
  id: p.archetype,
  archetype: p.archetype,
  ...p.reaction!,
});

// ─── signatureHasPopulationAxes ───────────────────────────────────────────────

describe("signatureHasPopulationAxes", () => {
  it("true when topic_vocab non-empty AND ≥1 persona has reaction axes", () => {
    expect(signatureHasPopulationAxes(makeSignature([SCROLLER], VOCAB))).toBe(true);
  });
  it("false when topic_vocab is empty", () => {
    expect(signatureHasPopulationAxes(makeSignature([SCROLLER], []))).toBe(false);
  });
  it("false when no persona carries reaction axes (legacy/General)", () => {
    const legacy: SignaturePersona = { ...SCROLLER, reaction: undefined, behavior: undefined };
    expect(signatureHasPopulationAxes(makeSignature([legacy], VOCAB))).toBe(false);
  });
  it("false for null signature", () => {
    expect(signatureHasPopulationAxes(null)).toBe(false);
  });
});

// ─── The scorer's two independent stop-drivers (the asymmetry) ────────────────

describe("pStop — two independent stop-drivers", () => {
  it("a strong hook carries a low-attention scroller with ZERO topic interest", () => {
    const { p, why } = pStop(indiv(SCROLLER), SPECTACLE_HOOK);
    expect(p).toBeGreaterThan(0.5);
    expect(why).toBe("strong-hook");
  });
  it("that same spectacle hook does NOT carry a patient craft student (low hook appetite, no interest)", () => {
    const { p } = pStop(indiv(CRAFT_NERD), SPECTACLE_HOOK);
    expect(p).toBeLessThan(0.5);
  });
  it("on-topic substance carries the patient niche viewer (interest, not hook)", () => {
    const { p, why } = pStop(indiv(CRAFT_NERD), CRAFT_HOOK);
    expect(p).toBeGreaterThan(0.5);
    expect(why).toBe("interest");
  });
  it("the slow craft hook does NOT carry the impatient scroller", () => {
    const { p } = pStop(indiv(SCROLLER), CRAFT_HOOK);
    expect(p).toBeLessThan(0.5);
  });
});

// ─── expandSignature — determinism, counts, guard ─────────────────────────────

describe("expandSignature", () => {
  const sig = makeSignature([SCROLLER, CRAFT_NERD], VOCAB);

  it("is deterministic — same seed ⇒ byte-identical individuals", () => {
    const a = expandSignature(sig, { N: 200, seed: 42 });
    const b = expandSignature(sig, { N: 200, seed: 42 });
    expect(a).toEqual(b);
  });

  it("samples share-weighted counts (~60/40 of N)", () => {
    const people = expandSignature(sig, { N: 100, seed: 1 });
    const scrollers = people.filter((p) => p.archetype === "lurker").length;
    const nerds = people.filter((p) => p.archetype === "niche_deep_buyer").length;
    expect(scrollers).toBe(60);
    expect(nerds).toBe(40);
  });

  it("keeps all axes in [0,1] after jitter", () => {
    for (const p of expandSignature(sig, { N: 300, seed: 7 })) {
      for (const v of [p.hookSensitivity, p.noveltyBias, p.skepticism, p.attentionSpan]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it("skips personas without reaction axes (never samples a legacy slot)", () => {
    const legacy: SignaturePersona = { ...CRAFT_NERD, reaction: undefined };
    const mixed = makeSignature([SCROLLER, legacy], VOCAB);
    const people = expandSignature(mixed, { N: 100, seed: 1 });
    expect(people.every((p) => p.archetype === "lurker")).toBe(true);
  });
});

// ─── reactPopulation — aggregate integrity + differentiation ──────────────────

describe("reactPopulation", () => {
  const sig = makeSignature([SCROLLER, CRAFT_NERD], VOCAB);

  it("stop + scroll === total, and segments are sorted by share desc", () => {
    const agg = reactPopulation(sig, SPECTACLE_HOOK, { N: 1000, seed: 3 });
    expect(agg.stop + agg.scroll).toBe(agg.total);
    expect(agg.total).toBeGreaterThan(0);
    expect(agg.segments[0]!.archetype).toBe("lurker"); // 0.6 share leads
    expect(agg.segments[1]!.archetype).toBe("niche_deep_buyer");
  });

  it("names each segment with the CURATED archetype noun, never the generator's display_name", () => {
    // 2026-08-12 owner ruling (resting board), extended to the projection 2026-08-16: the
    // generator's labels ("Dopamine Scrollers", "The Tech Trend Hunter") name a mechanism or a
    // marketing persona; the curated table names a person. One set of names on every surface.
    const agg = reactPopulation(sig, SPECTACLE_HOOK, { N: 200, seed: 3 });
    const lurker = agg.segments.find((s) => s.archetype === "lurker");
    expect(lurker!.displayName).toBe("Quiet Watchers");
  });

  it("DIFFERENTIATES: the spectacle hook lights the scrollers, the craft hook lights the nerds", () => {
    const spectacle = reactPopulation(sig, SPECTACLE_HOOK, { N: 1000, seed: 3 });
    const craft = reactPopulation(sig, CRAFT_HOOK, { N: 1000, seed: 3 });

    const scrollerStop = (a: typeof spectacle) =>
      a.segments.find((s) => s.archetype === "lurker")!.stopPct;
    const nerdStop = (a: typeof spectacle) =>
      a.segments.find((s) => s.archetype === "niche_deep_buyer")!.stopPct;

    // spectacle: scrollers stop hard, nerds mostly scroll.
    expect(scrollerStop(spectacle)).toBeGreaterThan(nerdStop(spectacle));
    // craft: nerds stop hard, scrollers mostly scroll — the lead segment ROTATES.
    expect(nerdStop(craft)).toBeGreaterThan(scrollerStop(craft));
    // the overall distribution genuinely moves between the two hooks.
    expect(spectacle.stopPct).not.toBe(craft.stopPct);
  });

  it("stopPct is the counts' rate at ONE decimal — whole-percent rounding is gone", () => {
    // Whole-percent rounding collapsed every verdict onto clean integers, and the seal (which is
    // this number) came out reading 50/60/70 — a fabricated-number look on a real distribution.
    const agg = reactPopulation(sig, SPECTACLE_HOOK, { N: 1000, seed: 3 });
    expect(agg.stopPct).toBe(Math.round((1000 * agg.stop) / agg.total) / 10);
    for (const s of agg.segments) {
      expect(s.stopPct).toBe(Math.round((1000 * s.stop) / s.total) / 10);
    }
  });

  it("empty-topics content never crashes and yields a low-stop aggregate", () => {
    const agg = reactPopulation(sig, { topics: {}, hookStrength: 0.1, novelty: 0.5, hype: 0, slowness: 0.5 }, { N: 200, seed: 3 });
    expect(agg.total).toBe(200);
    expect(agg.stopPct).toBeLessThan(50);
  });
});

// ─── The per-person stop bar — a group no longer flips as one ─────────────────
//
// Measured 2026-12-04 on prod's stored text seals: 29% of group rows read exactly 0% or 100%
// ("Regulars: 0% would stop"). Cause: every individual stopped at the SAME bar (p > 0.5), and a
// group's people sit within ~0.3 logit of each other while its mean sits a median ~0.45 from that
// bar — so whole groups landed on one side together. Each individual now carries their own bar.
// The fixture is REAL characterizeContent output on the General baseline (see its `_about`).

describe("reactPopulation — per-person stop bar", () => {
  const vectors = (characterizedHooks as { hooks: Array<{ vector: ContentVector }> }).hooks.map(
    (h) => h.vector,
  );
  const sig = GENERAL_BASELINE_SIGNATURE;
  const rows = (spread?: number) =>
    vectors.flatMap((c) => reactPopulation(sig, c, { stopBarSpread: spread }).segments);
  const extremeShare = (segs: Array<{ stop: number; total: number }>) =>
    segs.filter((s) => s.stop === 0 || s.stop === s.total).length / segs.length;
  const headlines = (spread?: number) =>
    vectors.map((c) => reactPopulation(sig, c, { stopBarSpread: spread }).stopPct);
  const sd = (xs: number[]) => {
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
  };

  it("a spread of 0 IS the old shared bar, person for person", () => {
    for (const c of vectors) {
      const expected = new Map<string, number>();
      for (const p of expandSignature(sig)) {
        if (pStop(p, c).p > 0.5) expected.set(p.archetype, (expected.get(p.archetype) ?? 0) + 1);
      }
      for (const s of reactPopulation(sig, c, { stopBarSpread: 0 }).segments) {
        expect(s.stop).toBe(expected.get(s.archetype) ?? 0);
      }
    }
  });

  it("on real characterized hooks, few groups read exactly 0% or 100% (the shared bar made ~20%)", () => {
    expect(extremeShare(rows(0))).toBeGreaterThan(0.15); // the fixture still exercises the bug
    expect(extremeShare(rows())).toBeLessThan(0.08);
  });

  it("the headline keeps its meaning: small shifts, and hooks still spread apart", () => {
    const before = headlines(0);
    const after = headlines();
    const shifts = after.map((x, i) => Math.abs(x - before[i]!));
    expect(shifts.reduce((a, b) => a + b, 0) / shifts.length).toBeLessThan(5);
    expect(Math.max(...shifts)).toBeLessThan(10);
    // Drawing against the raw probability (spread 1) squeezes every hook into ~27-52% — this guards it.
    expect(sd(after)).toBeGreaterThan(0.75 * sd(before));
  });

  it("each person keeps their bar across hooks: a hook that raises everyone's odds never loses a stopper", () => {
    // Lowering slowness only shrinks the patience penalty, so no individual's p can fall.
    const slow = vectors.find((c) => c.slowness >= 0.8)!;
    const quick = { ...slow, slowness: slow.slowness - 0.5 };
    const a = reactPopulation(sig, slow);
    const b = reactPopulation(sig, quick);
    let gained = 0;
    for (const s of a.segments) {
      const t = b.segments.find((x) => x.archetype === s.archetype)!;
      expect(t.stop).toBeGreaterThanOrEqual(s.stop);
      gained += t.stop - s.stop;
    }
    expect(gained).toBeGreaterThan(0);
  });

  it("is deterministic with the bar on — same inputs, byte-identical aggregate", () => {
    expect(reactPopulation(sig, vectors[0]!)).toEqual(reactPopulation(sig, vectors[0]!));
  });
});

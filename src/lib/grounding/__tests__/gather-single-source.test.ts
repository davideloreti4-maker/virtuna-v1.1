// src/lib/grounding/__tests__/gather-single-source.test.ts
import { describe, it, expect, vi } from "vitest";
import { gatherCorpusForRun } from "../gather-for-run";
import { sourceProof } from "@/lib/tools/runners/build-proof";
import type { RetrievedExample } from "../types";
import type { retrieveCachedExamples } from "../retrieve";

type Retrieve = typeof retrieveCachedExamples;

function example(id: string, over: Partial<RetrievedExample> = {}): RetrievedExample {
  return {
    teardownId: id,
    handle: "maker",
    videoUrl: `https://tiktok.com/@maker/video/${id}`,
    coverUrl: null,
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

const stats = { matched: 5, good: 2, minRows: 2, minSimilarity: 0.5, rank: "topical" as const, archetypes: 2 };
const base = {
  enabled: true,
  skill: "hooks" as const,
  platform: "tiktok",
  queryCandidates: ["meal prep for students"],
  niche: null,
  single: true,
};
const noDistill = { distill: async (q: string) => q };

describe("gatherCorpusForRun — one proven video per run", () => {
  it("picks one row, builds a one-row corpus, and returns the source", async () => {
    // The seam only RETURNS the source; the runners announce it after assembly, from the receipt the
    // cards carry (a pick-time announcement could name a video the assembler then shed).
    const retrieve: Retrieve = async () => ({
      examples: [example("weak", { multiplier: 1.2, similarity: 0.9 }), example("proven", { multiplier: 9 })],
      enough: true,
      stats,
    });
    const r = await gatherCorpusForRun({ ...base, warnings: [] }, { retrieve, ...noDistill });
    expect(r.source?.teardownId).toBe("proven");
    expect(r.examples.map((e) => e.teardownId)).toEqual(["proven"]);
    expect(r.grounded).toBe(true);
    expect(r.corpus).toContain("ONE real short-form video");
    expect(sourceProof(r.source!)).toMatchObject({
      teardownId: "proven",
      handle: "maker",
      videoUrl: "https://tiktok.com/@maker/video/proven",
      multiplier: 9,
      spokenHook: "Stop buying protein bars.",
      hookTemplate: "Stop buying [product category].",
    });
  });

  it("no row can be opened → the nearest proven row with no similarity floor", async () => {
    const calls: unknown[] = [];
    const retrieve = vi.fn(async (_input, deps) => {
      calls.push(deps?.config?.minSimilarity);
      return deps?.config
        ? { examples: [example("fallback")], enough: true, stats }
        : { examples: [example("no-link", { videoUrl: null })], enough: true, stats };
    }) as unknown as Retrieve;
    const r = await gatherCorpusForRun({ ...base, warnings: [] }, { retrieve, ...noDistill });
    expect(r.source?.teardownId).toBe("fallback");
    expect(r.warrant).toBe("structural");
    expect(calls).toEqual([undefined, 0]);
  });

  it("a cache miss with no rows at all still grounds on the nearest proven row", async () => {
    const retrieve = vi.fn(async (_input, deps) =>
      deps?.config ? { examples: [example("near")], enough: true, stats } : { examples: [], enough: false, stats },
    ) as unknown as Retrieve;
    const r = await gatherCorpusForRun({ ...base, warnings: [] }, { retrieve, ...noDistill });
    expect(r.grounded).toBe(true);
    expect(r.source?.teardownId).toBe("near");
  });

  it("a failed paid scrape with an empty cache still grounds on the nearest proven row, and says the scrape failed", async () => {
    // Spec §1.1: never left without a source while the corpus has rows. Paying for "Find new
    // outliers" must not leave the run with less than the free path on the same topic.
    const retrieve = vi.fn(async (_input, deps) =>
      deps?.config ? { examples: [example("near")], enough: true, stats } : { examples: [], enough: false, stats },
    ) as unknown as Retrieve;
    const gather = vi.fn(async () => {
      throw new Error("Apify monthly usage cap reached");
    });
    const warnings: string[] = [];
    const r = await gatherCorpusForRun(
      { ...base, allowScrape: true, warnings },
      { retrieve, gather: gather as never, ...noDistill },
    );
    expect(gather).toHaveBeenCalledOnce();
    expect(r.source?.teardownId).toBe("near");
    expect(r.warrant).toBe("structural");
    expect(r.grounded).toBe(true);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("Apify monthly usage cap reached");
  });

  it("a failed paid scrape with nothing anywhere still degrades to none, warning once", async () => {
    const retrieve = vi.fn(async () => ({ examples: [], enough: false, stats })) as unknown as Retrieve;
    const warnings: string[] = [];
    const r = await gatherCorpusForRun(
      { ...base, allowScrape: true, warnings },
      {
        retrieve,
        gather: (async () => {
          throw new Error("Apify monthly usage cap reached");
        }) as never,
        ...noDistill,
      },
    );
    expect(r.source ?? null).toBeNull();
    expect(r.warrant).toBe("none");
    expect(warnings).toEqual(["grounding failed (degraded to ungrounded): Apify monthly usage cap reached"]);
  });

  it("a pinned source is used as given and retrieval never runs", async () => {
    const retrieve = vi.fn() as unknown as Retrieve;
    const fetchById = vi.fn(async (id: string) => example(id));
    const r = await gatherCorpusForRun({ ...base, warnings: [], pinnedSourceId: "hook-src" }, { retrieve, fetchById, ...noDistill });
    expect(fetchById).toHaveBeenCalledWith("hook-src");
    expect(retrieve).not.toHaveBeenCalled();
    expect(r.source?.teardownId).toBe("hook-src");
  });

  it("a pinned source that is gone falls back to retrieval", async () => {
    const retrieve: Retrieve = async () => ({ examples: [example("retrieved")], enough: true, stats });
    const r = await gatherCorpusForRun(
      { ...base, warnings: [], pinnedSourceId: "deleted" },
      { retrieve, fetchById: async () => null, ...noDistill },
    );
    expect(r.source?.teardownId).toBe("retrieved");
  });

  it("the loading rail calls the run's video proven only when it cleared the bar", async () => {
    // pickSource prefers a proven row; this run has only a sub-3× one, which still grounds it.
    const onEvidence = vi.fn();
    const retrieve: Retrieve = async () => ({ examples: [example("modest", { multiplier: 2.1 })], enough: true, stats });
    const r = await gatherCorpusForRun({ ...base, warnings: [], onEvidence }, { retrieve, ...noDistill });
    expect(r.source?.teardownId).toBe("modest");
    expect(onEvidence).toHaveBeenCalledOnce();
    const headline: string = onEvidence.mock.calls[0]![0].headline;
    expect(headline).toBe("Reading 1 real video matched to this subject");
    expect(headline).not.toMatch(/proven/i);
  });

  it("a curated exemplar (no number) is never called proven on the rail either", async () => {
    const onEvidence = vi.fn();
    const retrieve: Retrieve = async () => ({
      examples: [example("curated", { multiplier: null, sourcePool: "curated", baselineLabel: null })],
      enough: true,
      stats,
    });
    await gatherCorpusForRun({ ...base, warnings: [], onEvidence }, { retrieve, ...noDistill });
    expect(onEvidence.mock.calls[0]![0].headline).not.toMatch(/proven/i);
  });

  it("a video that cleared the bar keeps the proven headline", async () => {
    const onEvidence = vi.fn();
    const retrieve: Retrieve = async () => ({ examples: [example("proven", { multiplier: 9 })], enough: true, stats });
    await gatherCorpusForRun({ ...base, warnings: [], onEvidence }, { retrieve, ...noDistill });
    expect(onEvidence.mock.calls[0]![0].headline).toBe("Reading shape from 1 proven video");
  });

  it("without single the seam behaves as before", async () => {
    const retrieve: Retrieve = async () => ({ examples: [example("a"), example("b")], enough: true, stats });
    const r = await gatherCorpusForRun({ ...base, single: false, warnings: [] }, { retrieve, ...noDistill });
    expect(r.examples).toHaveLength(2);
    expect(r.source ?? null).toBeNull();
  });
});

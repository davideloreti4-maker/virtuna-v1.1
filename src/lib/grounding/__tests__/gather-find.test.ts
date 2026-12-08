// src/lib/grounding/__tests__/gather-find.test.ts
/**
 * The find step's pictures (spec 2026-12-07 §2.2): the seam reports the rows the pick compared, before
 * the pick, through `onFind` — never through `onEvidence`. The seam, the pick and the corpus block are
 * real; retrieval, the distiller and the fetch-by-id are the I/O edges.
 */
import { describe, it, expect, vi } from "vitest";
import { gatherCorpusForRun, type FindReport } from "../gather-for-run";
import type { RetrievedExample } from "../types";
import type { retrieveCachedExamples } from "../retrieve";

type Retrieve = typeof retrieveCachedExamples;

function example(id: string, over: Partial<RetrievedExample> = {}): RetrievedExample {
  return {
    teardownId: id,
    handle: "maker",
    videoUrl: `https://tiktok.com/@maker/video/${id}`,
    coverUrl: `https://cdn.example/${id}.jpg`,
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
const base = { enabled: true, skill: "hooks" as const, platform: "tiktok", queryCandidates: ["meal prep for students"], niche: null, single: true };
const noDistill = { distill: async (q: string) => q };

describe("gatherCorpusForRun — onFind", () => {
  it("reports the compared rows' covers once, before the pick, pictures only, at most six (owner 2026-12-08), unsafe covers skipped", async () => {
    const order: string[] = [];
    const reports: FindReport[] = [];
    const rows = [
      example("a"),
      example("b", { coverUrl: "javascript:alert(1)" }),
      example("c"),
      example("d"),
      example("e"),
      example("f"),
      example("g"),
      example("h"),
    ];
    const retrieve: Retrieve = async () => ({ examples: rows, enough: true, stats });
    const r = await gatherCorpusForRun(
      {
        ...base,
        warnings: [],
        onFind: (find) => {
          order.push("find");
          reports.push(find);
        },
        onEvidence: () => order.push("evidence"),
      },
      { retrieve, ...noDistill },
    );
    expect(r.source).toBeTruthy();
    expect(reports).toEqual([
      {
        carried: false,
        items: ["a", "c", "d", "e", "f", "g"].map((id) => ({ kind: "video", image: `https://cdn.example/${id}.jpg` })),
      },
    ]);
    // Before the pick's own evidence: the compared rows are what the find step looked through.
    expect(order).toEqual(["find", "evidence"]);
  });

  it("the fallback's wide rows replace the first report (they are what the pick chose from)", async () => {
    const reports: FindReport[] = [];
    const retrieve = vi.fn(async (_input: unknown, deps?: { config?: unknown }) =>
      deps?.config
        ? { examples: [example("wide")], enough: true, stats }
        : { examples: [example("closed", { handle: null, videoUrl: null })], enough: true, stats },
    ) as unknown as Retrieve;
    await gatherCorpusForRun({ ...base, warnings: [], onFind: (f) => reports.push(f) }, { retrieve, ...noDistill });
    expect(reports.map((f) => f.items.map((i) => i.image))).toEqual([["https://cdn.example/closed.jpg"], ["https://cdn.example/wide.jpg"]]);
  });

  it("a carried run says so at once, and reports nothing else when its pin holds", async () => {
    const reports: FindReport[] = [];
    const retrieve = vi.fn() as unknown as Retrieve;
    const r = await gatherCorpusForRun(
      { ...base, skill: "script" as const, warnings: [], pinnedSourceId: "td-pin", onFind: (f) => reports.push(f) },
      { retrieve, ...noDistill, fetchById: async () => example("td-pin") },
    );
    expect(r.source?.teardownId).toBe("td-pin");
    expect(reports).toEqual([{ carried: true, items: [] }]);
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("a carried run whose pin fails retrieves, and its report says it was not carried", async () => {
    const reports: FindReport[] = [];
    const retrieve: Retrieve = async () => ({ examples: [example("own")], enough: true, stats });
    await gatherCorpusForRun(
      { ...base, skill: "script" as const, warnings: [], pinnedSourceId: "td-gone", onFind: (f) => reports.push(f) },
      { retrieve, ...noDistill, fetchById: async () => null },
    );
    expect(reports).toEqual([
      { carried: true, items: [] },
      { carried: false, items: [{ kind: "video", image: "https://cdn.example/own.jpg" }] },
    ]);
  });

  it("not in single mode: nothing is reported", async () => {
    const onFind = vi.fn();
    const retrieve: Retrieve = async () => ({ examples: [example("a"), example("b")], enough: true, stats });
    await gatherCorpusForRun({ ...base, single: false, warnings: [], onFind }, { retrieve, ...noDistill });
    expect(onFind).not.toHaveBeenCalled();
  });

  it("a callback that throws costs the run nothing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const retrieve: Retrieve = async () => ({ examples: [example("a")], enough: true, stats });
    const r = await gatherCorpusForRun(
      {
        ...base,
        warnings: [],
        onFind: () => {
          throw new Error("listener died");
        },
      },
      { retrieve, ...noDistill },
    );
    expect(r.grounded).toBe(true);
    expect(r.source?.teardownId).toBe("a");
    // The listener WAS reached and its throw was logged, not merely never called.
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("find report failed (ignored): listener died"));
    warn.mockRestore();
  });
});

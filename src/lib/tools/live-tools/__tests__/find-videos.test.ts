/**
 * find-videos.test.ts — find_videos (spec 2026-12-10-router-askback-tools §5): a short subject is searched on TikTok live
 * through the gather pipeline (which writes what it finds to the library itself), and the videos come back as a compact
 * list for the model plus the same `corpus-references` card search_corpus draws, so the numbers on screen are the rows',
 * never the model's. A missing or overlong subject is refused before a cap slot is spent. Faked only at the gather
 * pipeline (Apify search + the extraction model + the library write); the block builder, the block registry and the
 * runner are real. Every handle and link here is invented.
 */
import { describe, expect, it, vi } from "vitest";

import { createLiveToolRunner, type LiveToolContext } from "@/lib/tools/live-tools";
import { check, run } from "@/lib/tools/live-tools/find-videos";
import { corpusReferencesBlock } from "@/lib/tools/blocks";
import { validateBlock } from "@/lib/tools/block-registry";
import type { GatherInput, GatherResult } from "@/lib/grounding/orchestrator";
import type { RetrievedExample } from "@/lib/grounding/types";

const ctx: LiveToolContext = { platform: "instagram", niche: "food" };

function example(i: number, over: Partial<RetrievedExample> = {}): RetrievedExample {
  return {
    teardownId: `00000000-0000-4000-8000-00000000000${i}`,
    handle: `example_creator_${i}`,
    videoUrl: `https://www.tiktok.com/@example_creator_${i}/video/10${i}`,
    coverUrl: null,
    platform: "tiktok",
    multiplier: 4 + i,
    views: 100_000 * (i + 1),
    baselineLabel: "vs followers",
    fitLabel: "adjacent",
    hookArchetype: "tutorial",
    format: "tutorial",
    visualSetting: null,
    editingStyle: null,
    hookTechniques: [],
    niche: null,
    spokenHook: `Opening line ${i}`,
    hookTemplate: `[Thing] in ${i} steps`,
    template: null,
    idea: null,
    whyItWorks: `Reason ${i}.`,
    sourcePool: "scraped",
    trustWeight: 0.6,
    fromPersonal: false,
    similarity: null,
    ...over,
  };
}

function gatherReturning(examples: RetrievedExample[]) {
  return vi.fn(async (_input: GatherInput): Promise<GatherResult> => ({
    examples,
    stats: { scraped: 30, selected: 6, withFollowers: 4, gated: examples.length, usable: examples.length },
  }));
}

describe("find_videos check (free, before a cap slot)", () => {
  it("passes a 2 to 80 character subject", () => {
    expect(check({ query: "fountain pen care" }, ctx)).toBeNull();
    expect(check({ query: "  ab  " }, ctx)).toBeNull();
    expect(check({ query: "x".repeat(80) }, ctx)).toBeNull();
  });

  it("refuses a missing, too short or too long subject, naming the tool and giving the creator a line", () => {
    for (const query of [undefined, 42, "", "   ", " a ", "x".repeat(81)]) {
      expect(check({ query }, ctx)).toEqual({
        ok: false,
        error: expect.stringContaining("find_videos"),
        tell_the_creator: expect.any(String),
      });
    }
  });

  it("takes platform tiktok or instagram, any case; none given is TikTok", () => {
    for (const platform of [undefined, "tiktok", "instagram", "Instagram", " TIKTOK "]) {
      expect(check({ query: "fountain pen care", platform }, ctx)).toBeNull();
    }
  });

  it("refuses any other platform before a slot, with a line for the creator", () => {
    for (const platform of ["youtube", "x", 42, ""]) {
      expect(check({ query: "fountain pen care", platform }, ctx)).toEqual({
        ok: false,
        error: expect.stringContaining("find_videos"),
        tell_the_creator: "I can search TikTok and Instagram only.",
      });
    }
  });

  it("on Instagram the subject must have a hashtag form (letters or digits); the same subject passes on TikTok", () => {
    expect(check({ query: "!!", platform: "instagram" }, ctx)).toMatchObject({ ok: false, error: expect.stringContaining("find_videos") });
    expect(check({ query: "!!" }, ctx)).toBeNull();
  });

  it("refuses once Stop is pressed", () => {
    const stopped = new AbortController();
    stopped.abort();
    expect(check({ query: "fountain pen care" }, { ...ctx, signal: stopped.signal })).toMatchObject({ ok: false });
  });
});

describe("find_videos run (a claimed slot)", () => {
  it("searches TikTok through the gather pipeline, 6 survivors from 30, and never tags the library rows with the asking creator's niche", async () => {
    const gather = gatherReturning([example(1)]);
    await run({ query: "  fountain pen care " }, ctx, { gather });
    expect(ctx.niche).toBe("food");
    expect(gather).toHaveBeenCalledWith({ query: "fountain pen care", platform: "tiktok", niche: null, topN: 6, scrapeCount: 30 });
  });

  it("platform instagram searches Instagram through the same pipeline, 6 survivors from 20 (the probed page)", async () => {
    const gather = gatherReturning([example(1, { platform: "instagram" })]);
    await run({ query: "fountain pen care", platform: "Instagram" }, ctx, { gather });
    expect(gather).toHaveBeenCalledWith({ query: "fountain pen care", platform: "instagram", niche: null, topN: 6, scrapeCount: 20 });
  });

  it("a failed Instagram search names Instagram to the creator", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const gather = vi.fn(async () => {
      throw new Error("Apify run status FAILED: nothing to read [apify:provider_unavailable]");
    });
    expect(await run({ query: "fountain pen care", platform: "instagram" }, ctx, { gather })).toEqual({
      ok: false,
      error: "the live search failed",
      tell_the_creator: "I couldn't search Instagram just now.",
    });
  });

  it("maps the rows for the model (at most 6) and draws the search_corpus card from the same rows", async () => {
    const rows = [1, 2, 3, 4, 5, 6, 7].map((i) => example(i));
    const result = await run({ query: "fountain pen care" }, ctx, { gather: gatherReturning(rows) });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.result.searched).toBe("fountain pen care");
    expect(result.result.found).toBe(7);
    const videos = result.result.videos as Array<Record<string, unknown>>;
    expect(videos).toHaveLength(6);
    expect(videos[0]).toEqual({
      handle: "example_creator_1",
      views: 200_000,
      multiplier: 5,
      baseline: "vs followers",
      hook: "Opening line 1",
      format: "tutorial",
      why: "Reason 1.",
    });

    // The card is the one search_corpus builds (topical: a live search on the subject), with no fit label: nothing
    // measured these videos against the creator's audience. The registry takes it.
    const built = corpusReferencesBlock("fountain pen care", "topical", rows);
    expect(result.blocks).toEqual([{ ...built, props: { ...built.props, sources: built.props.sources.map((s) => ({ ...s, fitLabel: null })) } }]);
    expect(validateBlock(result.blocks?.[0]).ok).toBe(true);
    const sources = (result.blocks?.[0] as { props: { sources: Array<Record<string, unknown>> } }).props.sources;
    expect(sources.map((s) => s.fitLabel)).toEqual([null, null, null, null]);
    expect(sources[1]).toMatchObject({ handle: "example_creator_2", views: 300_000, multiplier: 6, baselineLabel: "vs followers" });
  });

  it("hands the model a multiplier capped at 100x with one decimal, and only a spoken line as the hook", async () => {
    const rows = [
      example(2, { multiplier: 412 }),
      example(3, { multiplier: 7.456 }),
      example(4, { multiplier: 3, spokenHook: "[No spoken dialogue]", whyItWorks: "w".repeat(400) }),
    ];
    const result = await run({ query: "fountain pen care" }, ctx, { gather: gatherReturning(rows) });
    if (!result.ok) throw new Error("expected ok");
    const videos = result.result.videos as Array<Record<string, unknown>>;
    expect(videos.map((v) => v.multiplier)).toEqual([100, 7.5, 3]);
    expect(videos[2]?.hook).toBeNull();
    expect((videos[2]?.why as string).length).toBeLessThanOrEqual(200);
  });

  for (const platform of ["tiktok", "instagram"] as const) {
    it(`${platform}: a row under 3x against its stated baseline is not a proven video: not in the list, the count or the card`, async () => {
      const rows = [
        example(1, { multiplier: 1, baselineLabel: "vs niche" }), // admitted with no follower count, on the within-search figure
        example(2, { multiplier: 5, baselineLabel: "vs followers" }),
        example(3, { multiplier: null }),
        example(4, { multiplier: 2.99, baselineLabel: "vs followers" }),
        example(5, { multiplier: 3, baselineLabel: "vs niche" }),
      ];
      const result = await run({ query: "fountain pen care", platform }, ctx, { gather: gatherReturning(rows) });
      if (!result.ok) throw new Error("expected ok");
      expect(result.result.found).toBe(2);
      expect((result.result.videos as Array<Record<string, unknown>>).map((v) => [v.handle, v.multiplier, v.baseline])).toEqual([
        ["example_creator_2", 5, "vs followers"],
        ["example_creator_5", 3, "vs niche"],
      ]);
      const sources = (result.blocks?.[0] as { props: { sources: Array<Record<string, unknown>> } }).props.sources;
      expect(sources.map((s) => [s.handle, s.multiplier])).toEqual([
        ["example_creator_2", 5],
        ["example_creator_5", 3],
      ]);
      expect(validateBlock(result.blocks?.[0]).ok).toBe(true);
    });

    it(`${platform}: when no row clears 3x, the answer is "no proven videos" with no card`, async () => {
      const rows = [example(1, { multiplier: 1, baselineLabel: "vs niche" }), example(2, { multiplier: null })];
      expect(await run({ query: "fountain pen care", platform }, ctx, { gather: gatherReturning(rows) })).toEqual({
        ok: true,
        result: { searched: "fountain pen care", found: 0, note: "no proven videos turned up for that search" },
      });
    });
  }

  it("nothing found: an ok answer that says so, and no card", async () => {
    const result = await run({ query: "fountain pen care" }, ctx, { gather: gatherReturning([]) });
    expect(result).toEqual({
      ok: true,
      result: { searched: "fountain pen care", found: 0, note: "no proven videos turned up for that search" },
    });
  });

  it("a failed search answers as data with a line for the creator, never a throw", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const gather = vi.fn(async () => {
      throw new Error("Apify run status FAILED: nothing to read [apify:provider_unavailable]");
    });
    expect(await run({ query: "fountain pen care" }, ctx, { gather })).toEqual({
      ok: false,
      error: "the live search failed",
      tell_the_creator: expect.stringMatching(/^[^!—–]+$/),
    });
  });

  it("a Stop before the search spends nothing", async () => {
    const stopped = new AbortController();
    stopped.abort();
    const gather = gatherReturning([example(1)]);
    expect(await run({ query: "fountain pen care" }, { ...ctx, signal: stopped.signal }, { gather })).toMatchObject({ ok: false });
    expect(gather).not.toHaveBeenCalled();
  });
});

describe("find_videos through the runner", () => {
  it("a bad subject claims no slot", async () => {
    const claim = vi.fn(async () => "ok" as const);
    const runner = createLiveToolRunner({ claim });
    expect(await runner("find_videos", { query: "x" }, ctx)).toMatchObject({ ok: false });
    expect(claim).not.toHaveBeenCalled();
  });
});

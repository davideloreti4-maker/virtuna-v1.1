/**
 * read-video.test.ts — read_video (spec 2026-12-10-router-askback-tools §5): a link the library already holds is answered
 * from the library for free (no cap slot, no resolve); any other link is resolved, read by omni and decoded, the same
 * path the remix pipeline uses, and its temp file is always cleaned up. Faked only at the I/O boundaries (the library
 * read, Apify's resolve, the omni and decode model calls); the link parser, the omni-to-structural mapper, the
 * blueprint and the runner are real. Every link here is invented.
 */
import { describe, expect, it, vi } from "vitest";

import { createLiveToolRunner, type LiveToolContext, type LiveToolResult } from "@/lib/tools/live-tools";
import { check, run, type LibraryRow, type ReadVideoDeps } from "@/lib/tools/live-tools/read-video";
import { buildFixedBuckets } from "@/lib/engine/qwen/normalize-segments";
import type { OmniAnalysisOutput } from "@/lib/engine/qwen/omni-analysis";
import type { DecodeResult } from "@/lib/engine/remix/decode";

const ctx: LiveToolContext = { platform: "tiktok", niche: null };
const LINK = "https://www.tiktok.com/@example_creator/video/1234567890?is_from_webapp=1";
const CANONICAL = "https://www.tiktok.com/@example_creator/video/1234567890";

const ROW: LibraryRow = {
  id: "row-1",
  creator_handle: "example_creator",
  views: 1_250_000,
  outlier_multiplier: "12.3456",
  baseline_label: "vs followers",
  spoken_hook: "Nobody tells you this about meal prep",
  format: "talking-head",
  why_it_works: "Opens on a claim the viewer wants settled.",
};

const DECODE: DecodeResult = {
  beats: [
    { id: "hook_pattern", body: "Opens on a contrarian claim.", verdict: "present" },
    { id: "structure_pacing", body: "Three quick proofs.", verdict: "present" },
    { id: "the_turn", body: "No turn.", verdict: "absent" },
    { id: "emotional_beat", body: "Relief at the end.", verdict: "weak" },
  ],
  repeatable: ["claim first", "three proofs"],
  luck: [{ category: "algorithmic_outlier", note: "A spike." }],
  whyPlain: "It answers the question it raises within seconds.",
};

type Seg = { t_start: number; t_end: number; visual_event: string; audio_event: string; spoken_text?: string | null; on_screen_text?: string | null; scene_boundary_reason?: string };

/** The shape analyzeVideoWithOmni returns (geminiResult.analysis.* + top-level grids), as omni-to-structural.test builds it. */
function omniOutput(grid: { segments?: Seg[]; perceived?: Seg[] }): OmniAnalysisOutput {
  const analysis = {
    video_signals: { visual_production_quality: 7, hook_visual_impact: 8, pacing_score: 7, transition_quality: 6 },
    hook_decomposition: {
      visual_stop_power: 8,
      audio_hook_quality: 7,
      text_overlay_score: 5,
      first_words_speech_score: 8,
      weakest_modality: "text_overlay_score",
      visual_audio_coherence: 7,
      cognitive_load: 3,
    },
  };
  return {
    geminiResult: { analysis: analysis as never, cost_cents: 0 },
    wave0Result: { content_type: { type: "talking_head", confidence: 1 }, niche: { primary_slug: "food", micro_slug: "meal-prep", confidence: 1 } },
    audio_perceptual_score: null,
    signalAvailability: { gemini_hook: true, gemini_body: true, gemini_cta: true },
    segments: grid.segments,
    perceived_segments: grid.perceived,
  } as OmniAnalysisOutput;
}

const seg = (t_start: number, t_end: number, spoken: string, over: Partial<Seg> = {}): Seg => ({
  t_start,
  t_end,
  visual_event: `shot at ${t_start}`,
  audio_event: "voice",
  spoken_text: spoken,
  on_screen_text: null,
  scene_boundary_reason: "cut",
  ...over,
});

const PERCEIVED: Seg[] = [
  seg(0, 3, "Nobody tells you this.", { on_screen_text: "the truth" }),
  seg(3, 9, "First, cook once."),
  seg(9, 16, "Second, portion it."),
  seg(16, 22, "Third, freeze half."),
];

/** The answer's result, failing the test when the answer was not ok. */
function okResult(answer: LiveToolResult | null): Record<string, unknown> {
  if (!answer?.ok) throw new Error(`expected an ok answer, got ${JSON.stringify(answer)}`);
  return answer.result;
}

/** Every I/O dep faked; the counters are what the tests read. */
function fakes(over: Partial<ReadVideoDeps> = {}) {
  const cleanup = vi.fn(async () => {});
  const deps = {
    findInLibrary: vi.fn(async () => null as LibraryRow | null),
    beatTranscripts: vi.fn(async () => new Map<string, string[][]>()),
    resolve: vi.fn(async () => ({ signedUrl: "https://storage.example/signed", handle: "example_creator", views: 40_000, durationSeconds: 22, cleanup })),
    analyze: vi.fn(async () => omniOutput({ segments: PERCEIVED, perceived: PERCEIVED })),
    decode: vi.fn(async () => DECODE as DecodeResult | null),
    newId: () => "req-1",
    ...over,
  } satisfies ReadVideoDeps;
  return { deps, cleanup };
}

describe("read_video check (free, before any cap slot)", () => {
  it("refuses a missing link, naming the tool", async () => {
    const { deps } = fakes();
    expect(await check({}, ctx, deps)).toMatchObject({ ok: false, error: expect.stringContaining("read_video") });
    expect(deps.findInLibrary).not.toHaveBeenCalled();
  });

  it("refuses a link that is not a TikTok or Instagram video, with a line for the creator", async () => {
    const { deps } = fakes();
    for (const url of ["https://www.youtube.com/watch?v=abc", "https://www.tiktok.com/@example_creator", "not a link"]) {
      expect(await check({ url }, ctx, deps)).toEqual({
        ok: false,
        error: "not a TikTok or Instagram video link",
        tell_the_creator: "That link is not a TikTok or Instagram video.",
      });
    }
    expect(deps.findInLibrary).not.toHaveBeenCalled();
  });

  it("after Stop it reads nothing", async () => {
    const { deps } = fakes({ findInLibrary: vi.fn(async () => ROW) });
    const stopped = new AbortController();
    stopped.abort();
    expect(await check({ url: LINK }, { ...ctx, signal: stopped.signal }, deps)).toMatchObject({ ok: false });
    expect(deps.findInLibrary).not.toHaveBeenCalled();
  });

  it("a library hit is the answer: the row, its spoken beats, nothing resolved", async () => {
    const long = "x".repeat(500);
    const sections = [["Nobody tells you this.", "About meal prep."], [], ["Cook once."], [long], ...Array.from({ length: 8 }, (_, i) => [`beat ${i}`])];
    const { deps } = fakes({
      findInLibrary: vi.fn(async () => ROW),
      beatTranscripts: vi.fn(async (ids: string[]) => new Map([[ids[0]!, sections]])),
    });

    const result = await check({ url: LINK }, ctx, deps);

    expect(deps.findInLibrary).toHaveBeenCalledWith("tiktok", "1234567890");
    expect(deps.beatTranscripts).toHaveBeenCalledWith(["row-1"]);
    expect(deps.resolve).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      ok: true,
      result: {
        from: "library",
        handle: "example_creator",
        views: 1_250_000,
        multiplier: 12.3,
        baseline: "vs followers",
        hook: "Nobody tells you this about meal prep",
        format: "talking-head",
        why: "Opens on a claim the viewer wants settled.",
      },
    });
    const beats = okResult(result).beats as string[];
    expect(beats.slice(0, 2)).toEqual(["Nobody tells you this. About meal prep.", "Cook once."]);
    expect(beats).toHaveLength(8);
    expect(beats[2]!.length).toBeLessThanOrEqual(300);
  });

  it("a library row with no beat sentence is no answer: nothing to cite, so it goes on to the live path", async () => {
    for (const sections of [undefined, [], [[], ["   "]]]) {
      const { deps } = fakes({
        findInLibrary: vi.fn(async () => ROW),
        beatTranscripts: vi.fn(async (ids: string[]) => new Map(sections ? [[ids[0]!, sections]] : [])),
      });
      expect(await check({ url: LINK }, ctx, deps)).toBeNull();
    }
  });

  it("a library hit with one beat sentence is enough, and a missing hook or multiplier reads as null", async () => {
    const { deps } = fakes({
      findInLibrary: vi.fn(async () => ({ ...ROW, spoken_hook: null, outlier_multiplier: null })),
      beatTranscripts: vi.fn(async (ids: string[]) => new Map([[ids[0]!, [[], ["Cook once."]]]])),
    });
    expect(await check({ url: LINK }, ctx, deps)).toEqual({
      ok: true,
      result: expect.objectContaining({ from: "library", hook: null, multiplier: null, beats: ["Cook once."] }),
    });
  });

  it("a miss, a shortlink (no id to look up) and a failed library read all go on to the live path", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const miss = fakes();
    expect(await check({ url: LINK }, ctx, miss.deps)).toBeNull();

    const short = fakes({ findInLibrary: vi.fn(async () => ROW) });
    expect(await check({ url: "https://vm.tiktok.com/ZMabc123/" }, ctx, short.deps)).toBeNull();
    expect(short.deps.findInLibrary).not.toHaveBeenCalled();

    const broken = fakes({ findInLibrary: vi.fn(async () => Promise.reject(new Error("db down"))) });
    expect(await check({ url: LINK }, ctx, broken.deps)).toBeNull();
    vi.restoreAllMocks();
  });

  it("an Instagram link is looked up by its shortcode", async () => {
    const { deps } = fakes();
    await check({ url: "https://www.instagram.com/reel/AbC123xyz/?igsh=1" }, { ...ctx, platform: "instagram" }, deps);
    expect(deps.findInLibrary).toHaveBeenCalledWith("instagram", "AbC123xyz");
  });
});

describe("read_video through the runner", () => {
  const runner = (deps: ReadVideoDeps, claim: () => Promise<"ok" | "paused">) =>
    createLiveToolRunner({
      claim,
      tools: { read_video: { check: (a, c) => check(a, c, deps), run: (a, c) => run(a, c, deps) } },
    });

  it("a library hit claims no cap slot and resolves nothing", async () => {
    const { deps } = fakes({
      findInLibrary: vi.fn(async () => ROW),
      beatTranscripts: vi.fn(async (ids: string[]) => new Map([[ids[0]!, [["Nobody tells you this."]]]])),
    });
    const claim = vi.fn(async () => "ok" as const);
    expect(await runner(deps, claim)("read_video", { url: LINK }, ctx)).toMatchObject({ ok: true, result: { from: "library" } });
    expect(claim).not.toHaveBeenCalled();
    expect(deps.resolve).not.toHaveBeenCalled();
  });

  it("a library row with no beat sentence claims a slot and reads the video live", async () => {
    const { deps, cleanup } = fakes({ findInLibrary: vi.fn(async () => ROW) });
    const claim = vi.fn(async () => "ok" as const);
    expect(await runner(deps, claim)("read_video", { url: LINK }, ctx)).toMatchObject({ ok: true, result: { from: "live" } });
    expect(claim).toHaveBeenCalledTimes(1);
    expect(deps.resolve).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("a miss claims a slot, then reads the video live", async () => {
    const { deps, cleanup } = fakes();
    const claim = vi.fn(async () => "ok" as const);
    expect(await runner(deps, claim)("read_video", { url: LINK }, ctx)).toMatchObject({ ok: true, result: { from: "live" } });
    expect(claim).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("a miss on a paused day resolves nothing", async () => {
    const { deps } = fakes();
    expect(await runner(deps, async () => "paused")("read_video", { url: LINK }, ctx)).toMatchObject({ ok: false, error: "live search is paused for today" });
    expect(deps.resolve).not.toHaveBeenCalled();
  });
});

describe("read_video run (the live path)", () => {
  it("resolves the canonical link, reads it, and maps the timed beats and the decode", async () => {
    const { deps, cleanup } = fakes();
    const result = await run({ url: LINK }, ctx, deps);

    expect(deps.resolve).toHaveBeenCalledWith(CANONICAL, "req-1");
    expect(deps.analyze).toHaveBeenCalledWith("https://storage.example/signed", { platform: "tiktok" });
    expect(cleanup).toHaveBeenCalledTimes(1);
    const r = okResult(result);
    expect(r).toMatchObject({
      from: "live",
      handle: "example_creator",
      views: 40_000,
      duration_s: 22,
      has_speech: true,
      why: "It answers the question it raises within seconds.",
      repeatable: ["claim first", "three proofs"],
      beat_notes: [
        { beat: "hook_pattern", note: "Opens on a contrarian claim.", verdict: "present" },
        { beat: "structure_pacing", note: "Three quick proofs.", verdict: "present" },
        { beat: "the_turn", note: "No turn.", verdict: "absent" },
        { beat: "emotional_beat", note: "Relief at the end.", verdict: "weak" },
      ],
    });
    expect(r.note).toBeUndefined();
    const beats = r.beats as Array<{ start: number; end: number; role: string; said: string | null; on_screen: string | null; shows: string }>;
    expect(beats.length).toBeGreaterThan(1);
    expect(beats[0]).toMatchObject({ start: 0, role: "hook", said: "Nobody tells you this.", on_screen: "the truth", shows: "shot at 0" });
    expect(beats.at(-1)!.end).toBe(22);
    expect(beats.map((b) => b.said).join(" ")).toContain("Third, freeze half.");
  });

  it("keeps each text short enough for the chat model", async () => {
    const long = "word ".repeat(200);
    const { deps } = fakes({
      analyze: vi.fn(async () => omniOutput({ perceived: [seg(0, 3, long), seg(3, 9, "ok"), seg(9, 15, "ok")] })),
      decode: vi.fn(async () => ({ ...DECODE, whyPlain: long, repeatable: Array.from({ length: 20 }, () => long) })),
    });
    const r = okResult(await run({ url: LINK }, ctx, deps));
    expect((r.why as string).length).toBeLessThanOrEqual(300);
    expect((r.repeatable as string[]).every((x) => x.length <= 300)).toBe(true);
    expect((r.repeatable as string[]).length).toBeLessThanOrEqual(6);
    expect((r.beats as Array<{ said: string }>)[0]!.said.length).toBeLessThanOrEqual(300);
  });

  it("a fabricated (fixed-bucket) grid gives no timed beats, never invented times", async () => {
    // A resolve that measured no length and named no one: nothing to fall back on, so null, never the grid's 30 s.
    const cleanup = vi.fn(async () => {});
    const { deps } = fakes({
      resolve: vi.fn(async () => ({ signedUrl: "https://storage.example/signed", cleanup })),
      analyze: vi.fn(async () => omniOutput({ segments: buildFixedBuckets(30) })),
    });
    const result = await run({ url: LINK }, ctx, deps);
    expect(result).toMatchObject({
      ok: true,
      result: { from: "live", handle: null, views: null, duration_s: null, has_speech: null, beats: [], note: "no timed beats could be read from this video" },
    });
    expect(cleanup).toHaveBeenCalledTimes(1);

    // The actor's own measured length is real and is kept.
    const measured = fakes({ analyze: vi.fn(async () => omniOutput({ segments: buildFixedBuckets(30) })) });
    expect(await run({ url: LINK }, ctx, measured.deps)).toMatchObject({ ok: true, result: { duration_s: 22, beats: [] } });
  });

  it("a resolve that fails says the video could not be opened, and reads nothing", async () => {
    const { deps } = fakes({ resolve: vi.fn(async () => Promise.reject(new Error("IngestError[not_found]"))) });
    expect(await run({ url: LINK }, ctx, deps)).toMatchObject({
      ok: false,
      tell_the_creator: "I couldn't open that video. It may be private or removed.",
    });
    expect(deps.analyze).not.toHaveBeenCalled();
  });

  it("cleans up exactly once when the decode throws, and says the structure could not be read", async () => {
    const { deps, cleanup } = fakes({ decode: vi.fn(async () => Promise.reject(new Error("model down"))) });
    expect(await run({ url: LINK }, ctx, deps)).toMatchObject({ ok: false, tell_the_creator: "I couldn't read that video's structure." });
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("a failed read logs the error's name and the step, never its message (it may carry the signed link)", async () => {
    const SIGNED = "https://storage.example/videos/tmp/req-1.mp4?token=invented-token";
    const leak = new TypeError(`fetch failed for ${SIGNED}`);
    for (const [over, step] of [
      [{ analyze: vi.fn(async () => Promise.reject(leak)) }, "omni"],
      [{ decode: vi.fn(async () => Promise.reject(leak)) }, "decode"],
    ] as const) {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { deps } = fakes({ resolve: vi.fn(async () => ({ signedUrl: SIGNED, cleanup: vi.fn(async () => {}) })), ...over });
      expect(await run({ url: LINK }, ctx, deps)).toMatchObject({ ok: false, error: "the video's structure could not be read" });
      const lines = warn.mock.calls.map((c) => c.map(String).join(" "));
      warn.mockRestore();
      const failed = lines.filter((l) => l.includes("decode_failed"));
      expect(failed).toHaveLength(1);
      expect(failed[0]).toContain('"error":"TypeError"');
      expect(failed[0]).toContain(`"step":"${step}"`);
      for (const l of lines) {
        expect(l).not.toContain("storage.example");
        expect(l).not.toContain("invented-token");
        expect(l).not.toContain("fetch failed");
      }
    }
  });

  it("a decode that comes back empty, or an omni read with no structure, is a decode failure, cleaned up", async () => {
    for (const over of [
      { decode: vi.fn(async () => null) },
      { analyze: vi.fn(async () => ({ ...omniOutput({ perceived: PERCEIVED }), geminiResult: null })) },
      { analyze: vi.fn(async () => Promise.reject(new Error("omni timeout"))) },
    ] satisfies Partial<ReadVideoDeps>[]) {
      const { deps, cleanup } = fakes(over);
      expect(await run({ url: LINK }, ctx, deps)).toMatchObject({ ok: false, tell_the_creator: "I couldn't read that video's structure." });
      expect(cleanup).toHaveBeenCalledTimes(1);
    }
  });

  it("a Stop after the resolve spends nothing more, and still cleans up", async () => {
    const stop = new AbortController();
    const cleanup = vi.fn(async () => {});
    const { deps } = fakes({
      resolve: vi.fn(async () => {
        stop.abort();
        return { signedUrl: "https://storage.example/signed", cleanup };
      }),
    });
    expect(await run({ url: LINK }, { ...ctx, signal: stop.signal }, deps)).toMatchObject({ ok: false });
    expect(deps.analyze).not.toHaveBeenCalled();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("refuses a bad link on its own too (run can be reached without the check)", async () => {
    const { deps } = fakes();
    expect(await run({ url: "https://example.com/video/1" }, ctx, deps)).toMatchObject({ ok: false, error: "not a TikTok or Instagram video link" });
    expect(deps.resolve).not.toHaveBeenCalled();
  });
});

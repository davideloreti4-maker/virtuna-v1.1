// src/lib/engine/__tests__/video-link-branch.test.ts
/**
 * The pipeline's link branch, for both link fields and both platforms, and the run platform for an
 * upload and for text (spec 2026-12-07 §2-C/D).
 *
 * The real pipeline, the real link parser, the real fetchVideoMedia. Replaced only at the boundaries
 * this test cannot run: the Apify resolver (ApifyScrapingProvider), the CDN / Apify download (fetch),
 * Supabase (storage + the receipt RPC) and DashScope (openai). Apollo's call is aborted (no retry wait).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCreate, mockResolve, mockFetch, mockUpload, mockSign, mockRemove, mockRpc, mockLogWarn } = vi.hoisted(() => {
  process.env.ENGINE_AUDIO_SPLIT = "false"; // the unified omni read — no ffmpeg in this test
  process.env.DASHSCOPE_API_KEY = "test-key";
  process.env.APIFY_TOKEN = "test-apify-token";
  return {
    mockCreate: vi.fn(),
    mockResolve: vi.fn(),
    mockFetch: vi.fn(),
    mockUpload: vi.fn(),
    mockSign: vi.fn(),
    mockRemove: vi.fn(),
    mockRpc: vi.fn(),
    mockLogWarn: vi.fn(),
  };
});

vi.mock("openai", () => {
  const MockOpenAI = vi.fn(function (this: Record<string, unknown>) {
    this.chat = { completions: { create: mockCreate } };
  });
  return { default: MockOpenAI };
});
vi.mock("@/lib/logger", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/logger")>()),
  createLogger: vi.fn(() => ({ debug: vi.fn(), info: vi.fn(), warn: mockLogWarn, error: vi.fn(), child: vi.fn() })),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn() }));
vi.mock("@/lib/scraping/apify-provider", () => ({
  ApifyScrapingProvider: vi.fn(function (this: Record<string, unknown>) {
    this.resolveVideoUrl = mockResolve;
  }),
}));
vi.mock("@/lib/supabase/service", () => {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gt", "gte", "is", "not", "or", "in", "order", "limit", "maybeSingle", "single"]) {
    chain[m] = () => chain;
  }
  chain.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
  // An empty table answers a one-row read with no row, as Postgres does (never a list): the
  // engine's creator-profile read (by the owner's user_id) takes this path.
  chain.maybeSingle = () => ({ then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }) });
  return {
    createServiceClient: () => ({
      from: () => chain,
      rpc: mockRpc,
      storage: { from: () => ({ upload: mockUpload, createSignedUrl: mockSign, remove: mockRemove }) },
    }),
  };
});

import { runPredictionPipeline } from "../pipeline";
import { resetCircuitBreaker } from "../apollo-judge";
import { OmniAnalysisZodSchema } from "../qwen/schemas";
import { GENERAL_AUDIENCE } from "@/lib/audience/audience-repo";
import type { Audience } from "@/lib/audience/audience-types";
import { IngestError } from "@/lib/scraping/types";

const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==";
const REEL_CANONICAL = "https://www.instagram.com/reel/DgkqUK1xkF0/";
const CDN_MP4 = "https://scontent-lhr8-1.cdninstagram.com/o1/v/t16/f2/m86/clip.mp4?efg=x&oh=y";
const IG_COVER = "https://scontent-lhr8-1.cdninstagram.com/v/t51/cover.jpg";
const TIKTOK = "https://www.tiktok.com/@isi_comedy1/video/7645695501630737697";
const APIFY_MP4 = "https://api.apify.com/v2/key-value-stores/store123/records/video-test.mp4?signature=abc";
const IG_AUDIENCE: Audience = { ...GENERAL_AUDIENCE, id: "aud-ig", is_general: false, platform: "instagram" };

type Sent = { messages: Array<{ role: string; content: unknown }> };
const systemPrompts = (): string[] =>
  mockCreate.mock.calls.map((call) => {
    const system = (call[0] as Sent).messages.find((m) => m.role === "system")?.content;
    return typeof system === "string" ? system : "";
  });
const omniSystem = () => systemPrompts().find((s) => s.includes("content analyst operating as a pure PERCEPTION sensor")) ?? "";
const apolloSystem = () => systemPrompts().find((s) => s.startsWith("# Apollo Knowledge Core")) ?? "";
const textSystem = () => systemPrompts().find((s) => s.includes(" content analyst. Analyze the provided content")) ?? "";
const authorizationOf = (call: unknown[]) => new Headers((call[1] as RequestInit | undefined)?.headers).get("authorization");
const reply = (content: string) => ({ choices: [{ message: { content } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });

/** Apollo's call is aborted (no retry wait); every other call gets "{}", an answer its caller rejects. */
async function answerRejectably(params: Sent) {
  const system = params.messages.find((m) => m.role === "system")?.content;
  if (typeof system === "string" && system.startsWith("# Apollo Knowledge Core")) {
    const aborted = new Error("aborted by the test");
    aborted.name = "AbortError";
    throw aborted;
  }
  return reply("{}");
}

beforeEach(() => {
  vi.clearAllMocks();
  resetCircuitBreaker();
  vi.stubGlobal("fetch", mockFetch);
  mockFetch.mockResolvedValue({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(1024) });
  mockUpload.mockResolvedValue({ error: null });
  mockRemove.mockResolvedValue({ error: null });
  mockSign.mockResolvedValue({ data: { signedUrl: "https://supabase.test/signed/clip.mp4" }, error: null });
  mockRpc.mockResolvedValue({ error: null });
  mockCreate.mockImplementation(answerRejectably);
});

describe("a video_url run on an Instagram reel", () => {
  beforeEach(() => {
    mockResolve.mockResolvedValue({
      mp4Url: CDN_MP4,
      durationSeconds: 21,
      coverUrl: IG_COVER,
      handle: "zachking",
      views: 1_250_000,
      videoUrl: REEL_CANONICAL,
      platform: "instagram",
    });
  });
  const run = () =>
    runPredictionPipeline(
      { input_mode: "video_url", video_url: REEL, content_type: "video", mode: "score" },
      { requestId: "req-1", userId: "user-1", analysisId: "an-1" },
    );

  it("resolves the link as sent, and downloads from the CDN without the Apify token", async () => {
    await run();
    expect(mockResolve).toHaveBeenCalledWith(REEL);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0]![0]).toBe(CDN_MP4);
    expect(authorizationOf(mockFetch.mock.calls[0]!)).toBeNull();
  });

  it("keeps the video at the owner's instagram- path and returns it", async () => {
    const result = await run();
    expect(mockUpload).toHaveBeenCalledWith("user-1/instagram-req-1.mp4", expect.any(ArrayBuffer), {
      contentType: "video/mp4",
      upsert: true,
    });
    expect(result.video_storage_path).toBe("user-1/instagram-req-1.mp4");
  });

  it("publishes a source receipt that names the platform", async () => {
    await run();
    await vi.waitFor(() => expect(mockRpc).toHaveBeenCalled());
    expect(mockRpc).toHaveBeenCalledWith("patch_analysis_variants", {
      p_id: "an-1",
      p_patch: {
        source: { cover_url: IG_COVER, handle: "zachking", views: 1_250_000, video_url: REEL_CANONICAL, platform: "instagram" },
      },
    });
  });

  it("watches it as an Instagram Reel: omni and Apollo name Instagram, never TikTok", async () => {
    await run();
    expect(omniSystem()).toContain("You are an expert Instagram Reels content analyst");
    expect(omniSystem()).not.toContain("TikTok content analyst");
    expect(apolloSystem()).toContain("for one Instagram Reel (JSON below)");
  });

  it("a refused CDN download is download_failed, logged with its status and the CDN host only", async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 403, arrayBuffer: async () => new ArrayBuffer(0) });
    await expect(run()).rejects.toMatchObject({ name: "LinkReadError", kind: "download_failed" });
    expect(mockLogWarn).toHaveBeenCalledWith("mp4_download_failed", {
      platform: "instagram",
      status: 403,
      host: "scontent-lhr8-1.cdninstagram.com",
    });
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it("a download that THROWS (reset, DNS, abort) is download_failed too, logged with the CDN host and undici's cause", async () => {
    // undici's shape: a bare "fetch failed", the reason under `cause`.
    const reset = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
    mockFetch.mockRejectedValue(new TypeError("fetch failed", { cause: reset }));
    const err = await run().then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toMatchObject({ name: "LinkReadError", kind: "download_failed" });
    const cause = (err as { cause?: unknown }).cause;
    expect(cause).toBeInstanceOf(IngestError);
    expect(cause).toMatchObject({ kind: "download_failed", url: REEL_CANONICAL });
    expect(mockLogWarn).toHaveBeenCalledWith("mp4_download_failed", {
      platform: "instagram",
      status: null,
      host: "scontent-lhr8-1.cdninstagram.com",
      error: "TypeError: fetch failed",
      cause: "Error: read ECONNRESET [ECONNRESET]",
    });
    const logged = JSON.stringify(mockLogWarn.mock.calls.filter((c) => c[0] === "mp4_download_failed"));
    expect(logged).not.toContain("efg=");
    expect(logged).not.toContain("?");
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it("a receipt the resolver gave no link for names the canonical link, never the share link", async () => {
    mockResolve.mockResolvedValue({ mp4Url: CDN_MP4, durationSeconds: 21, coverUrl: IG_COVER, platform: "instagram" });
    await run();
    await vi.waitFor(() => expect(mockRpc).toHaveBeenCalled());
    const patch = mockRpc.mock.calls[0]![1] as { p_patch: { source: { video_url: string } } };
    expect(patch.p_patch.source.video_url).toBe(REEL_CANONICAL);
  });
});

describe("a tiktok_url run (older clients) runs as before", () => {
  it("TikTok path, TikTok prompts, the Apify token on the Apify download, receipt says tiktok", async () => {
    mockResolve.mockResolvedValue({
      mp4Url: APIFY_MP4,
      durationSeconds: 17,
      coverUrl: "https://p16-sign.tiktokcdn.com/cover.jpg",
      handle: "isi_comedy1",
      views: 900,
      videoUrl: TIKTOK,
      platform: "tiktok",
    });
    const result = await runPredictionPipeline(
      { input_mode: "tiktok_url", tiktok_url: TIKTOK, content_type: "video", mode: "score" },
      { requestId: "req-1", userId: "user-1", analysisId: "an-1" },
    );
    expect(mockResolve).toHaveBeenCalledWith(TIKTOK);
    expect(authorizationOf(mockFetch.mock.calls[0]!)).toBe("Bearer test-apify-token");
    expect(result.video_storage_path).toBe("user-1/tiktok-req-1.mp4");
    expect(omniSystem()).toContain("You are an expert TikTok content analyst");
    await vi.waitFor(() => expect(mockRpc).toHaveBeenCalled());
    const patch = mockRpc.mock.calls[0]![1] as { p_patch: { source: { platform: string } } };
    expect(patch.p_patch.source.platform).toBe("tiktok");
  });
});

describe("an upload runs on its sent platform, else its audience's", () => {
  const upload = {
    input_mode: "video_upload" as const,
    video_storage_path: "user-1/clip.mp4",
    content_type: "video" as const,
    mode: "score" as const,
  };

  it("an Instagram audience frames it as an Instagram Reel", async () => {
    await runPredictionPipeline(upload, { requestId: "req-1", audience: IG_AUDIENCE });
    expect(omniSystem()).toContain("You are an expert Instagram Reels content analyst");
  });

  it("a sent platform wins over the audience", async () => {
    await runPredictionPipeline({ ...upload, platform: "tiktok" }, { requestId: "req-1", audience: IG_AUDIENCE });
    expect(omniSystem()).toContain("You are an expert TikTok content analyst");
  });

  it("General is TikTok", async () => {
    await runPredictionPipeline(upload, { requestId: "req-1", audience: GENERAL_AUDIENCE });
    expect(omniSystem()).toContain("You are an expert TikTok content analyst");
  });
});

describe("text is TikTok", () => {
  it("even on an Instagram audience", async () => {
    await runPredictionPipeline(
      { input_mode: "text", content_text: "Three gym mistakes every beginner makes", content_type: "video", mode: "score" },
      { requestId: "req-1", audience: IG_AUDIENCE },
    );
    expect(textSystem()).toContain("You are a TikTok content analyst.");
  });
});

// ── An Instagram run, as SENT through the pipeline: the fold and the text analysis ──────────────
// platform-prompts.test.ts proves each builder swaps only the platform phrase; these prove the
// pipeline hands the run's platform to them. Compared with the TikTok text captured before the
// Instagram change (fixtures/tiktok-prompts), so "only the phrase moved" is checked, not just "it
// says Instagram somewhere".

const tiktokFixture = (name: string): string =>
  readFileSync(join(__dirname, "fixtures", "tiktok-prompts", `${name}.txt`), "utf8");

/** `actual` is the TikTok fixture with its one `from` swapped for `to`, and nothing else changed. */
function expectOnlySwap(actual: string, name: string, from: string, to: string): void {
  const tiktok = tiktokFixture(name);
  expect(tiktok.split(from), `${name} holds "${from}" once`).toHaveLength(2);
  expect(actual, name).toBe(tiktok.replace(from, to));
}

/** A read omni's schema accepts (no drift, so no retry), so the run goes on to the fold. */
const OMNI_ANSWER = JSON.stringify(
  OmniAnalysisZodSchema.parse({
    content_type: "comedy",
    niche_primary_slug: "comedy",
    niche_micro_slug: null,
    hook_visual_impact: 9,
    hook_decomposition: {
      visual_stop_power: 9,
      audio_hook_quality: 8,
      text_overlay_score: 6,
      first_words_speech_score: 8,
      weakest_modality: "text_overlay_score",
      visual_audio_coherence: 9,
      cognitive_load: 3,
      watermark_detected: { tiktok: false, ig: false, yt: false },
    },
    video_signals: { visual_production_quality: 8, pacing_score: 9, transition_quality: 7 },
    cta_segment: { cta_present: false, strength: null, type: null, rationale: "no CTA" },
    audio_signals: {
      voice_clarity_0_10: 8,
      audio_hook_first_2s_0_10: 8,
      silence_ratio: 0.05,
      voiceover_ratio: 0.6,
      music_ratio: 0.35,
      audio_description: "spoken lines over light music",
    },
    audio_perceptual_score: 80,
    emotion_arc: [
      { timestamp_ms: 0, intensity_0_1: 0.4, label: "curious" },
      { timestamp_ms: 6000, intensity_0_1: 0.8, label: "surprised" },
      { timestamp_ms: 12000, intensity_0_1: 0.6, label: "amused" },
    ],
    hook_verbatim: { spoken_words: "Watch what happens when I open this door", on_screen_text: null },
    segments: [
      { t_start: 0, t_end: 3, visual_event: "close-up on a door", audio_event: "speech", spoken_text: "Watch what happens" },
      { t_start: 3, t_end: 8, visual_event: "the door opens on a beach", audio_event: "music swells", spoken_text: null },
      { t_start: 8, t_end: 12, visual_event: "he walks through, grinning", audio_event: "laughter", spoken_text: null },
    ],
  }),
);

const isOmniCall = (params: Sent): boolean => {
  const user = params.messages.find((m) => m.role === "user")?.content;
  return Array.isArray(user) && user.some((p: { type?: string }) => p.type === "video_url")
    && user.some((p: { type?: string; text?: string }) => p.type === "text" && (p.text ?? "").startsWith("Analyze this "));
};
const foldSystem = () => systemPrompts().find((s) => s.startsWith("You are simulating TEN ")) ?? "";

describe("an Instagram run sends Instagram Reels prompts all the way through", () => {
  beforeEach(() => {
    mockResolve.mockResolvedValue({
      mp4Url: CDN_MP4,
      durationSeconds: 21,
      coverUrl: IG_COVER,
      handle: "zachking",
      views: 1_250_000,
      videoUrl: REEL_CANONICAL,
      platform: "instagram",
    });
    // omni answers with a good read (so the fold runs); Apollo is aborted; the rest get "{}".
    mockCreate.mockImplementation(async (params: Sent) => (isOmniCall(params) ? reply(OMNI_ANSWER) : answerRejectably(params)));
  });
  const reel = { input_mode: "video_url" as const, video_url: REEL, content_type: "video" as const, mode: "score" as const };

  it("the fold, on an Instagram link: only the platform phrase differs from TikTok's", async () => {
    await runPredictionPipeline(reel, { requestId: "req-1", userId: "user-1" });
    expectOnlySwap(foldSystem(), "fold-system", "You are simulating TEN TikTok viewers", "You are simulating TEN Instagram Reels viewers");
  });

  it("the fold, on an upload tested on an Instagram audience", async () => {
    await runPredictionPipeline(
      { input_mode: "video_upload", video_storage_path: "user-1/clip.mp4", content_type: "video", mode: "score" },
      { requestId: "req-1", audience: IG_AUDIENCE },
    );
    expectOnlySwap(foldSystem(), "fold-system", "You are simulating TEN TikTok viewers", "You are simulating TEN Instagram Reels viewers");
  });

  // There is no Instagram text analysis to check here any more: a link whose video cannot be read
  // ends the run (spec 2026-12-07 §4, below), and a text run is TikTok. platform-prompts.test.ts
  // still pins the builder's Instagram phrase.
});

describe("a link whose video cannot be read ENDS the run (spec 2026-12-07 §4) — TikTok and Instagram alike", () => {
  const resolvedReel = {
    mp4Url: CDN_MP4,
    durationSeconds: 21,
    coverUrl: IG_COVER,
    handle: "zachking",
    views: 1_250_000,
    videoUrl: REEL_CANONICAL,
    platform: "instagram",
  };
  const reelRun = () =>
    runPredictionPipeline(
      { input_mode: "video_url", video_url: REEL, content_type: "video", mode: "score" },
      { requestId: "req-1", userId: "user-1", analysisId: "an-1" },
    );

  it("a refused CDN download: download_failed, nothing uploaded, nothing read", async () => {
    mockResolve.mockResolvedValue(resolvedReel);
    mockFetch.mockResolvedValue({ ok: false, status: 403, arrayBuffer: async () => new ArrayBuffer(0) });
    await expect(reelRun()).rejects.toMatchObject({ name: "LinkReadError", kind: "download_failed", platform: "instagram" });
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled(); // no omni read, no text-only fallback, no Apollo
  });

  it.each([["not_found"], ["no_media_url"], ["upstream_limit"], ["scrape_failed"]] as const)(
    "a resolver refusal (%s) ends the run with that kind, before any download",
    async (kind) => {
      mockResolve.mockRejectedValue(new IngestError(kind, REEL));
      await expect(reelRun()).rejects.toMatchObject({ name: "LinkReadError", kind, platform: "instagram" });
      expect(mockFetch).not.toHaveBeenCalled();
      expect(mockCreate).not.toHaveBeenCalled();
    },
  );

  it("a TikTok link fails the same way — no text-only Reading of an empty caption", async () => {
    mockResolve.mockRejectedValue(new IngestError("not_found", TIKTOK));
    await expect(
      runPredictionPipeline(
        { input_mode: "tiktok_url", tiktok_url: TIKTOK, content_type: "video", mode: "score" },
        { requestId: "req-1", userId: "user-1" },
      ),
    ).rejects.toMatchObject({ name: "LinkReadError", kind: "not_found", platform: "tiktok" });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("a re-host that uploaded but could not be signed ends the run (kind null) and drops the upload", async () => {
    mockResolve.mockResolvedValue(resolvedReel);
    mockSign.mockResolvedValue({ data: null, error: { message: "sign failed" } });
    await expect(reelRun()).rejects.toMatchObject({ name: "LinkReadError", kind: null, platform: "instagram" });
    expect(mockRemove).toHaveBeenCalledWith(["user-1/instagram-req-1.mp4"]);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  // The share link as pasted carries the sharer's `?igsh=` tracker. The error and the log line name
  // the link by its canonical form, never the share link (the resolver's own IngestError names the
  // link it was handed, so a raw one must not ride out in the cause).
  /** Every string an error carries: its own fields, its stack and its whole cause chain. */
  const everyStringOf = (value: unknown): string => {
    const seen = new Set<unknown>();
    const out: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === "string") out.push(v);
      if (v === null || typeof v !== "object" || seen.has(v)) return;
      seen.add(v);
      for (const key of Object.getOwnPropertyNames(v)) walk((v as Record<string, unknown>)[key]);
    };
    walk(value);
    return out.join("\n");
  };

  it.each([
    [
      "the resolver refuses the share link",
      () => mockResolve.mockRejectedValue(new IngestError("not_found", REEL)),
      { name: "IngestError", kind: "not_found", url: REEL_CANONICAL },
    ],
    [
      "the CDN refuses the download",
      () => {
        mockResolve.mockResolvedValue(resolvedReel);
        mockFetch.mockResolvedValue({ ok: false, status: 403, arrayBuffer: async () => new ArrayBuffer(0) });
      },
      { name: "IngestError", kind: "download_failed", url: REEL_CANONICAL },
    ],
    [
      "the re-host cannot be signed",
      () => {
        mockResolve.mockResolvedValue(resolvedReel);
        mockSign.mockResolvedValue({ data: null, error: { message: "sign failed" } });
      },
      { message: "re-host signed URL failed: sign failed" },
    ],
  ])("%s: the error and the log name the canonical link, `igsh` nowhere", async (_, arrange, cause) => {
    arrange();
    const error = await reelRun().then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ name: "LinkReadError" });
    expect(everyStringOf(error)).not.toContain("igsh");
    expect(JSON.stringify(mockLogWarn.mock.calls)).not.toContain("igsh");
    expect(error).toMatchObject({ cause });
  });
});

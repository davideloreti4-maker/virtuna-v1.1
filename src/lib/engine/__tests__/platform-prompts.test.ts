/**
 * Platform prompts — TikTok runs stay byte-identical; Instagram runs name Instagram Reels
 * (spec 2026-12-07 §2-D).
 *
 * Every prompt that names TikTok as the place a video is watched is rendered here the way the app
 * SENDS it, and compared byte for byte with the text captured BEFORE the Instagram change
 * (fixtures/tiktok-prompts/*.txt). TikTok scores cannot move if TikTok prompts cannot move.
 *
 * Replaced only at the boundaries this test cannot run: DashScope (openai), ffmpeg + the audio
 * bucket for the split's audio track, and Supabase for the pipeline's reads. Every model call gets
 * an answer its caller rejects, so each caller makes its first call and the FIRST call of each kind
 * is the one compared. Two exceptions: the split's two legs get answers their schemas accept, so the
 * split goes on to make its coherence call (which only runs on two good legs); and Apollo's call is
 * aborted, because Apollo waits 1 s and 3 s before retrying a bad answer and an aborted call is not
 * retried.
 *
 * The fixtures are captured ONCE, on a tree with no prompt edit, and never regenerated:
 *   CAPTURE_TIKTOK_PROMPTS=1 NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/platform-prompts.test.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const { mockCreate } = vi.hoisted(() => {
  // The unified omni read runs only with the modality split off. The split's legs are rendered by
  // calling runModalitySplit directly, which does not read this flag.
  process.env.ENGINE_AUDIO_SPLIT = "false";
  process.env.DASHSCOPE_API_KEY = "test-key";
  return { mockCreate: vi.fn() };
});

vi.mock("openai", () => {
  const MockOpenAI = vi.fn(function (this: Record<string, unknown>) {
    this.chat = { completions: { create: mockCreate } };
  });
  return { default: MockOpenAI };
});
vi.mock("@/lib/logger", () => ({
  createLogger: vi.fn(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() })),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn() }));
// ffmpeg + the private audio bucket: the split's I/O. A parked track is all the legs need to be called.
vi.mock("@/lib/engine/qwen/split/audio-track", () => ({
  extractAudioTrack: vi.fn(async () => Buffer.from("not really an mp3")),
  parkAudioAndSign: vi.fn(async () => ({ path: "split/guard.mp3", signedUrl: "https://supabase.test/audio/guard.mp3" })),
  dropParkedAudio: vi.fn(),
}));
// Supabase: the pipeline's creator-context read finds nothing (cold start).
vi.mock("@/lib/supabase/service", () => {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gt", "gte", "is", "not", "or", "in", "order", "limit", "maybeSingle", "single"]) {
    chain[m] = () => chain;
  }
  chain.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
  return {
    createServiceClient: () => ({
      from: () => chain,
      rpc: async () => ({ error: null }),
      storage: { from: () => ({}) },
    }),
  };
});

import { analyzeVideoWithOmni } from "@/lib/engine/qwen/omni-analysis";
import { runModalitySplit } from "@/lib/engine/qwen/split/run";
import { AudioLegZodSchema, VideoLegZodSchema } from "@/lib/engine/qwen/split/schemas";
import { runPredictionPipeline } from "@/lib/engine/pipeline";
import { reasonWithDeepSeek, resetCircuitBreaker } from "@/lib/engine/apollo-judge";
import { apolloSystemPrompt } from "@/lib/engine/apollo-core";
import { foldSystemPrompt } from "@/lib/engine/wave3/fold-prompts";
import { textAnalysisMessages } from "@/lib/engine/text-analysis-prompt";
import type { AnalysisInput } from "@/lib/engine/types";
import { makeGeminiAnalysis, makeRuleScoreResult, makeTrendEnrichment } from "./factories";
import { runFold } from "@/lib/engine/wave3/fold";
import { selectPersonaSlots } from "@/lib/engine/wave3/persona-registry";
import type { VideoPlatform } from "@/lib/platform/video-link";

// ── inputs (fixed: the fixtures were rendered from exactly these) ─────────────────────────────
const FIXTURES = join(__dirname, "fixtures", "tiktok-prompts");
const CAPTURE = process.env.CAPTURE_TIKTOK_PROMPTS === "1";
const VIDEO_URL = "https://supabase.test/videos/guard.mp4";
const HINTS = { niche: "fitness", content_type: "tutorial" };
const TEXT_INPUT = {
  input_mode: "text" as const,
  content_text: "Three gym mistakes every beginner makes in their first month",
  content_type: "video" as const,
  mode: "score" as const,
};
const FOLD_SLOTS = selectPersonaSlots("vlog", "comedy");
const FOLD_SEGMENTS = [
  { idx: 0, t_start: 0, t_end: 3, is_hook_zone: true, visual_event: "a", audio_event: "" },
  { idx: 1, t_start: 3, t_end: 8, is_hook_zone: false, visual_event: "b", audio_event: "" },
];
const ONE_PLAY = [{ seed: 7, temperature: 0 }];
const APOLLO_HEAD = "# Apollo Knowledge Core";

/** Where each guarded prompt names TikTok as the place the video is watched: the one phrase an Instagram run swaps. */
const TIKTOK_PHRASE: Record<string, string> = {
  "omni-unified-system": "You are an expert TikTok content analyst",
  "omni-unified-user": "Analyze this TikTok video and return",
  "split-video-system": "You are an expert TikTok content analyst",
  "split-video-user": "Watch this TikTok video and return",
  "split-audio-system": "You are an expert TikTok content analyst",
  "split-audio-user": "Listen to this TikTok audio track",
  "split-coherence-system": "You are an expert TikTok content analyst",
  "apollo-system": "for one TikTok video (JSON below)",
  "fold-system": "You are simulating TEN TikTok viewers",
  "text-analysis-system": "You are a TikTok content analyst.",
  "text-analysis-user": "Analyze this TikTok content:",
};

/** The Instagram phrase for each guarded prompt: "Instagram Reels" for the feed, "Instagram Reel" for one video. */
const INSTAGRAM_PHRASE: Record<string, string> = {
  "omni-unified-system": "You are an expert Instagram Reels content analyst",
  "omni-unified-user": "Analyze this Instagram Reel and return",
  "split-video-system": "You are an expert Instagram Reels content analyst",
  "split-video-user": "Watch this Instagram Reel and return",
  "split-audio-system": "You are an expert Instagram Reels content analyst",
  "split-audio-user": "Listen to this Instagram Reel audio track",
  "split-coherence-system": "You are an expert Instagram Reels content analyst",
  "apollo-system": "for one Instagram Reel (JSON below)",
  "fold-system": "You are simulating TEN Instagram Reels viewers",
  "text-analysis-system": "You are an Instagram Reels content analyst.",
  "text-analysis-user": "Analyze this Instagram Reels content:",
};

// ── reading what was sent ─────────────────────────────────────────────────────────────────────
type Part = { type: string; text?: string };
type Sent = { model?: string; messages: Array<{ role: string; content: string | Part[] }> };

const sent = (): Sent[] => mockCreate.mock.calls.map((call) => call[0] as Sent);
const textOf = (content: string | Part[] | undefined): string =>
  typeof content === "string"
    ? content
    : (content ?? []).filter((p) => p.type === "text").map((p) => p.text ?? "").join("");
const systemOf = (s: Sent): string => textOf(s.messages.find((m) => m.role === "system")?.content);
const userOf = (s: Sent): string => textOf(s.messages.find((m) => m.role === "user")?.content);
const watchesVideo = (s: Sent): boolean => {
  const user = s.messages.find((m) => m.role === "user")?.content;
  return Array.isArray(user) && user.some((p) => p.type === "video_url");
};

const isUnifiedOmni = (s: Sent) => watchesVideo(s) && userOf(s).startsWith("Analyze this ");
const isVideoLeg = (s: Sent) => userOf(s).startsWith("Watch this ");
const isAudioLeg = (s: Sent) => userOf(s).startsWith("Listen to this ");
const isTextAnalysis = (s: Sent) => systemOf(s).includes(" content analyst. Analyze the provided content");
const isCoherence = (s: Sent) => userOf(s).startsWith("WHAT THE WATCHER SAW:");
const isApollo = (s: Sent) => systemOf(s).startsWith(APOLLO_HEAD);
const isFold = (s: Sent) => systemOf(s).startsWith("You are simulating TEN ");

function firstCall(match: (s: Sent) => boolean, what: string): Sent {
  const hit = sent().find(match);
  if (!hit) throw new Error(`no DashScope call for ${what}`);
  return hit;
}

/**
 * Good answers for the split's two legs (the same reads as `qwen/split/__tests__/merge.test.ts`),
 * built through the leg schemas so the split cannot reject them. Speech, an arc and a mix that sums
 * to 1, so the audio leg shows no drift and is not re-asked.
 */
const VIDEO_LEG_ANSWER = JSON.stringify(
  VideoLegZodSchema.parse({
    content_type: "talking_head",
    niche_primary_slug: "comedy",
    niche_micro_slug: "skit",
    hook_visual_impact: 7,
    visual_stop_power: 8,
    text_overlay_score: 6,
    cognitive_load: 3,
    watermark_detected: { tiktok: true },
    video_signals: { visual_production_quality: 7, pacing_score: 8, transition_quality: 6 },
    visual_cta: { cta_present: false, strength: null, type: null, rationale: "no visible CTA" },
    hook_on_screen_text: "WAIT FOR IT",
    segments: [
      { t_start: 0, t_end: 3, visual_event: "close-up, subject turns to camera", on_screen_text: "WAIT FOR IT" },
      { t_start: 3, t_end: 8, visual_event: "cut to wide shot of the kitchen", scene_boundary_reason: "hard cut" },
      { t_start: 8, t_end: 12, visual_event: "product held up to lens" },
    ],
  }),
);
const AUDIO_LEG_ANSWER = JSON.stringify(
  AudioLegZodSchema.parse({
    audio_hook_quality: 7,
    first_words_speech_score: 8,
    audio_signals: {
      voice_clarity_0_10: 8,
      audio_hook_first_2s_0_10: 7,
      silence_ratio: 0.1,
      voiceover_ratio: 0.7,
      music_ratio: 0.2,
      audio_description: "clear male voiceover over light background music",
    },
    audio_perceptual_score: 74,
    hook_spoken_words: "My best friend is Emily Rose Johnson",
    emotion_arc: [
      { timestamp_ms: 0, intensity_0_1: 0.3, label: "low" },
      { timestamp_ms: 5000, intensity_0_1: 0.8, label: "high" },
      { timestamp_ms: 10000, intensity_0_1: 0.5, label: "mid" },
    ],
    spoken_cta: { cta_present: false, strength: null, type: null, rationale: "no spoken ask" },
    audio_events: [
      { t_start: 0, t_end: 4, audio_event: "speech, upbeat", spoken_text: "My best friend is Emily Rose Johnson" },
      { t_start: 4, t_end: 9, audio_event: "speech continues over music", spoken_text: "What's his last name?" },
      { t_start: 9, t_end: 12, audio_event: "music only", spoken_text: null },
    ],
  }),
);

/**
 * Every model call gets an answer its caller rejects, except: the split's legs get good answers (so
 * its coherence call is made and read as sent), and Apollo's call is aborted (no 1 s + 3 s retry wait).
 */
function answerEverything(): void {
  resetCircuitBreaker();
  mockCreate.mockReset();
  mockCreate.mockImplementation(async (params: Sent) => {
    if (systemOf(params).startsWith(APOLLO_HEAD)) {
      const aborted = new Error("aborted by the prompt guard");
      aborted.name = "AbortError";
      throw aborted;
    }
    const content = isVideoLeg(params) ? VIDEO_LEG_ANSWER : isAudioLeg(params) ? AUDIO_LEG_ANSWER : "{}";
    return { choices: [{ message: { content } }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
  });
}

const fixture = (name: string): string => readFileSync(join(FIXTURES, `${name}.txt`), "utf8");

/** The TikTok text holds `from` once, and `actual` is that text with only `from` swapped for `to`. */
export function expectOnlySwap(actual: string, name: string, from: string, to: string): void {
  const tiktok = fixture(name);
  expect(tiktok.split(from), `${name} holds "${from}" once`).toHaveLength(2);
  expect(actual, name).toBe(tiktok.replace(from, to));
}

/** Every guarded prompt of a TikTok run, called with NO platform (what every caller did before the change). */
async function renderTikTokPrompts(): Promise<Record<string, string>> {
  answerEverything();
  await analyzeVideoWithOmni(VIDEO_URL, { ...HINTS });
  await runModalitySplit(VIDEO_URL, { ...HINTS });
  await runPredictionPipeline({ ...TEXT_INPUT });
  await runFold(FOLD_SLOTS, FOLD_SEGMENTS as never, "hook", [], null, undefined, undefined, ONE_PLAY).catch(() => undefined);

  const unified = firstCall(isUnifiedOmni, "the unified omni read");
  const videoLeg = firstCall(isVideoLeg, "the split's video leg");
  const audioLeg = firstCall(isAudioLeg, "the split's audio leg");
  const textAnalysis = firstCall(isTextAnalysis, "the text analysis");
  return {
    "omni-unified-system": systemOf(unified),
    "omni-unified-user": userOf(unified),
    "split-video-system": systemOf(videoLeg),
    "split-video-user": userOf(videoLeg),
    "split-audio-system": systemOf(audioLeg),
    "split-audio-user": userOf(audioLeg),
    "split-coherence-system": systemOf(firstCall(isCoherence, "the split's coherence call")),
    "apollo-system": systemOf(firstCall(isApollo, "Apollo")),
    "fold-system": systemOf(firstCall(isFold, "the fold")),
    "text-analysis-system": systemOf(textAnalysis),
    "text-analysis-user": userOf(textAnalysis),
  };
}

describe("TikTok prompts are byte-identical to the text captured before the Instagram change", () => {
  it("every guarded prompt, as sent, equals its fixture", async () => {
    const rendered = await renderTikTokPrompts();
    expect(Object.keys(rendered).sort()).toEqual(Object.keys(TIKTOK_PHRASE).sort());
    if (CAPTURE) {
      mkdirSync(FIXTURES, { recursive: true });
      for (const [name, text] of Object.entries(rendered)) writeFileSync(join(FIXTURES, `${name}.txt`), text, "utf8");
      return;
    }
    for (const [name, text] of Object.entries(rendered)) expect(text, name).toBe(fixture(name));
  }, 30_000);

  it.each(Object.entries(TIKTOK_PHRASE))("%s names TikTok once, at the phrase an Instagram run swaps", (name, phrase) => {
    if (CAPTURE) return;
    expect(fixture(name).split(phrase)).toHaveLength(2);
  });
});

/** The split's three prompts, as sent: its two legs and its coherence call (read off the call, so a
 *  run that forgets to hand the platform to coherence fails). */
function sentSplitPrompts(): Record<string, string> {
  const videoLeg = firstCall(isVideoLeg, "the split's video leg");
  const audioLeg = firstCall(isAudioLeg, "the split's audio leg");
  return {
    "split-video-system": systemOf(videoLeg),
    "split-video-user": userOf(videoLeg),
    "split-audio-system": systemOf(audioLeg),
    "split-audio-user": userOf(audioLeg),
    "split-coherence-system": systemOf(firstCall(isCoherence, "the split's coherence call")),
  };
}

/** The perception prompts (omni's unified read and the split's three) of a run on `platform`, as sent. */
async function renderPerception(platform: VideoPlatform): Promise<Record<string, string>> {
  answerEverything();
  await analyzeVideoWithOmni(VIDEO_URL, { ...HINTS, platform });
  await runModalitySplit(VIDEO_URL, { ...HINTS, platform });
  const unified = firstCall(isUnifiedOmni, "the unified omni read");
  return {
    "omni-unified-system": systemOf(unified),
    "omni-unified-user": userOf(unified),
    ...sentSplitPrompts(),
  };
}

describe("perception prompts name the run's platform", () => {
  it("platform 'tiktok' sends exactly the TikTok fixtures", async () => {
    for (const [name, text] of Object.entries(await renderPerception("tiktok"))) expect(text, name).toBe(fixture(name));
  });

  it("platform 'instagram' swaps the platform phrase and nothing else", async () => {
    for (const [name, text] of Object.entries(await renderPerception("instagram"))) {
      expectOnlySwap(text, name, TIKTOK_PHRASE[name]!, INSTAGRAM_PHRASE[name]!);
    }
  });

  // The split is on by default, so a video read reaches the split THROUGH analyzeVideoWithOmni. The
  // flag is read at module load: re-import omni with it on.
  it("an Instagram read through the split (the default path) hands the platform to every split call", async () => {
    vi.stubEnv("ENGINE_AUDIO_SPLIT", "true");
    vi.resetModules();
    try {
      const { analyzeVideoWithOmni: readWithSplit } = await import("@/lib/engine/qwen/omni-analysis");
      answerEverything();
      await readWithSplit(VIDEO_URL, { ...HINTS, platform: "instagram" });
      for (const [name, text] of Object.entries(sentSplitPrompts())) {
        expectOnlySwap(text, name, TIKTOK_PHRASE[name]!, INSTAGRAM_PHRASE[name]!);
      }
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});

/** The reasoning prompts (Apollo, the fold, the text analysis) of a run on `platform`, as sent. */
async function renderReasoning(platform: VideoPlatform): Promise<Record<string, string>> {
  answerEverything();
  await reasonWithDeepSeek({
    input: { ...TEXT_INPUT } as AnalysisInput,
    gemini_analysis: makeGeminiAnalysis(),
    rule_result: makeRuleScoreResult(),
    trend_enrichment: makeTrendEnrichment(),
    platform,
  });
  await runFold(FOLD_SLOTS, FOLD_SEGMENTS as never, "hook", [], null, undefined, undefined, ONE_PLAY, platform).catch(() => undefined);
  const [system, user] = textAnalysisMessages(TEXT_INPUT.content_text, platform);
  return {
    "apollo-system": systemOf(firstCall(isApollo, "Apollo")),
    "fold-system": systemOf(firstCall(isFold, "the fold")),
    "text-analysis-system": system.content,
    "text-analysis-user": user.content,
  };
}

describe("reasoning prompts name the run's platform", () => {
  it("platform 'tiktok' sends exactly the TikTok fixtures, and so does no platform", async () => {
    for (const [name, text] of Object.entries(await renderReasoning("tiktok"))) expect(text, name).toBe(fixture(name));
    expect(apolloSystemPrompt()).toBe(fixture("apollo-system"));
    expect(foldSystemPrompt()).toBe(fixture("fold-system"));
    const [system, user] = textAnalysisMessages(TEXT_INPUT.content_text);
    expect(system.content).toBe(fixture("text-analysis-system"));
    expect(user.content).toBe(fixture("text-analysis-user"));
  });

  it("platform 'instagram' swaps the platform phrase and nothing else", async () => {
    for (const [name, text] of Object.entries(await renderReasoning("instagram"))) {
      expectOnlySwap(text, name, TIKTOK_PHRASE[name]!, INSTAGRAM_PHRASE[name]!);
    }
  });
});

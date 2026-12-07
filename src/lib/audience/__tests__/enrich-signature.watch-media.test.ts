/** @vitest-environment node */

/**
 * The watch must never hand the Apify token to the model provider.
 *
 * The bundle mp4 is a PRIVATE Apify key-value record. The old path made it fetchable by appending
 * `?token=<APIFY_TOKEN>` and passing that URL to the model as `video_url` — a full-access token
 * sent to a third party on every calibration (3–5 times, once per watched post). The video
 * pipeline documents exactly this as unacceptable (engine/pipeline.ts, "tiktok_url Omni branch")
 * and avoids it by downloading server-side, re-hosting to the private `videos` bucket, signing a
 * short-lived URL and deleting the copy afterwards. These tests pin the same arrangement here.
 *
 * Real code under test: `enrichSignature` with its DEFAULT watch. Only the three I/O boundaries are
 * faked — `fetch` (the download), Supabase storage, and the model client.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "apify_api_SECRET_do_not_leak";

// ─── Boundary: Supabase storage ──────────────────────────────────────────────────
const storage = vi.hoisted(() => ({
  uploads: [] as Array<{ bucket: string; path: string; bytes: number }>,
  signed: [] as Array<{ path: string; ttl: number }>,
  removed: [] as string[],
  uploadError: null as null | { message: string },
  signError: null as null | { message: string },
}));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: ArrayBuffer) => {
          if (storage.uploadError) return { data: null, error: storage.uploadError };
          storage.uploads.push({ bucket, path, bytes: body.byteLength });
          return { data: { path }, error: null };
        },
        createSignedUrl: async (path: string, ttl: number) => {
          storage.signed.push({ path, ttl });
          if (storage.signError) return { data: null, error: storage.signError };
          return {
            data: { signedUrl: `https://project.supabase.co/storage/v1/object/sign/${bucket}/${path}?token=signed-jwt` },
            error: null,
          };
        },
        remove: async (paths: string[]) => {
          storage.removed.push(...paths);
          return { data: [], error: null };
        },
      }),
    },
  }),
}));

// ─── Boundary: the model client ──────────────────────────────────────────────────
const model = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("@/lib/engine/qwen/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
  getQwenClient: () => ({ chat: { completions: { create: model.create } } }),
}));

import { enrichSignature, watchPrompt, type EnrichInput } from "../enrich-signature";
import { ARCHETYPES } from "@/lib/engine/wave3/persona-registry";
import type { VideoData } from "@/lib/scraping/types";

// ─── Fixtures ────────────────────────────────────────────────────────────────────

const WATCH_NOTE = {
  content: "productivity tip",
  format: "talking head",
  visual_style: "fast cuts",
  audio: "unknown",
  hook_type: "promise",
  why_it_works: "clear utility",
  creator_voice_1liner: "blunt founder",
};

/** What Apify hands back today: the record URL already carries its own `?signature=`. */
const recordUrl = (i: number) =>
  `https://api.apify.com/v2/key-value-stores/kv1/records/video-${i}.mp4?signature=sig${i}`;

function makeVideo(i: number, mediaUrl: string | undefined = recordUrl(i)): VideoData {
  return {
    platformVideoId: `vid_${i}`,
    videoUrl: `https://www.tiktok.com/@testcreator/video/${i}`,
    caption: `Caption ${i}`,
    views: 10_000,
    likes: 500,
    comments: 100,
    shares: 10 * (i + 1),
    saves: 80 * (i + 1),
    hashtags: ["adhd"],
    durationSeconds: 30,
    postedAt: new Date("2026-06-01"),
    ...(mediaUrl ? { mediaUrl } : {}),
  };
}

function makeInput(videos: VideoData[]): EnrichInput {
  return {
    handle: "testcreator",
    profile: {
      handle: "testcreator",
      displayName: "Test Creator",
      bio: "bio",
      avatarUrl: "https://example.com/a.jpg",
      verified: false,
      followerCount: 142_000,
      followingCount: 300,
      heartCount: 3_200_000,
      videoCount: 87,
    },
    videos,
    subCoverage: "0/0",
    goalIntent: "grow",
  };
}

function makeSynth() {
  return {
    creator_persona: {
      content_description: "d",
      context: "c",
      writing_style_sample: "w",
      format_signature: "f",
    },
    audience: {
      follower_tier: "mid",
      maturity: "established" as const,
      temperature_mix: { cold: 0.2, warm: 0.5, hot: 0.3 },
      interest_tags: ["adhd"],
      topic_vocab: ["adhd_hacks"],
      what_resonates: "r",
      what_falls_flat: "f",
      persona_weights: { fyp: 0.55, niche: 0.3, loyalist: 0.1, cross_niche: 0.05 },
      personas: ARCHETYPES.map((archetype, idx) => ({
        archetype,
        share: 0.1,
        reaction_frame: `frame for ${archetype}`,
        evidence: `evidence ${idx}`,
      })),
    },
    summary: "s",
  };
}

/** The synthesis and the subtitle fetch are not what is under test; the WATCH runs for real. */
const otherStages = { fetchSubtitle: async () => null, synthesize: async () => makeSynth() };

const modelAnswer = () => ({
  choices: [{ message: { content: JSON.stringify(WATCH_NOTE) } }],
  usage: { prompt_tokens: 10, completion_tokens: 10 },
});

/** The `video_url` each model call was handed. */
function watchedUrls(): string[] {
  return model.create.mock.calls.map((call) => {
    const request = call[0] as { messages: Array<{ content: unknown }> };
    const parts = request.messages[1]!.content as Array<{ type: string; video_url?: { url: string } }>;
    return parts.find((p) => p.type === "video_url")!.video_url!.url;
  });
}

// ─── Boundary: fetch (the server-side download) ──────────────────────────────────
const downloads: Array<{ url: string; authorization: string | null }> = [];
let downloadResponse: () => Response;

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", TOKEN);
  storage.uploads.length = 0;
  storage.signed.length = 0;
  storage.removed.length = 0;
  storage.uploadError = null;
  storage.signError = null;
  downloads.length = 0;
  downloadResponse = () => new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 });
  model.create.mockReset();
  model.create.mockImplementation(async () => modelAnswer());
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      downloads.push({
        url: String(input),
        authorization: new Headers(init?.headers).get("authorization"),
      });
      return downloadResponse();
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// ─── Tests ───────────────────────────────────────────────────────────────────────

describe("the watch never sends the Apify token to the model provider", () => {
  it("hands the model a signed storage URL: no token value, no apify.com host", async () => {
    const videos = [makeVideo(0), makeVideo(1), makeVideo(2)];
    const sig = await enrichSignature(makeInput(videos), otherStages);

    expect(model.create).toHaveBeenCalledTimes(3);
    for (const url of watchedUrls()) {
      expect(url).not.toContain(TOKEN);
      expect(new URL(url).hostname).not.toMatch(/(^|\.)apify\.com$/);
      expect(url).toMatch(/^https:\/\/project\.supabase\.co\/storage\/v1\/object\/sign\/videos\//);
    }
    // Nowhere in anything sent to the model, not only in the video part.
    expect(JSON.stringify(model.create.mock.calls)).not.toContain(TOKEN);
    expect(sig.provenance.videos_watched).toBe(3);
  });

  it("downloads server-side with the token in a header, never in the URL", async () => {
    await enrichSignature(makeInput([makeVideo(0), makeVideo(1), makeVideo(2)]), otherStages);

    expect(downloads.map((d) => d.url).sort()).toEqual([recordUrl(0), recordUrl(1), recordUrl(2)]);
    for (const d of downloads) {
      expect(d.authorization).toBe(`Bearer ${TOKEN}`);
      expect(d.url).not.toContain(TOKEN);
    }
  });

  it("deletes every temp copy once the watch has succeeded", async () => {
    await enrichSignature(makeInput([makeVideo(0), makeVideo(1), makeVideo(2)]), otherStages);

    expect(storage.uploads).toHaveLength(3);
    expect(storage.uploads.every((u) => u.bucket === "videos" && u.bytes === 4)).toBe(true);
    expect(new Set(storage.uploads.map((u) => u.path)).size).toBe(3); // one object per post
    expect([...storage.removed].sort()).toEqual(storage.uploads.map((u) => u.path).sort());
  });

  it("deletes the temp copy when the model call fails", async () => {
    model.create.mockRejectedValue(new Error("Failed to download multimodal content"));
    const sig = await enrichSignature(makeInput([makeVideo(0), makeVideo(1), makeVideo(2)]), otherStages);

    expect(storage.uploads).toHaveLength(3);
    expect([...storage.removed].sort()).toEqual(storage.uploads.map((u) => u.path).sort());
    expect(sig.provenance.videos_watched).toBe(0); // degraded, not thrown
  });

  it("deletes the temp copy when signing fails, and never calls the model", async () => {
    storage.signError = { message: "sign refused" };
    const sig = await enrichSignature(makeInput([makeVideo(0)]), otherStages);

    expect(storage.uploads).toHaveLength(1);
    expect(storage.removed).toEqual([storage.uploads[0]!.path]);
    expect(model.create).not.toHaveBeenCalled();
    expect(sig.provenance.videos_watched).toBe(0);
  });

  it("signs a short-lived URL (minutes, not the hour an owned upload gets)", async () => {
    await enrichSignature(makeInput([makeVideo(0)]), otherStages);
    expect(storage.signed).toHaveLength(1);
    expect(storage.signed[0]!.ttl).toBeGreaterThan(60); // outlives the 60s watch
    expect(storage.signed[0]!.ttl).toBeLessThanOrEqual(600);
  });

  it("a failed download is watched by nothing and stores nothing", async () => {
    downloadResponse = () => new Response("forbidden", { status: 403 });
    const sig = await enrichSignature(makeInput([makeVideo(0)]), otherStages);

    expect(storage.uploads).toHaveLength(0);
    expect(model.create).not.toHaveBeenCalled();
    expect(sig.provenance.videos_watched).toBe(0);
  });

  it("refuses a file over the size cap before storing it", async () => {
    downloadResponse = () =>
      new Response(new Uint8Array([1]), {
        status: 200,
        headers: { "content-length": String(201 * 1024 * 1024) },
      });
    await enrichSignature(makeInput([makeVideo(0)]), otherStages);

    expect(storage.uploads).toHaveLength(0);
    expect(model.create).not.toHaveBeenCalled();
  });

  it("keeps the watches parallel: every post is in flight before any one finishes", async () => {
    const release: Array<() => void> = [];
    model.create.mockImplementation(
      () => new Promise((resolve) => release.push(() => resolve(modelAnswer()))),
    );

    const run = enrichSignature(makeInput([makeVideo(0), makeVideo(1), makeVideo(2)]), otherStages);
    // Sequential code would park on the first unanswered call and never issue the other two.
    await vi.waitFor(() => expect(model.create).toHaveBeenCalledTimes(3));
    release.forEach((r) => r());

    expect((await run).provenance.videos_watched).toBe(3);
  });
});

describe("the SSRF allow-list still decides what is fetched", () => {
  it("never downloads or watches a host off the list", async () => {
    await enrichSignature(
      makeInput([makeVideo(0, "https://evil.example.com/video.mp4"), makeVideo(1, "http://api.apify.com/v.mp4")]),
      otherStages,
    );
    expect(downloads).toHaveLength(0);
    expect(model.create).not.toHaveBeenCalled();
  });

  it("sends the token only to Apify: a public CDN file goes to the model as it is, with no download", async () => {
    const cdn = "https://v16.tiktokcdn.com/abc.mp4";
    await enrichSignature(makeInput([makeVideo(0, cdn)]), otherStages);

    expect(downloads).toHaveLength(0); // so no Authorization header ever reaches a non-Apify host
    expect(storage.uploads).toHaveLength(0);
    expect(watchedUrls()).toEqual([cdn]);
  });
});

// Owner ruling 2026-12-06: three models only, omni for anything that should hear. The watch is the one
// call of the audience build that moved to omni, and the one that sent no thinking switch: the 3.8
// models think when the field is missing (a 600-token JSON call would spend its budget reasoning).
// The prompt follows the model, so the env rollback (QWEN_WATCH_MODEL=qwen3.7-flash) never tells a deaf
// model to listen.
type WatchRequest = {
  model: string;
  enable_thinking?: boolean;
  max_tokens: number;
  messages: Array<{ role: string; content: unknown }>;
};
const firstRequest = () => model.create.mock.calls[0]![0] as WatchRequest;
const systemOf = (request: WatchRequest) => request.messages[0]!.content as string;
const userTextOf = (request: WatchRequest) =>
  (request.messages[1]!.content as Array<{ type: string; text?: string }>).find((p) => p.type === "text")!.text!;

describe("the watch request", () => {
  it("goes to qwen3.8-omni-flash with thinking off, and asks it to listen", async () => {
    await enrichSignature(makeInput([makeVideo(0)]), otherStages);

    const request = firstRequest();
    expect(request.model).toBe("qwen3.8-omni-flash");
    expect(request.enable_thinking).toBe(false);
    expect(request.max_tokens).toBe(600);
    expect(systemOf(request)).toContain("LISTEN to the audio");
    expect(systemOf(request)).not.toContain("CANNOT hear");
    // No subtitles for this post (`otherStages`): a listener judges the speech by ear.
    expect(userTextOf(request)).toContain("judge the speech by ear");
  });

  it("rolled back to a deaf model, it sends the deaf prompt and reads a missing transcript as unknown", async () => {
    // A fresh load of the real client.ts reads the env; only the provider client is replaced, as above.
    vi.stubEnv("QWEN_WATCH_MODEL", "qwen3.7-flash");
    vi.resetModules();
    vi.doMock("@/lib/engine/qwen/client", async (importOriginal) => ({
      ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
      getQwenClient: () => ({ chat: { completions: { create: model.create } } }),
    }));
    const deaf = await import("../enrich-signature");

    await deaf.enrichSignature(makeInput([makeVideo(0)]), otherStages);

    const request = firstRequest();
    expect(request.model).toBe("qwen3.7-flash");
    expect(request.enable_thinking).toBe(false);
    expect(systemOf(request)).toContain("You CANNOT hear this video");
    expect(systemOf(request)).not.toContain("LISTEN");
    expect(userTextOf(request)).toContain('judge "audio" as unknown, not as silence');
    expect(userTextOf(request)).not.toContain("by ear");
  });
});

describe("watchPrompt", () => {
  it("asks an omni model to listen, and to judge a post without subtitles by ear", () => {
    for (const omni of ["qwen3.8-omni-flash", "qwen3.5-omni-flash"]) {
      const prompt = watchPrompt(omni);
      expect(prompt.system).toContain("LISTEN to the audio");
      expect(prompt.system).not.toContain("CANNOT hear");
      expect(prompt.noSubtitles).toContain("judge the speech by ear");
    }
  });

  it("tells any other model it cannot hear, and to read a post without subtitles as unknown", () => {
    for (const deaf of ["qwen3.7-flash", "qwen3.8-flash"]) {
      const prompt = watchPrompt(deaf);
      expect(prompt.system).toContain("You CANNOT hear this video");
      expect(prompt.system).not.toContain("LISTEN");
      expect(prompt.noSubtitles).toContain('judge "audio" as unknown');
    }
  });
});

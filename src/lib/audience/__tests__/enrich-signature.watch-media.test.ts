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
  uploadError: null as null | { message: string; status?: number },
  /** Upload calls, failed ones included. */
  attempts: 0,
  /** How many of the next upload calls lose their connection (storage-js's shape for a request with no answer). */
  dropNext: 0,
  signError: null as null | { message: string },
}));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: ArrayBuffer) => {
          storage.attempts++;
          if (storage.dropNext > 0) {
            storage.dropNext--;
            // supabase-js storage: no HTTP answer → StorageUnknownError, undici's error kept as `originalError`.
            const fetchFailed = new TypeError("fetch failed", {
              cause: Object.assign(new Error("write EPIPE"), { code: "EPIPE" }),
            });
            return {
              data: null,
              error: Object.assign(new Error("fetch failed"), { name: "StorageUnknownError", originalError: fetchFailed }),
            };
          }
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

import {
  enrichSignature,
  synthSystemFor,
  watchSystemFor,
  type EnrichInput,
  type SynthPayload,
} from "../enrich-signature";
import type { VideoPlatform } from "@/lib/platform/video-link";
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

function makeInput(videos: VideoData[], platform?: VideoPlatform): EnrichInput {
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
    ...(platform ? { platform } : {}),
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
  storage.attempts = 0;
  storage.dropNext = 0;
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

describe("an Instagram reel is watched from our own signed copy (spec 2026-12-07 §1.4)", () => {
  const IG_A = "https://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4?oe=6B18B1F4";
  const IG_B = "https://instagram.fflr2-1.fna.fbcdn.net/o1/v/t16/f2/m86/Dgcxpt0BzzT.mp4?oe=6B18B1F4";

  it("downloads it server-side with NO token, re-hosts it, hands the model the signed copy, deletes the copy", async () => {
    const sig = await enrichSignature(makeInput([makeVideo(0, IG_A), makeVideo(1, IG_B)], "instagram"), otherStages);

    expect(downloads.map((d) => d.url).sort()).toEqual([IG_A, IG_B].sort());
    expect(downloads.every((d) => d.authorization === null)).toBe(true); // the Apify token never reaches Meta
    expect(storage.uploads).toHaveLength(2);
    expect(storage.uploads.every((u) => u.bucket === "videos" && u.path.startsWith("calibrate-temp/"))).toBe(true);
    for (const url of watchedUrls()) {
      expect(url).toMatch(/^https:\/\/project\.supabase\.co\/storage\/v1\/object\/sign\/videos\/calibrate-temp\//);
    }
    expect([...storage.removed].sort()).toEqual(storage.uploads.map((u) => u.path).sort());
    expect(JSON.stringify(model.create.mock.calls)).not.toContain(TOKEN);
    expect(sig.provenance.videos_watched).toBe(2);
  });

  it("an upload whose connection drops is retried once, and the reel is still watched (2026-12-07: 2 of 5 lost here)", async () => {
    storage.dropNext = 1;
    const sig = await enrichSignature(makeInput([makeVideo(0, IG_A), makeVideo(1, IG_B)], "instagram"), otherStages);

    expect(storage.attempts).toBe(3);
    expect(storage.uploads).toHaveLength(2);
    expect([...storage.removed].sort()).toEqual(storage.uploads.map((u) => u.path).sort());
    expect(sig.provenance.videos_watched).toBe(2);
  });

  it("a second drop costs that reel only, and the log names undici's cause, not just 'fetch failed'", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    storage.dropNext = 2;
    const sig = await enrichSignature(makeInput([makeVideo(0, IG_A)], "instagram"), otherStages);

    expect(storage.attempts).toBe(2);
    expect(model.create).not.toHaveBeenCalled();
    expect(sig.provenance.videos_watched).toBe(0);
    const line = warn.mock.calls.map((c) => String(c[0])).find((l) => l.includes("bake watch not run"));
    expect(line).toContain("write EPIPE [EPIPE]");
    expect(line).toContain('"host":"scontent-fco2-1.cdninstagram.com"');
    expect(line).not.toContain("oe=6B18B1F4");
    warn.mockRestore();
  });

  it("an answer from storage (the 50 MiB cap) is not retried", async () => {
    storage.uploadError = { message: "The object exceeded the maximum allowed size", status: 400 };
    const sig = await enrichSignature(makeInput([makeVideo(0, IG_A)], "instagram"), otherStages);

    expect(storage.attempts).toBe(1);
    expect(sig.provenance.videos_watched).toBe(0);
  });

  it("a CDN refusal watches nothing and stores nothing", async () => {
    downloadResponse = () => new Response("", { status: 403 });
    const sig = await enrichSignature(makeInput([makeVideo(0, IG_A)], "instagram"), otherStages);

    expect(storage.uploads).toHaveLength(0);
    expect(model.create).not.toHaveBeenCalled();
    expect(sig.provenance.videos_watched).toBe(0);
  });

  it("names the platform to the watcher: an Instagram Reel; TikTok's prompt untouched", async () => {
    await enrichSignature(makeInput([makeVideo(0, IG_A)], "instagram"), otherStages);
    await enrichSignature(makeInput([makeVideo(1)]), otherStages);

    const systems = model.create.mock.calls.map(
      (call) => (call[0] as { messages: Array<{ content: unknown }> }).messages[0]!.content,
    );
    expect(systems).toEqual([watchSystemFor("instagram"), watchSystemFor("tiktok")]);
  });
});

describe("Instagram's CDN is on the list as a labelled subdomain only", () => {
  it("the bare domain, look-alikes and plain http are never fetched or watched", async () => {
    await enrichSignature(
      makeInput(
        [
          makeVideo(0, "https://cdninstagram.com/v.mp4"),
          makeVideo(1, "https://fbcdn.net/v.mp4"),
          makeVideo(2, "https://evilcdninstagram.com/v.mp4"),
          makeVideo(3, "https://scontent.cdninstagram.com.evil.io/v.mp4"),
          makeVideo(4, "http://scontent-fco2-1.cdninstagram.com/v.mp4"),
        ],
        "instagram",
      ),
      otherStages,
    );
    expect(downloads).toHaveLength(0);
    expect(model.create).not.toHaveBeenCalled();
  });
});

describe("an Instagram reel's speech reaches the watch as a transcript (Task 31)", () => {
  const IG = "https://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4?oe=6B18B1F4";
  const AUDIO = "https://scontent-fco2-1.cdninstagram.com/o1/v/t2/Dgh9RgKBJN2.m4a?oe=6B18B1F4";

  it("transcribes an Instagram reel with no subtitles and hands the text to the watch and the synthesis", async () => {
    const transcribed: string[] = [];
    const seen: Array<string | null | undefined> = [];
    const payloads: SynthPayload[] = [];
    const video = { ...makeVideo(0, IG), audioUrl: AUDIO, durationSeconds: 19 };
    await enrichSignature(makeInput([video], "instagram"), {
      ...otherStages,
      transcribe: async (url: string) => { transcribed.push(url); return "Hey, hey, stop!"; },
      watchVideo: async (_mp4: string, _ctx: string, transcript?: string | null) => { seen.push(transcript); return null; },
      synthesize: async (payload: SynthPayload) => { payloads.push(payload); return makeSynth(); },
    });
    expect(transcribed).toEqual([AUDIO]);
    expect(seen).toEqual(["Hey, hey, stop!"]);
    expect(payloads[0]!.videos[0]!.subtitleText).toBe("Hey, hey, stop!");
  });

  it("never transcribes a TikTok video (subtitles stay the only route) nor a reel longer than three minutes", async () => {
    const transcribed: string[] = [];
    const transcribe = async (url: string) => { transcribed.push(url); return "x"; };
    const tiktok = { ...makeVideo(0, "https://api.apify.com/v2/key-value-stores/s/records/a.mp4"), audioUrl: AUDIO };
    await enrichSignature(makeInput([tiktok], "tiktok"), { ...otherStages, transcribe });
    const long = { ...makeVideo(1, IG), audioUrl: AUDIO, durationSeconds: 181 };
    await enrichSignature(makeInput([long], "instagram"), { ...otherStages, transcribe });
    expect(transcribed).toEqual([]);
  });

  it("never transcribes a reel of unknown length (0 s): the three-minute cap cannot be checked", async () => {
    const transcribed: string[] = [];
    const transcribe = async (url: string) => { transcribed.push(url); return "x"; };
    const unknown = { ...makeVideo(0, IG), audioUrl: AUDIO, durationSeconds: 0 };
    await enrichSignature(makeInput([unknown], "instagram"), { ...otherStages, transcribe });
    expect(transcribed).toEqual([]);
  });

  it.each([
    ["the bare CDN domain", "https://cdninstagram.com/o1/v/t2/a.m4a"],
    ["the bare fbcdn domain", "https://fbcdn.net/o1/v/t2/a.m4a"],
    ["http, not https", "http://scontent-fco2-1.cdninstagram.com/o1/v/t2/a.m4a"],
    ["a look-alike host", "https://scontent.cdninstagram.com.evil.io/a.m4a"],
    ["a host that only ends in the name", "https://evilcdninstagram.com/a.m4a"],
    ["another host altogether", "https://audio.example.com/a.m4a"],
    ["not a URL", "not a url"],
  ])("never sends %s to the transcriber", async (_name, audioUrl) => {
    const transcribed: string[] = [];
    const transcribe = async (url: string) => { transcribed.push(url); return "x"; };
    await enrichSignature(makeInput([{ ...makeVideo(0, IG), audioUrl, durationSeconds: 19 }], "instagram"), {
      ...otherStages,
      transcribe,
    });
    expect(transcribed).toEqual([]);
  });

  it("transcribes from a labelled fbcdn subdomain too", async () => {
    const transcribed: string[] = [];
    const audio = "https://instagram.ffco2-1.fna.fbcdn.net/o1/v/t2/a.m4a?oe=1";
    await enrichSignature(makeInput([{ ...makeVideo(0, IG), audioUrl: audio, durationSeconds: 19 }], "instagram"), {
      ...otherStages,
      transcribe: async (url: string) => { transcribed.push(url); return "x"; },
    });
    expect(transcribed).toEqual([audio]);
  });

  it("tells the watcher where the words came from: transcribed audio on Instagram, native subtitles on TikTok (unchanged)", async () => {
    await enrichSignature(makeInput([{ ...makeVideo(0, IG), audioUrl: AUDIO }], "instagram"), {
      ...otherStages,
      transcribe: async () => "Hey, hey, stop!",
    });
    await enrichSignature(makeInput([makeVideo(1, IG)], "instagram"), otherStages);
    await enrichSignature(makeInput([{ ...makeVideo(2), subtitleUrl: "https://www.tiktok.com/subs/2.vtt" }]), {
      ...otherStages,
      fetchSubtitle: async () => "native words",
    });
    await enrichSignature(makeInput([makeVideo(3)]), otherStages);

    const texts = model.create.mock.calls.map((call) => {
      const parts = (call[0] as { messages: Array<{ content: unknown }> }).messages[1]!.content as Array<{ type: string; text?: string }>;
      return parts.find((p) => p.type === "text")!.text!;
    });
    expect(texts).toHaveLength(4);
    expect(texts[0]).toContain("\nWhat is said (transcribed from the audio): Hey, hey, stop!\nAnalyze.");
    expect(texts[1]).toContain("\nNo speech could be transcribed for this reel — judge \"audio\" as unknown, not as silence.\nAnalyze.");
    expect(texts[2]).toContain("\nWhat is said (native subtitles): native words\nAnalyze.");
    expect(texts[3]).toContain("\nNo subtitles were published for this post — judge \"audio\" as unknown, not as silence.\nAnalyze.");
  });
});

describe("the synthesis is told which numbers the platform publishes (Task 31)", () => {
  it("sends synthSystemFor(platform) as the system message: Instagram's names the null rates, TikTok's is unchanged", async () => {
    model.create.mockImplementation(async () => ({
      choices: [{ message: { content: JSON.stringify(makeSynth()) } }],
      usage: { prompt_tokens: 10, completion_tokens: 10 },
    }));
    // The watch is not under test here: with it stubbed, the only model call is the real default synthesis.
    const deps = { fetchSubtitle: async () => null, watchVideo: async () => null };
    await enrichSignature(makeInput([makeVideo(0)], "instagram"), deps);
    await enrichSignature(makeInput([makeVideo(1)]), deps);

    const systems = model.create.mock.calls.map(
      (call) => (call[0] as { messages: Array<{ content: unknown }> }).messages[0]!.content,
    );
    expect(systems).toEqual([synthSystemFor("instagram"), synthSystemFor("tiktok")]);
  });
});

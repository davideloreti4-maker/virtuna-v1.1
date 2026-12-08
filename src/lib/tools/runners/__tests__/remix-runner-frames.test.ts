/** @vitest-environment node */

/**
 * "Working out why it worked" shows the source's frames while the decode works (owner 2026-12-08), from the
 * pass that cuts the sheet's frames, now started with the decode instead of after it.
 *
 * Real: the runner, `resolveAndRehost`, the Apify provider, the blueprint, the frame grid (ffmpeg-static
 * reads a clip this file makes, standing in as the re-hosted video's signed URL), the frame storage helpers
 * and the clip cut. Stood in (I/O): the Apify client, the Supabase storage client, `fetch` (the mp4
 * download), and the three model calls — Omni's read, the decode, the adapt.
 */
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

const io = vi.hoisted(() => ({ log: [] as string[], clip: "", omni: null as unknown, adapt: null as unknown, duration: 4 }));

vi.mock("apify-client", () => {
  class ApifyClient {
    actor() {
      return { start: async () => ({ id: "run-1", status: "READY" }) };
    }
    run() {
      return {
        waitForFinish: async () => ({ defaultDatasetId: "ds-1", status: "SUCCEEDED" }),
        abort: async () => ({}),
        get: async () => ({ usageTotalUsd: 0 }), // the cost read
      };
    }
    dataset() {
      return {
        listItems: async () => ({
          items: [
            {
              id: "7683192334585974047",
              webVideoUrl: "https://www.tiktok.com/@seattlehanddoc/video/7683192334585974047",
              text: "caption",
              createTime: 1_717_000_000,
              playCount: 6_200_000,
              diggCount: 1, shareCount: 1, commentCount: 1, collectCount: 1,
              hashtags: [],
              authorMeta: { name: "seattlehanddoc" },
              videoMeta: { duration: io.duration, coverUrl: "https://p16-sign.tiktokcdn-us.com/cover.jpeg" },
              mediaUrls: ["https://api.apify.com/v2/key-value-stores/kv1/records/video-1.mp4?signature=abc"],
            },
          ],
        }),
      };
    }
  }
  return { ApifyClient };
});

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string) => {
          io.log.push(`upload:${bucket}:${path}`);
          return { error: null };
        },
        // The re-hosted video's signed URL is the local clip, so ffmpeg really reads it.
        createSignedUrl: async (path: string) => ({
          data: { signedUrl: bucket === "videos" ? io.clip : `https://proj.supabase.co/sign/${bucket}/${path}?token=t` },
          error: null,
        }),
        remove: async (paths: string[]) => {
          for (const p of paths) io.log.push(`remove:${bucket}:${p}`);
          return { error: null };
        },
      }),
    },
  }),
}));

vi.mock("@/lib/engine/qwen/omni-analysis", () => ({
  analyzeVideoWithOmni: async () => {
    io.log.push("omni");
    // Give the frame pass time to land its first frames while "omni reads".
    await new Promise((r) => setTimeout(r, 400));
    return io.omni;
  },
}));
vi.mock("@/lib/engine/remix/decode", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/remix/decode")>()),
  runDecode: async () => ({
    beats: [
      { id: "hook_pattern", body: "A pattern interrupt", verdict: "present" },
      { id: "structure_pacing", body: "Fast setup", verdict: "present" },
      { id: "the_turn", body: "Unexpected pivot", verdict: "present" },
      { id: "emotional_beat", body: "Hope and resolve", verdict: "present" },
    ],
    repeatable: ["open-loop cold open"],
    luck: [],
  }),
}));
vi.mock("@/lib/engine/remix/adapt", () => ({ generateAdaptConcepts: async () => io.adapt }));

import { runRemixPipeline } from "../remix-runner";
import type { WaitFrames } from "@/lib/remix/source-frames";

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "remix-frames-"));
  io.clip = join(dir, "clip.mp4");
  const made = spawnSync(ffmpegPath!, ["-f", "lavfi", "-i", "testsrc=duration=4:size=180x320:rate=25", "-pix_fmt", "yuv420p", "-y", io.clip]);
  if (made.status !== 0) throw new Error("could not make the test clip");
}, 30_000);

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

const seg = (t_start: number, t_end: number) => ({
  t_start, t_end, visual_event: `visual ${t_start}`, audio_event: `audio ${t_start}`, is_hook_zone: t_start < 1, spoken_text: `words ${t_start}`, on_screen_text: null,
});
const OMNI_READ = {
  geminiResult: {
    analysis: { hook_decomposition: { visual_stop_power: 8 }, video_signals: { visual_production_quality: 7, pacing_score: 6, transition_quality: 5 } },
    cost_cents: 0.01,
  },
  wave0Result: {},
  segments: [seg(0, 1.2), seg(1.2, 2.6), seg(2.6, 4)],
};
const CONCEPTS = [1, 2, 3].map((n) => ({
  hook: `Hook number ${n} for the beginners who quit`,
  angle: "Cold open",
  who_its_for: "Beginner creators",
  format_borrowed: "open-loop cold open",
  personaStops: 8,
  stopQuote: `Stop quote ${n}`,
  script: [{ index: 0, spoken: `script ${n}`, on_screen_text: "", shot: "waist-up" }],
}));

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
  io.log.length = 0;
  io.duration = 4;
  io.omni = OMNI_READ;
  io.adapt = CONCEPTS;
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(new Uint8Array([0, 0, 0, 24]), { status: 200 }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

async function run() {
  const frames: Array<{ stage: string } & WaitFrames> = [];
  const stages: string[] = [];
  const out = await runRemixPipeline({
    url: "https://www.tiktok.com/@/video/7683192334585974047",
    platform: "tiktok",
    profileRow: null,
    requestId: "req-frames",
    onStage: (name, status) => {
      stages.push(`${name}:${status}`);
      io.log.push(`stage:${name}:${status}`);
    },
    onFrames: (stage, f) => {
      frames.push({ stage, ...f });
      io.log.push(`frames:${stage}:${f.items.length}/${f.slots}`);
    },
  });
  return { out, frames, stages };
}

const filmstrips = (verb: "upload" | "remove") => io.log.filter((l) => l.startsWith(`${verb}:filmstrips:`)).map((l) => l.slice(`${verb}:filmstrips:`.length));

describe("runRemixPipeline — the decode step's frames", () => {
  it("draws the slots as the decode starts and fills them while omni reads; the sheet keeps its frames", async () => {
    const { out, frames } = await run();
    expect(out.error).toBeUndefined();
    expect(out.blocks.length).toBeGreaterThan(0);
    const blueprintId = out.blueprint!.id;

    // The slots go out right after the decode starts, before omni answers; the six frames fill in before it does.
    const at = (entry: string) => io.log.indexOf(entry);
    expect(at("frames:Decoding:0/6")).toBe(at("stage:Decoding:active") + 1);
    expect(at("frames:Decoding:6/6")).toBeGreaterThan(at("omni"));
    expect(at("frames:Decoding:6/6")).toBeLessThan(at("stage:Decoding:done"));
    expect(frames.every((f) => f.stage === "Decoding")).toBe(true);
    expect(frames.at(-1)!.items.map((i) => i.idx)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(frames.at(-1)!.items[0]!.image).toBe(`https://proj.supabase.co/sign/filmstrips/${blueprintId}/scrub/2.jpg?token=t`);

    // The same objects the sheet has always read: 30 scrub frames + one per beat, under the run's blueprint.
    const stored = filmstrips("upload");
    expect(stored.filter((p) => p.startsWith(`${blueprintId}/scrub/`))).toHaveLength(30);
    expect(stored.filter((p) => /^[^/]+\/\d+\.jpg$/.test(p)).length).toBe(out.blueprint!.payload.beats.length);
    expect(filmstrips("remove")).toEqual([]);
    // The temp mp4 is dropped last, after the frame work.
    expect(io.log.at(-1)).toBe("remove:videos:remix-temp/req-frames.mp4");
  }, 60_000);

  it("a decode that fails removes the frames it already stored, before the temp mp4 is dropped", async () => {
    io.omni = { geminiResult: null, wave0Result: {}, segments: [] };
    const { out, frames } = await run();
    expect(out.error).toBe("decode_failed");
    expect(frames[0]).toEqual({ stage: "Decoding", items: [], slots: 6 });
    const stored = filmstrips("upload");
    expect(stored.length).toBeGreaterThan(0);
    expect([...filmstrips("remove")].sort()).toEqual([...stored].sort());
    expect(io.log.at(-1)).toBe("remove:videos:remix-temp/req-frames.mp4");
  }, 60_000);

  it("an adapt that fails after the decode stores no beat frame and removes every frame it stored", async () => {
    io.adapt = null;
    const { out } = await run();
    expect(out.error).toBe("adapt_failed");
    const stored = filmstrips("upload");
    expect(stored.length).toBeGreaterThan(0);
    expect(stored.every((p) => p.includes("/scrub/"))).toBe(true);
    expect([...filmstrips("remove")].sort()).toEqual([...stored].sort());
  }, 60_000);

  it("a source with no length from the scrape: no early frames, the sheet's frames come after the decode as before", async () => {
    io.duration = 0;
    const { out, frames } = await run();
    expect(out.error).toBeUndefined();
    expect(frames).toEqual([]);
    const at = (entry: string) => io.log.indexOf(entry);
    const firstFrame = io.log.findIndex((l) => l.startsWith("upload:filmstrips:"));
    expect(firstFrame).toBeGreaterThan(at("stage:Decoding:done"));
  }, 60_000);
});

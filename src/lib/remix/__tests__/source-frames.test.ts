/** @vitest-environment node */

/**
 * source-frames — a remix's frames from the moment its decode starts (owner 2026-12-08: "Working out why it
 * worked" shows the video's real frames, filling in, empty slots for what is coming).
 *
 * The grid pass is real (ffmpeg-static reads a clip this file makes), and so are the storage helpers; only
 * the Supabase storage client (the I/O) is stood in for, recording what was stored and removed.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import type { BlueprintBeat } from "@/lib/engine/remix/blueprint";
import type { EvidenceItem } from "@/lib/tools/evidence";

const bucket = vi.hoisted(() => ({ uploads: [] as string[], removed: [] as string[], failUploads: false }));

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    storage: {
      from: () => ({
        upload: async (path: string) => {
          if (bucket.failUploads) return { error: { message: "boom" } };
          bucket.uploads.push(path);
          return { error: null };
        },
        createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://proj.supabase.co/sign/${path}?token=t` }, error: null }),
        remove: async (paths: string[]) => {
          bucket.removed.push(...paths);
          return { error: null };
        },
      }),
    },
  }),
}));

import { startSourceFrames, waitPicks, WAIT_FRAMES } from "../source-frames";
import { SCRUB_FRAME_COUNT } from "../beat-frames";

let dir: string;
let clip: string;
const DURATION = 4;
const BP = "bp000000test";

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "source-frames-"));
  clip = join(dir, "clip.mp4");
  const made = spawnSync(ffmpegPath!, ["-f", "lavfi", "-i", `testsrc=duration=${DURATION}:size=180x320:rate=25`, "-pix_fmt", "yuv420p", "-y", clip]);
  if (made.status !== 0) throw new Error("could not make the test clip");
}, 30_000);

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

beforeEach(() => {
  bucket.uploads.length = 0;
  bucket.removed.length = 0;
  bucket.failUploads = false;
});

function beat(index: number, t_start: number, duration_s: number): BlueprintBeat {
  return { index, t_start, t_end: t_start + duration_s, duration_s, role: "hook", spoken: null, spoken_span_s: null, on_screen_text: null, visual_event: "v", audio_event: "a", cuts: 1, weakness: null };
}

const signed = (path: string) => `https://proj.supabase.co/sign/${path}?token=t`;
const scrubPath = (i: number) => `${BP}/scrub/${i}.jpg`;

describe("startSourceFrames", () => {
  it("shows six frames spread over the video", () => {
    expect(WAIT_FRAMES).toBe(6);
    expect(waitPicks()).toEqual([2, 7, 12, 17, 22, 27]);
    expect(waitPicks().every((i) => i < SCRUB_FRAME_COUNT)).toBe(true);
  });

  it("draws the slots first, fills them in order as the six are stored, then stores the rest of the scrub set", async () => {
    const told: Array<{ items: EvidenceItem[]; slots: number }> = [];
    const frames = startSourceFrames(clip, BP, DURATION, (f) => told.push(f));
    expect(told[0]).toEqual({ items: [], slots: 6 });

    const done = await frames.finish(null);
    expect(done).toEqual({ beatFrames: 0, scrubFrames: SCRUB_FRAME_COUNT });

    // The six the wait shows go first, then the other 24.
    expect(bucket.uploads.slice(0, 6)).toEqual(waitPicks().map(scrubPath));
    expect(bucket.uploads).toHaveLength(SCRUB_FRAME_COUNT);
    expect(new Set(bucket.uploads).size).toBe(SCRUB_FRAME_COUNT);

    // Each stored frame is told as it lands: 1, 2, … 6, every slot kept.
    const counts = told.map((t) => t.items.length);
    expect(counts).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(told.every((t) => t.slots === 6)).toBe(true);
    expect(told.at(-1)!.items).toEqual(waitPicks().map((i, k) => ({ kind: "frame", image: signed(scrubPath(i)), idx: k })));
  }, 30_000);

  it("finish picks the beat frames from the SAME pass: the source can be gone by then", async () => {
    const source = join(dir, "source.mp4");
    await copyFile(clip, source);
    const frames = startSourceFrames(source, BP, DURATION);
    await frames.read;
    await rm(source); // the runner's cleanup() may not drop it yet, but nothing reads it again

    const done = await frames.finish([beat(0, 0, 1.5), beat(3, 1.5, 2.5)]);
    expect(done).toEqual({ beatFrames: 2, scrubFrames: SCRUB_FRAME_COUNT });
    // Keyed on the beat's own index, on its flat path (the sheet's reader).
    expect(bucket.uploads.filter((p) => !p.includes("/scrub/"))).toEqual([`${BP}/0.jpg`, `${BP}/3.jpg`]);
    expect(bucket.removed).toEqual([]);
  }, 30_000);

  it("discard after the decode (adapt failed): removes every scrub and beat frame it stored", async () => {
    const frames = startSourceFrames(clip, BP, DURATION);
    await frames.finish([beat(0, 0, 1.5)]);
    expect(bucket.uploads).toHaveLength(SCRUB_FRAME_COUNT + 1);
    await frames.discard();
    expect([...bucket.removed].sort()).toEqual([...bucket.uploads].sort());
  }, 30_000);

  it("discard mid-way (the decode failed): stops storing, removes what landed, and nothing is stored after", async () => {
    let six: () => void = () => {};
    const shown = new Promise<void>((resolve) => (six = resolve));
    const frames = startSourceFrames(clip, BP, DURATION, (f) => {
      if (f.items.length === 6) six();
    });
    await shown;
    await frames.discard();
    expect(bucket.uploads.length).toBeGreaterThanOrEqual(6);
    expect(bucket.uploads.length).toBeLessThan(SCRUB_FRAME_COUNT);
    expect([...bucket.removed].sort()).toEqual([...bucket.uploads].sort());
    const before = bucket.uploads.length;
    expect((await frames.finish([beat(0, 0, 1)])).beatFrames).toBe(0);
    expect(bucket.uploads.length).toBe(before);
  }, 30_000);

  it("a source ffmpeg cannot read: the slots are taken back and nothing is stored", async () => {
    const told: Array<{ items: EvidenceItem[]; slots: number }> = [];
    const frames = startSourceFrames(join(dir, "missing.mp4"), BP, DURATION, (f) => told.push(f));
    expect(await frames.finish([beat(0, 0, 1)])).toEqual({ beatFrames: 0, scrubFrames: 0 });
    expect(told).toEqual([{ items: [], slots: 6 }, { items: [], slots: 0 }]);
    expect(bucket.uploads).toEqual([]);
  }, 30_000);

  it("never throws: failed uploads are skipped, and a throwing listener costs nothing", async () => {
    bucket.failUploads = true;
    const frames = startSourceFrames(clip, BP, DURATION, () => {
      throw new Error("listener broke");
    });
    expect(await frames.finish([beat(0, 0, 1)])).toEqual({ beatFrames: 0, scrubFrames: 0 });
    await frames.discard();
    expect(bucket.removed).toEqual([]);
  }, 30_000);
});

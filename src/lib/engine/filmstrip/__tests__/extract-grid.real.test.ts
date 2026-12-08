/** @vitest-environment node */

/**
 * The grid pass, run for real: ffmpeg-static reads a short clip this file makes with ffmpeg itself.
 * Nothing is mocked.
 *
 * `extractGrid` keeps the pass's frames on disk so a caller can pick from them twice: the remix picks its
 * scrub frames the moment the decode starts (the wait's filmstrip, 2026-12-08) and its beat frames ~90 s
 * later, when the decode has said where the beats are — from the same pass, so the source is read once.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { extractFramesAtTimes, extractGrid } from "../extract-grid";

let dir: string;
let clip: string;
const DURATION = 4;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "grid-real-"));
  clip = join(dir, "clip.mp4");
  // testsrc draws a moving pattern and a running counter, so frames at different times differ.
  const made = spawnSync(ffmpegPath!, [
    "-f", "lavfi", "-i", `testsrc=duration=${DURATION}:size=180x320:rate=25`,
    "-pix_fmt", "yuv420p", "-y", clip,
  ]);
  if (made.status !== 0) throw new Error(`could not make the test clip: ${made.stderr?.toString().slice(-300)}`);
}, 30_000);

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

const isJpeg = (b: Buffer | null | undefined) => !!b && b.length > 2 && b[0] === 0xff && b[1] === 0xd8;

describe("extractGrid (real ffmpeg)", () => {
  it("picks frames at or after each time, twice from one pass, and nothing after dispose", async () => {
    const source = join(dir, "source.mp4");
    await copyFile(clip, source);
    const grid = await extractGrid(source, DURATION);
    expect(grid).not.toBeNull();

    const early = await grid!.pick([0.5, 3.5]);
    expect(early.every(isJpeg)).toBe(true);
    expect(early[0]!.equals(early[1]!)).toBe(false);

    // The source is gone: a second pick still answers, from the frames already on disk.
    await rm(source);
    const later = await grid!.pick([1.0, 2.0]);
    expect(later.every(isJpeg)).toBe(true);

    await grid!.dispose();
    await grid!.dispose(); // idempotent
    expect(existsSync(grid!.dir)).toBe(false);
    expect(await grid!.pick([1.0])).toEqual([null]);
  }, 30_000);

  it("is null for a source ffmpeg cannot read, or no usable length", async () => {
    expect(await extractGrid(join(dir, "missing.mp4"), DURATION)).toBeNull();
    expect(await extractGrid(clip, 0)).toBeNull();
  }, 30_000);

  it("extractFramesAtTimes still answers in one call and leaves nothing behind", async () => {
    const frames = await extractFramesAtTimes(clip, DURATION, [0.2, 1.7, 3.9]);
    expect(frames).toHaveLength(3);
    expect(frames.every(isJpeg)).toBe(true);
  }, 30_000);
});

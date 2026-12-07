/**
 * The brain model grounded on RECORDED runs' still-watching lines (`src/lib/brain/cortex-sim.ts`):
 * what the Engagement panel's brain is driven with and its attention is read from. Nothing stands in
 * for our own code.
 */
import { describe, expect, it } from "vitest";
import { driveFor, hashSeed, predictedBold } from "@/lib/brain/cortex-sim";
import { brainTrackOf } from "../brain-track";
import { watchingAt } from "../curve";
import type { ResultRow, VideoModel } from "../types";
import { videoStateOf } from "../video-model";
import early from "./fixtures/early.json";

function modelOf(fixture: unknown): VideoModel {
  const state = videoStateOf(fixture as ResultRow);
  if (state.kind !== "result") throw new Error(`fixture is ${state.kind}, not a result`);
  return state.model;
}

describe("brainTrackOf", () => {
  it("is grounded on the still-watching line, seeded by the run", () => {
    const model = modelOf(early);
    const track = brainTrackOf(model);
    expect(track.drive.mode).toBe("grounded");
    expect(track.seed).toBe(hashSeed(model.id));
    expect(track.drive.durationS).toBe(29);
    // The drive's retention is the line itself: 100% through the opening, 46% at the end.
    expect(track.drive.retentionAt!(0)).toBeCloseTo(1, 6);
    expect(track.drive.retentionAt!(1)).toBeCloseTo(watchingAt(model.audience.points, 29) / 100, 6);
    expect(track.drive.retentionAt!(3 / 29)).toBeCloseTo(watchingAt(model.audience.points, 3) / 100, 6);
  });

  it("does not depend on the stop ratio: a grounded drive reads the line alone", () => {
    // The page's model does not carry the stored hook hold that buildBrainFrameData reads, so the
    // track takes the line's share at 0:02 instead. This holds the reason that is safe.
    const model = modelOf(early);
    const track = brainTrackOf(model);
    expect(track.drive.stopRatio).toBeGreaterThanOrEqual(0);
    expect(track.drive.stopRatio).toBeLessThanOrEqual(1);
    const other = driveFor({ seedKey: model.id, stopRatio: 0.05, durationS: model.clipS, retentionCurve: Array.from({ length: 30 }, (_, s) => watchingAt(model.audience.points, s) / 100) });
    for (const sec of [3, 9, 20, 29]) expect(predictedBold(other, sec)).toEqual(predictedBold(track.drive, sec));
  });
});

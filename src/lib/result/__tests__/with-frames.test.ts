/**
 * `withFrames` on a recorded run: stills from the creator's file fill the scenes with no stored
 * frame, never replace a stored one, and the moment carries its scene's still.
 */
import { describe, expect, it } from "vitest";
import early from "./fixtures/early.json";
import { videoStateOf } from "../video-model";
import { withFrames } from "../with-frames";
import type { ResultRow, VideoModel } from "../types";

function model(row: ResultRow): VideoModel {
  const state = videoStateOf(row);
  if (state.kind !== "result") throw new Error(state.kind);
  return state.model;
}

const BLOB = (i: number) => `blob:http://localhost/still-${i}`;

describe("withFrames", () => {
  it("fills every scene that has no stored frame, and the moment's", () => {
    const base = model(structuredClone(early) as ResultRow);
    expect(base.audience.scenes.every((s) => s.frame === null)).toBe(true);
    const frames = Object.fromEntries(base.audience.scenes.map((s) => [s.index, BLOB(s.index)]));
    const next = withFrames(base, frames);
    expect(next.audience.scenes.map((s) => s.frame)).toEqual(base.audience.scenes.map((s) => BLOB(s.index)));
    expect(next.moment!.index).toBe(base.moment!.index);
    expect(next.moment!.frame).toBe(BLOB(base.moment!.index));
    // The rest of the model is the run's own.
    expect(next.audience.points).toBe(base.audience.points);
    expect(next.verdict).toBe(base.verdict);
  });

  it("never replaces a stored frame", () => {
    const row = structuredClone(early) as ResultRow;
    row.variants = { filmstrip_segments: [{ idx: 1, keyframe_uri: "https://frames.test/1.jpg" }] };
    const base = model(row);
    const next = withFrames(base, { 0: BLOB(0), 1: BLOB(1) });
    expect(next.audience.scenes[0]!.frame).toBe(BLOB(0));
    expect(next.audience.scenes[1]!.frame).toBe("https://frames.test/1.jpg");
  });

  it("is the same model when there is nothing to add", () => {
    const base = model(structuredClone(early) as ResultRow);
    expect(withFrames(base, {})).toBe(base);
    expect(withFrames(base, { 99: BLOB(99) })).toBe(base);
  });

  it("says when more stills are on their way, with or without some already in", () => {
    const base = model(structuredClone(early) as ResultRow);
    expect(withFrames(base, {}, true).framesComing).toBe(true);
    const partly = withFrames(base, { 0: BLOB(0) }, true);
    expect(partly.framesComing).toBe(true);
    expect(partly.audience.scenes[0]!.frame).toBe(BLOB(0));
    expect(withFrames(base, { 0: BLOB(0) }).framesComing).toBeUndefined();
  });
});

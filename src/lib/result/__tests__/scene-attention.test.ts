/**
 * Attention, scene by scene, read on RECORDED runs through the real brain model (`cortex-sim`) and the
 * page's own reading of the run (`videoStateOf`, `brainTrackOf`). Nothing is mocked.
 */
import { describe, expect, it } from "vitest";
import { brainTrackOf } from "../brain-track";
import { attentionOf, attentionWord, BREAK_MIN } from "../scene-attention";
import type { ResultRow, VideoModel } from "../types";
import { videoStateOf } from "../video-model";
import early from "./fixtures/early.json";
import holds from "./fixtures/holds.json";
import opening from "./fixtures/opening.json";
import talking from "./fixtures/plays-talking.json";

function modelOf(fixture: unknown): VideoModel {
  const state = videoStateOf(fixture as ResultRow);
  if (state.kind !== "result") throw new Error(`fixture is ${state.kind}, not a result`);
  return state.model;
}
const readOf = (model: VideoModel) => attentionOf(model.audience, brainTrackOf(model).drive);

describe("attentionWord", () => {
  it("names the level, highest first", () => {
    expect([100, 80, 79, 50, 49, 25, 24, 0].map(attentionWord)).toEqual([
      "Locked in", "Locked in", "Holding", "Holding", "Drifting", "Drifting", "Lost them", "Lost them",
    ]);
  });
});

describe("attentionOf", () => {
  it("reads every scene of the run, with its own times", () => {
    for (const fixture of [early, holds, opening, talking]) {
      const model = modelOf(fixture);
      const read = readOf(model);
      expect(read.scenes.map((s) => [s.index, s.t0, s.t1])).toEqual(model.audience.scenes.map((s) => [s.index, s.t0, s.t1]));
      for (const s of read.scenes) {
        expect(s.level).toBeGreaterThanOrEqual(0);
        expect(s.level).toBeLessThanOrEqual(100);
        expect(s.word).toBe(s.index === read.breaks ? "Breaks" : attentionWord(s.level));
      }
    }
  });

  it("a scene the whole audience watches is locked in", () => {
    const model = modelOf(talking);
    // 0:00–0:03: nobody leaves before 0:03 on this run.
    expect(model.audience.points[1]![1]).toBeCloseTo(100, 6);
    expect(readOf(model).scenes[0]).toMatchObject({ level: 100, word: "Locked in", lost: 0 });
  });

  it("attention falls as the audience leaves: never higher in a later scene", () => {
    for (const fixture of [early, holds, opening, talking]) {
      const scenes = readOf(modelOf(fixture)).scenes;
      for (let k = 1; k < scenes.length; k++) expect(scenes[k]!.level).toBeLessThanOrEqual(scenes[k - 1]!.level);
    }
  });

  it("an opening that loses a third is not called locked in (the onset jolt is left out)", () => {
    const read = readOf(modelOf(opening));
    expect(read.breaks).toBe(0);
    expect(read.scenes[0]!.word).toBe("Breaks");
    expect(read.scenes[0]!.level).toBeLessThan(90);
  });

  it("a clip that loses a third early ends lower than one most watch to the end", () => {
    const end = (fixture: unknown) => readOf(modelOf(fixture)).scenes.at(-1)!.level;
    expect(end(early)).toBeLessThan(end(holds));
  });

  it("the break is the scene that loses the most, as the breakdown counts it", () => {
    for (const fixture of [early, opening, talking]) {
      const model = modelOf(fixture);
      const read = readOf(model);
      const most = model.breakdown.mostLeave!;
      expect(most.lost).toBeGreaterThanOrEqual(BREAK_MIN);
      expect(read.breaks).not.toBeNull();
      expect(read.scenes[read.breaks!]).toMatchObject({ t0: most.t0, t1: most.t1, lost: most.lost, word: "Breaks" });
    }
  });

  it("no break where no scene loses at least five points", () => {
    const model = modelOf(talking);
    const flat = { ...model.audience, points: model.audience.points.map(([t]) => [t, 100] as const) };
    const read = attentionOf(flat, brainTrackOf({ ...model, audience: flat }).drive);
    expect(read.breaks).toBeNull();
    expect(read.scenes.every((s) => s.lost === 0)).toBe(true);
  });
});

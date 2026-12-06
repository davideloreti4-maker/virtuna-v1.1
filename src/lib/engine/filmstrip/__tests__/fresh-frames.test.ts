import { describe, expect, it } from "vitest";
import { withFreshFrames } from "../fresh-frames";

const DEAD = (i: number) => `https://storage.test/old/${i}.jpg?token=expired`;
const LIVE = (i: number) => `https://storage.test/new/${i}.jpg?token=fresh`;

describe("withFreshFrames: a finished run's frames with addresses that open", () => {
  it("puts the fresh address in place of each stored one, by idx", () => {
    const stored = [0, 1, 2].map((idx) => ({ idx, keyframe_uri: DEAD(idx) }));
    expect(withFreshFrames(stored, { 0: LIVE(0), 1: LIVE(1), 2: LIVE(2) })).toEqual([0, 1, 2].map((idx) => ({ idx, keyframe_uri: LIVE(idx) })));
  });

  it("keeps a stored address the re-sign did not cover", () => {
    const stored = [0, 1].map((idx) => ({ idx, keyframe_uri: DEAD(idx) }));
    expect(withFreshFrames(stored, { 1: LIVE(1) })).toEqual([
      { idx: 0, keyframe_uri: DEAD(0) },
      { idx: 1, keyframe_uri: LIVE(1) },
    ]);
  });

  it("adds a frame whose stored entry was lost, in idx order", () => {
    const stored = [{ idx: 0, keyframe_uri: DEAD(0) }, { idx: 2, keyframe_uri: DEAD(2) }];
    expect(withFreshFrames(stored, { 2: LIVE(2), 1: LIVE(1) }).map((s) => s.idx)).toEqual([0, 1, 2]);
  });

  it("changes nothing when the re-sign found nothing (it never throws: {} on any fault)", () => {
    const stored = [{ idx: 0, keyframe_uri: DEAD(0) }];
    expect(withFreshFrames(stored, {})).toEqual(stored);
    expect(withFreshFrames(null, {})).toEqual([]);
  });
});

/**
 * The score's breakdown and its margins, on three real plays of one file (prod rows that scored 7%,
 * 81% and 80%; under the final-scene rule 36%, 81% and 80%). The row is built by the engine's own
 * code, the numbers by the page's.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/logger", () => ({
  createLogger: vi.fn(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() })),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), addBreadcrumb: vi.fn() }));

import { adaptFoldToPass2Results } from "@/lib/engine/wave3/fold";
import { combineFoldPlays, leavingSecondsOf, watchedThroughFinalScene } from "@/lib/engine/wave3/fold-plays";
import { assembleHeatmapPayload, DEFAULT_WEIGHTS } from "@/lib/engine/wave3/weighted-aggregator";
import {
  STORED_PLAY_LEFT_TOGETHER,
  STORED_PLAY_STAYED_A,
  STORED_PLAY_STAYED_B,
  STORED_SEGMENTS,
  STORED_SLOTS,
} from "@/lib/engine/wave3/__tests__/fixtures/stored-plays";
import { breakdownOf } from "../breakdown";
import { audienceOf, playAudiencesOf } from "../curve";
import type { CurvePoint, ResultRow } from "../types";
import { videoStateOf } from "../video-model";

/** The row the engine stores for these three plays: the combined audience and each play's leaving seconds. */
function rowOf(keepPlays: boolean): ResultRow {
  const plays = [STORED_PLAY_LEFT_TOGETHER, STORED_PLAY_STAYED_A, STORED_PLAY_STAYED_B].map(watchedThroughFinalScene);
  const combined = combineFoldPlays(plays, STORED_SLOTS);
  const heatmap = assembleHeatmapPayload(
    adaptFoldToPass2Results(combined, STORED_SLOTS, STORED_SEGMENTS),
    STORED_SEGMENTS,
    DEFAULT_WEIGHTS,
    "default",
  );
  if (keepPlays) {
    heatmap.plays = plays.map((fold, i) => ({ seed: 7 + i, temperature: 0, left: leavingSecondsOf(fold, STORED_SEGMENTS) }));
  }
  return { id: "run", input_mode: "video_upload", heatmap } as ResultRow;
}

function breakdownOfRow(row: ResultRow) {
  const audience = audienceOf(row)!;
  return breakdownOf(audience, playAudiencesOf(row, audience));
}

describe("playAudiencesOf — each kept play as its own audience", () => {
  it("gives one audience per play, scoring 36%, 81% and 80% at the end", () => {
    const row = rowOf(true);
    const plays = playAudiencesOf(row, audienceOf(row)!);
    expect(plays.map((a) => Math.round(a.points[a.points.length - 1]![1]))).toEqual([36, 81, 80]);
  });

  it("gives none for a row that kept no plays", () => {
    const row = rowOf(false);
    expect(playAudiencesOf(row, audienceOf(row)!)).toEqual([]);
  });

  it("leaves out a play that does not have every viewer", () => {
    const row = rowOf(true);
    delete row.heatmap!.plays![1]!.left["fyp-2-lurker-general"];
    expect(playAudiencesOf(row, audienceOf(row)!)).toHaveLength(2);
  });
});

describe("breakdownOf — three plays", () => {
  const b = breakdownOfRow(rowOf(true));

  it("says how many plays the margins come from", () => {
    expect(b.plays).toBe(3);
  });

  it("end: 80, anywhere from 36 to 81 across the plays", () => {
    expect(b.end).toEqual({ value: 80, margin: { low: 36, high: 81 } });
  });

  it("hook: everyone is still watching at 0:03 in every play", () => {
    expect(b.hook).toEqual({ value: 100, margin: { low: 100, high: 100 } });
    expect(b.hookS).toBe(3);
  });

  it("middle: 87 halfway through, 83 to 87 across the plays", () => {
    expect(b.middleS).toBeCloseTo(4.75);
    expect(b.middle).toEqual({ value: 87, margin: { low: 83, high: 87 } });
  });

  it("average watch: 8.5 s, 7.2 to 8.5 across the plays", () => {
    expect(b.avgWatchS.value).toBeCloseTo(8.5, 1);
    expect(b.avgWatchS.margin!.low).toBeCloseTo(7.17, 1);
    expect(b.avgWatchS.margin!.high).toBeCloseTo(8.54, 1);
  });

  it("most leave between 0:03 and 0:05, in two of the three plays", () => {
    expect(b.mostLeave).toEqual({ t0: 3, t1: 5, lost: 15, agree: 2 });
  });
});

describe("breakdownOf — a row from before plays were kept", () => {
  const b = breakdownOfRow(rowOf(false));

  it("has the same numbers and no margin", () => {
    expect(b.plays).toBe(0);
    expect(b.end).toEqual({ value: 80, margin: null });
    expect(b.middle).toEqual({ value: 87, margin: null });
    expect(b.avgWatchS.margin).toBeNull();
    expect(b.mostLeave).toEqual({ t0: 3, t1: 5, lost: 15, agree: null });
  });
});

describe("breakdownOf — edges", () => {
  it("gives no margin from a single play: one play says nothing about the next", () => {
    const audience = audienceOf(rowOf(false))!;
    const b = breakdownOf(audience, [audience]);
    expect(b.plays).toBe(1);
    expect(b.end.margin).toBeNull();
    expect(b.avgWatchS.margin).toBeNull();
    expect(b.mostLeave?.agree).toBeNull();
  });

  it("has no hook for a clip shorter than three seconds", () => {
    const row = rowOf(true);
    const audience = audienceOf(row)!;
    const short = { ...audience, clipS: 2.5 };
    expect(breakdownOf(short, []).hook).toBeNull();
  });

  it("names the earlier scene when two lose the same share", () => {
    const audience = audienceOf(rowOf(false))!;
    // Scenes end at 3, 5, 7, 9 and 9.5 s: the second and the third lose 15 points each.
    const points: CurvePoint[] = [[0, 100], [3, 100], [5, 85], [7, 70], [9, 70], [9.5, 70]];
    const tied = { ...audience, points };
    expect(breakdownOf(tied, []).mostLeave).toEqual({ t0: 3, t1: 5, lost: 15, agree: null });
  });

  it("names no scene when nobody leaves", () => {
    const audience = audienceOf(rowOf(false))!;
    const all = { ...audience, points: audience.points.map(([t]) => [t, 100] as const) };
    expect(breakdownOf(all, []).mostLeave).toBeNull();
  });

  it("keeps the shown number inside its margin when the combined audience is outside every play", () => {
    const audience = audienceOf(rowOf(true))!;
    const lower = { ...audience, points: audience.points.map(([t, v], i) => [t, i === 0 ? v : 20] as const) };
    const b = breakdownOf(audience, [lower, lower]);
    expect(b.end.margin).toEqual({ low: 20, high: 80 });
  });
});

describe("videoStateOf", () => {
  it("carries the breakdown on the page's model", () => {
    const state = videoStateOf({ ...rowOf(true), processing: false });
    if (state.kind !== "result") throw new Error(`expected a result, got ${state.kind}`);
    expect(state.model.breakdown.end).toEqual({ value: 80, margin: { low: 36, high: 81 } });
    expect(state.model.breakdown.end.value).toBe(state.model.headline.value);
  });
});

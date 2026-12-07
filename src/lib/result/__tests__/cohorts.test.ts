/**
 * An audience of cohorts (engine 3.29.0, 2026-12-07): each of the ten viewers answers for 100 people
 * like them, so the line is 1,000 people thinning out, not ten who each stay or leave once.
 *
 * `plays-cohorts` is the 12 s talking clip of `plays-talking` (same file, same six scenes) with the
 * audience of the paid 3.29.0 test run of 7 Dec 2026, combined by the engine's own code
 * (`.scratch/retention/make-fixture.ts` in the branch's worktree). Every number below is the page's
 * own code on that real answer; the 1 s value is also worked by hand from the stored counts.
 */
import { describe, expect, it } from "vitest";
import cohorts from "./fixtures/plays-cohorts.json";
import talking from "./fixtures/plays-talking.json";
import { audienceOf, playAudiencesOf, watchingAt } from "../curve";
import { groupsAt, groupWord } from "../group-state";
import type { ResultRow } from "../types";
import { verdictOf } from "../verdict";
import { videoStateOf } from "../video-model";
import { actionCountsOf, formatPlayTime, formatWatch, watchTimeOf } from "../watch-time";

const row = cohorts as unknown as ResultRow;
const audience = audienceOf(row)!;

/** A copy of the fixture with one viewer's stored answer changed. */
function withViewer(index: number, change: Record<string, unknown>): ResultRow {
  const copy = JSON.parse(JSON.stringify(cohorts)) as { heatmap: { personas: Record<string, unknown>[] } };
  Object.assign(copy.heatmap.personas[index]!, change);
  return copy as unknown as ResultRow;
}

describe("the line of an audience of cohorts", () => {
  it("is grouped, and has 0:01 and 0:02 besides the scene ends", () => {
    expect(audience.grouped).toBe(true);
    expect(audience.line.map(([t]) => t)).toEqual([0, 1, 2, 3, 5, 7, 9, 11, 12]);
    // The scene-end points keep their contract: points[k + 1] ends scene k.
    expect(audience.points.map(([t]) => t)).toEqual([0, 3, 5, 7, 9, 11, 12]);
  });

  it("adds the cohorts up by weight: at 1 s, the weights times each cohort's own count", () => {
    const byHand = audience.viewers.reduce((sum, v) => sum + (v.weight * v.cohort!.early[0]) / 100, 0);
    expect(watchingAt(audience.line, 1)).toBeCloseTo(byHand, 9);
    expect(Math.round(watchingAt(audience.line, 1))).toBe(78);
    expect(Math.round(watchingAt(audience.line, 2))).toBe(68);
    expect(Math.round(audience.points.at(-1)![1])).toBe(46);
  });

  it("never goes up", () => {
    for (let i = 1; i < audience.line.length; i++) expect(audience.line[i]![1]).toBeLessThanOrEqual(audience.line[i - 1]![1]);
  });

  it("reads a later count above an earlier one as the earlier one, per viewer", () => {
    // The tough crowd's cohort says 15 at 2 s and 30 at the end of the first scene: people do not come back.
    const a = audienceOf(withViewer(0, { still_watching: [30, 3, 1, 0, 0, 0] }))!;
    expect(a.viewers[0]!.line.slice(0, 4)).toEqual([
      [0, 100],
      [1, 45],
      [2, 15],
      [3, 15],
    ]);
  });

  it("leaves out an early count that falls at or past the clip's end", () => {
    const short = JSON.parse(JSON.stringify(cohorts)) as { heatmap: { segments: Array<{ t_end: number }>; personas: Array<{ still_watching: number[] }> } };
    short.heatmap.segments = [{ ...short.heatmap.segments[0]!, t_end: 1.5 }];
    for (const p of short.heatmap.personas) p.still_watching = [p.still_watching[0]!];
    const a = audienceOf(short as unknown as ResultRow)!;
    expect(a.line.map(([t]) => t)).toEqual([0, 1, 1.5]);
  });

  it("reads a viewer whose cohort answer is not whole as a single viewer, and the run as not grouped", () => {
    const a = audienceOf(withViewer(0, { still_watching: [15, 3] }))!;
    expect(a.viewers[0]!.cohort).toBeNull();
    expect(a.grouped).toBe(false);
    // The tough crowd's own viewer leaves in scene 1 (3–5 s): 100 at 3 s, 0 at 5 s.
    expect(a.viewers[0]!.line.slice(0, 3)).toEqual([
      [0, 100],
      [3, 100],
      [5, 0],
    ]);
  });

  it("has no per-play audiences: the plays kept leaving seconds, not cohorts", () => {
    expect(playAudiencesOf(row, audience)).toEqual([]);
  });
});

describe("an audience without cohorts is read exactly as before", () => {
  it("keeps line and points one list, and the plays' audiences", () => {
    const old = audienceOf(talking as unknown as ResultRow)!;
    expect(old.grouped).toBe(false);
    expect(old.line).toEqual(old.points);
    expect(playAudiencesOf(talking as unknown as ResultRow, old)).toHaveLength(3);
  });
});

describe("the sentence for cohorts", () => {
  it("names the scene that loses the most when it loses 15 points or more", () => {
    expect(verdictOf(audience)).toEqual({ kind: "opening", sentence: "A third leave in the first 3 seconds.", scene: 0 });
  });

  it("says most watch to the end when no scene loses 15 and half or more stay", () => {
    const steady = { ...audience, points: [[0, 100], [3, 92], [5, 86], [7, 80], [9, 74], [11, 68], [12, 62]] as [number, number][] };
    expect(verdictOf(steady)).toEqual({ kind: "holds", sentence: "Most watch to the end.", scene: null });
  });

  it("says they leave bit by bit when no scene loses 15 and under half stay", () => {
    const leak = { ...audience, points: [[0, 100], [3, 86], [5, 74], [7, 62], [9, 52], [11, 45], [12, 40]] as [number, number][] };
    expect(verdictOf(leak)).toEqual({ kind: "leak", sentence: "They leave bit by bit.", scene: null });
  });
});

describe("the groups of an audience of cohorts", () => {
  const verdict = verdictOf(audience);
  const at = (t: number) => Object.fromEntries(groupsAt(audience, verdict, t).map((g) => [g.group, g]));

  it("lights a group by the share of its people still watching", () => {
    expect(at(audience.clipS).lurker!.lit).toBeCloseTo(0.61, 9);
    expect(at(1).tough_crowd!.lit).toBeCloseTo(0.45, 9);
  });

  it("has left once most of its people are gone, by the first time under half", () => {
    const end = at(audience.clipS);
    expect(end.tough_crowd).toMatchObject({ status: "left", leftBy: 1, most: true, named: true });
    expect(groupWord(end.tough_crowd!, audience.clipS, audience.clipS)).toBe("Most left by 0:01");
    expect(groupWord(end.saver!, audience.clipS, audience.clipS)).toBe("Most left by 0:11");
    expect(end.lurker).toMatchObject({ status: "watching", leftBy: null, most: true });
  });

  it("is still watching before its people go", () => {
    expect(at(0.5).tough_crowd!.status).toBe("watching");
  });
});

describe("watch time and counts", () => {
  it("reads TikTok Studio's numbers off the line", () => {
    const w = watchTimeOf(audience);
    expect(w.averageS).toBeCloseTo(7.38, 2);
    expect(w.fullPct).toBe(46);
    expect(w.totalPer1000S).toBeCloseTo(w.averageS * 1000, 9);
    // 0–1 s loses 22 points, the steepest stretch.
    expect(w.mostStoppedAt).toBe(1);
  });

  it("has no 'most stopped' moment when nobody leaves", () => {
    const flat = { ...audience, line: [[0, 100], [12, 100]] as [number, number][], points: [[0, 100], [12, 100]] as [number, number][] };
    expect(watchTimeOf(flat).mostStoppedAt).toBeNull();
  });

  it("counts what 1,000 views do from the cohorts' counts", () => {
    expect(actionCountsOf(audience.viewers)).toEqual({ likes: 63, comments: 14, shares: 18, saves: 23, follows: 7 });
  });

  it("counts nothing when one viewer gave no counts", () => {
    expect(actionCountsOf(audienceOf(withViewer(3, { per_100: undefined }))!.viewers)).toBeNull();
    expect(videoStateOf(talking as unknown as ResultRow)).toMatchObject({ kind: "result", model: { actions: null } });
  });

  it("formats a watch and a play time", () => {
    expect(formatWatch(7.38)).toBe("7.4s");
    expect(formatWatch(75)).toBe("1:15");
    expect(formatPlayTime(7380)).toBe("2h 3m");
    expect(formatPlayTime(2460)).toBe("41m");
    expect(formatPlayTime(50)).toBe("50s");
  });
});

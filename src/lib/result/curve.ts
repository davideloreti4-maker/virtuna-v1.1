import { getPersonaWeight, normalizeOverSurvivors } from "@/lib/engine/wave3/weighted-aggregator-client";
import { ARCHETYPES, type Archetype } from "@/lib/engine/wave3/persona-registry";
import type { Audience, CurvePoint, ResultRow, Scene, Viewer } from "./types";

/** A viewer who carries 10% or more of the audience. One of them is about 15 points. */
export const HEAVY_PCT = 10;

const KNOWN_GROUPS = new Set<string>(ARCHETYPES);

/**
 * The engine writes one sentence per scene. Prompt text and stubs are not one: a segment the engine did
 * not describe keeps its placeholder label ("hook zone", "segment 3s"; the first real 3.27.0 run in
 * production has only those, 7 Dec 2026).
 */
function descriptionOf(label: string | undefined): string | null {
  const text = label?.trim() ?? "";
  if (text.length < 8 || /^instruction\b/i.test(text)) return null;
  if (/^(hook zone|segment \d+(\.\d+)?s)$/i.test(text)) return null;
  return text;
}

/**
 * The words said in the scene `idx`, matched by the segment's own `idx` (as its frame is). The
 * transcript marks speech it could not make out as "[inaudible]"; a scene with only that has no words
 * to show.
 */
function spokenOf(row: ResultRow | null | undefined, idx: number): string | null {
  const text = row?.verbatim?.segments?.find((s) => s.idx === idx)?.spoken_text?.trim() ?? "";
  if (text.length === 0 || /^\[inaudible\]$/i.test(text)) return null;
  return text;
}

type StoredScene = { t_start: number };

/** The scene a stored leaving second falls in: the first that starts at or after it (the engine's own rule). */
function sceneLeftAt(segments: readonly StoredScene[], at: number | null | undefined): number | null {
  if (at == null) return null;
  const first = segments.findIndex((s) => s.t_start >= at);
  return first < 0 ? null : first;
}

type StoredViewer = { still_watching_early?: unknown; still_watching?: unknown; per_100?: unknown };

/** The five action counts of a cohort as stored, or null unless all five are numbers. */
function actionsOf(p: StoredViewer): Viewer["actions"] {
  const raw = p.per_100 as Record<string, unknown> | undefined;
  if (!raw || typeof raw !== "object") return null;
  const n = (key: string) => (typeof raw[key] === "number" && Number.isFinite(raw[key]) ? (raw[key] as number) : null);
  const [likes, comments, shares, saves, follows] = ["likes", "comments", "shares", "saves", "follows"].map(n);
  if ([likes, comments, shares, saves, follows].some((x) => x == null)) return null;
  return { likes: likes!, comments: comments!, shares: shares!, saves: saves!, follows: follows! };
}

/** When a cohort's two early counts are taken: 1 s and 2 s. */
const EARLY_S = [1, 2] as const;

/** A viewer's cohort of 100 as stored (engine 3.29.0), or null unless the answer is whole and numeric. */
function cohortOf(p: StoredViewer, sceneCount: number): Viewer["cohort"] {
  const { still_watching_early: early, still_watching: ends } = p;
  const counts = (v: unknown, n: number): v is number[] =>
    Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number" && Number.isFinite(x));
  if (!counts(early, 2) || !counts(ends, sceneCount)) return null;
  return { early: [early[0]!, early[1]!], ends };
}

/**
 * One viewer's still-watching line, 0 to 100.
 *
 * With a cohort: 100 at 0:00, the counts at 1 s and 2 s (those that fall inside the clip), and each
 * scene's end, in time order. People who left do not come back, so a count above an earlier one is
 * read as the earlier one: the model writes each number on its own. In the two test runs of 7 Dec 2026,
 * 6 of 60 cohort answers went up 1 or 2 points from 0:02 to the end of the first scene.
 *
 * Without one: 100 at every scene end before the scene they leave in, 0 from its end on. Between two
 * points the line is straight (`watchingAt`), so their leaving is spread over that scene.
 */
function viewerLineOf(scenes: readonly Scene[], leftScene: number | null, cohort: Viewer["cohort"]): CurvePoint[] {
  if (!cohort) {
    return [[0, 100], ...scenes.map((s) => [s.t1, leftScene == null || leftScene > s.index ? 100 : 0] as const)];
  }
  const clipS = scenes[scenes.length - 1]!.t1;
  const answered: CurvePoint[] = [
    ...EARLY_S.flatMap((t, i) => (t < clipS ? [[t, cohort.early[i]!] as const] : [])),
    ...scenes.map((s, k) => [s.t1, cohort.ends[k]!] as const),
  ].sort((a, b) => a[0] - b[0]);
  const line: CurvePoint[] = [[0, 100]];
  for (const [t, pct] of answered) {
    const last = line[line.length - 1]!;
    const value = Math.min(last[1], Math.max(0, pct));
    if (t === last[0]) line[line.length - 1] = [t, value];
    else line.push([t, value]);
  }
  return line;
}

/**
 * The audience's line and its scene-end points: at every time any viewer's line has a value, the
 * viewers' lines at that time added up by weight (the weights add up to 100). Without cohorts every
 * viewer's line has the same times, the scene ends, so the two are one list.
 */
function linesOf(scenes: readonly Scene[], viewers: readonly Viewer[]): { line: CurvePoint[]; points: CurvePoint[] } {
  const times = [...new Set(viewers.flatMap((v) => v.line.map(([t]) => t)))].sort((a, b) => a - b);
  const at = (t: number) => viewers.reduce((sum, v) => sum + (v.weight * watchingAt(v.line, t)) / 100, 0);
  const line = times.map((t) => [t, t === 0 ? 100 : at(t)] as const);
  const points: CurvePoint[] = [[0, 100], ...scenes.map((s) => line.find(([t]) => t === s.t1) ?? ([s.t1, at(s.t1)] as const))];
  return { line, points };
}

/**
 * The run's simulated audience: its scenes, its viewers by weight, and the still-watching line.
 *
 * Null when the run has no audience the page can show:
 *  - no stored heatmap, no scenes, no viewers or no weights;
 *  - no viewer carries a leaving time at all (a row from before the field existed);
 *  - a viewer without a known group. That is also how the heatmap the endpoint MAKES UP for a
 *    row without one is told from a stored one (`synthHeatmap` in api/analysis/[id]: ten 3-second
 *    scenes, viewers without a group). Its curve was never simulated and must not be drawn.
 *
 * The share after each scene is the same arithmetic as `retentionCurveOf` (ambient-v2-drill), with
 * the aggregator's own weights; a test holds the two together.
 */
export function audienceOf(row: ResultRow | null | undefined): Audience | null {
  const heatmap = row?.heatmap;
  const segments = heatmap?.segments ?? [];
  const people = heatmap?.personas ?? [];
  if (!heatmap || segments.length === 0 || people.length === 0 || !heatmap.weights) return null;
  if (!people.some((p) => "swipe_predicted_at" in p)) return null;
  if (!people.every((p) => typeof p.archetype === "string" && KNOWN_GROUPS.has(p.archetype))) return null;

  const weights = normalizeOverSurvivors(people, heatmap.weights);
  const raw = people.map((p) => getPersonaWeight(p.slot_type, weights));
  const total = raw.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return null;

  const frames = row?.variants?.filmstrip_segments ?? [];
  const scenes: Scene[] = segments.map((s, index) => ({
    index,
    t0: s.t_start,
    t1: s.t_end,
    frame: frames.find((f) => f.idx === s.idx)?.keyframe_uri ?? s.keyframe_uri ?? null,
    description: descriptionOf(s.label),
    spoken: spokenOf(row, s.idx),
  }));

  const viewers: Viewer[] = people.map((p, i) => {
    const weight = (raw[i]! / total) * 100;
    const leftScene = sceneLeftAt(segments, p.swipe_predicted_at);
    const cohort = cohortOf(p, scenes.length);
    return {
      group: p.archetype as Archetype,
      weight,
      heavy: weight >= HEAVY_PCT,
      leftScene,
      cohort,
      line: viewerLineOf(scenes, leftScene, cohort),
      actions: actionsOf(p),
    };
  });

  return {
    clipS: scenes[scenes.length - 1]!.t1,
    scenes,
    viewers,
    ...linesOf(scenes, viewers),
    grouped: viewers.every((v) => v.cohort != null),
  };
}

/**
 * Each play the row kept (`heatmap.plays`), as an audience of its own: the same scenes and the same
 * viewers by weight as `audience`, leaving where they left in that one play. `audience` holds each
 * viewer's middle result over these plays; how far the plays' numbers lie apart is the margin.
 *
 * A play that does not have every viewer of the audience is left out: its weights would not be the
 * audience's. Empty for a row from before plays were kept, and for an audience with cohorts: a play
 * keeps only when each viewer left, not their cohort, so it says nothing about that line.
 */
export function playAudiencesOf(row: ResultRow | null | undefined, audience: Audience): Audience[] {
  const people = row?.heatmap?.personas ?? [];
  const segments = row?.heatmap?.segments ?? [];
  if (people.length !== audience.viewers.length || audience.viewers.some((v) => v.cohort)) return [];
  return (row?.heatmap?.plays ?? []).flatMap((play) => {
    if (!people.every((p) => p.id in play.left)) return [];
    const viewers = audience.viewers.map((v, i) => {
      const leftScene = sceneLeftAt(segments, play.left[people[i]!.id]);
      return { ...v, leftScene, line: viewerLineOf(audience.scenes, leftScene, null) };
    });
    return [{ ...audience, viewers, ...linesOf(audience.scenes, viewers) }];
  });
}

/**
 * The line's value at a time. Between two points it is a straight line: inside a scene nobody
 * knows when a viewer leaves, so its loss is drawn as a slope across it.
 */
export function watchingAt(points: readonly CurvePoint[], t: number): number {
  const first = points[0]!;
  if (t <= first[0]) return first[1];
  for (let i = 1; i < points.length; i++) {
    const [t1, v1] = points[i]!;
    if (t <= t1) {
      const [t0, v0] = points[i - 1]!;
      return t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return points[points.length - 1]![1];
}

/** The scene under a time. A border belongs to the scene that starts there; the end to the last. */
export function sceneIndexAt(scenes: readonly Scene[], t: number): number {
  const i = scenes.findIndex((s) => t < s.t1);
  return i < 0 ? scenes.length - 1 : i;
}

/**
 * What the readout shows while the playhead moves: a STORED value, the share at the end of the
 * scene under it ("71% · 0:03"), never a value read off the slope.
 */
export function sceneEndShareAt(audience: Audience, t: number): { pct: number; at: number } {
  const scene = audience.scenes[sceneIndexAt(audience.scenes, t)]!;
  return { pct: Math.round(audience.points[scene.index + 1]![1]), at: scene.t1 };
}

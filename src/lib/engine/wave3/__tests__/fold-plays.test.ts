/**
 * Several plays of the audience become ONE audience: each viewer gets their middle result.
 *
 * Measured 2026-12-06 on prod rows of unchanged files: one play is ten viewers, six of them worth
 * about 15 points each, and the same file scored 31% to 66% "watched to the end" over twelve runs,
 * another 7%, 81% and 80%. The second file's three stored plays are the fixture here, so the numbers
 * below are the page's own numbers for real answers, computed with the page's own code.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/logger", () => ({
  createLogger: vi.fn(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() })),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), addBreadcrumb: vi.fn() }));

import { combineFoldPlays, leftScene, leavingSecondsOf, watchedThroughFinalScene } from "../fold-plays";
import { adaptFoldToPass2Results } from "../fold";
import type { FoldResponse } from "../fold-prompts";
import { assembleHeatmapPayload, DEFAULT_WEIGHTS } from "../weighted-aggregator";
import { audienceOf } from "@/lib/result/curve";
import { headlineOf } from "@/lib/result/headline";
import type { ResultRow } from "@/lib/result/types";
import {
  STORED_PLAY_LEFT_TOGETHER,
  STORED_PLAY_STAYED_A,
  STORED_PLAY_STAYED_B,
  STORED_SEGMENTS,
  STORED_SLOTS,
} from "./fixtures/stored-plays";

const THREE = [STORED_PLAY_LEFT_TOGETHER, STORED_PLAY_STAYED_A, STORED_PLAY_STAYED_B];

/** "N% watched to the end" as the result page computes it from a stored audience. */
function pageHeadline(fold: FoldResponse): number {
  const pass2 = adaptFoldToPass2Results(fold, STORED_SLOTS, STORED_SEGMENTS);
  const heatmap = assembleHeatmapPayload(pass2, STORED_SEGMENTS, DEFAULT_WEIGHTS, "default");
  const audience = audienceOf({ heatmap } as unknown as ResultRow);
  if (!audience) throw new Error("the page found no audience in this answer");
  return headlineOf(audience).value;
}

const viewerOf = (fold: FoldResponse, id: string) => {
  const viewer = fold.personas.find((p) => p.persona_id === id);
  if (!viewer) throw new Error(`no viewer ${id}`);
  return viewer;
};

/** A copy of a stored play with one viewer changed. */
function withViewer(
  play: FoldResponse,
  id: string,
  change: (viewer: FoldResponse["personas"][number]) => FoldResponse["personas"][number],
): FoldResponse {
  return { personas: play.personas.map((p) => (p.persona_id === id ? change(structuredClone(p)) : p)) };
}

describe("the stored plays, one at a time", () => {
  it("score 7%, 81% and 80% on the page, as prod showed them", () => {
    expect(THREE.map(pageHeadline)).toEqual([7, 81, 80]);
  });
});

describe("combineFoldPlays — each viewer's middle result", () => {
  it("scores the three stored plays 80%, not their average of 56%", () => {
    expect(pageHeadline(combineFoldPlays(THREE, STORED_SLOTS))).toBe(80);
  });

  it("keeps a heavy viewer who left in only one of three plays", () => {
    const combined = combineFoldPlays(THREE, STORED_SLOTS);
    for (const id of [
      "fyp-2-lurker-general",
      "fyp-3-high_engager-general",
      "fyp-4-saver-general",
      "fyp-5-sharer-general",
      "fyp-6-purposeful_viewer-general",
    ]) {
      expect(leftScene(viewerOf(combined, id)), id).toBeNull();
    }
  });

  it("still loses a viewer who left in every play", () => {
    const combined = combineFoldPlays(THREE, STORED_SLOTS);
    expect(leftScene(viewerOf(combined, "fyp-1-tough_crowd-general"))).toBe(1);
  });

  it("gives a viewer who left at different scenes the middle one", () => {
    // The stored plays have this viewer leaving at 0:03, 0:05 and 0:05: scenes 1, 2, 2.
    const combined = combineFoldPlays(THREE, STORED_SLOTS);
    expect(leftScene(viewerOf(combined, "niche_deep-2-niche_deep_scout-general"))).toBe(2);
  });

  it("returns the ten viewers in the order they were asked for, whatever order a play answered in", () => {
    const combined = combineFoldPlays([STORED_PLAY_STAYED_A, STORED_PLAY_STAYED_B, STORED_PLAY_LEFT_TOGETHER], STORED_SLOTS);
    expect(combined.personas.map((p) => p.persona_id)).toEqual(STORED_SLOTS.map((s) => s.persona_id));
  });

  it("marks a viewer as swiped from their leaving scene to the end, and not before", () => {
    const combined = combineFoldPlays(THREE, STORED_SLOTS);
    const scout = viewerOf(combined, "niche_deep-2-niche_deep_scout-general");
    expect(scout.segment_reactions.map((r) => r.swipe_predicted)).toEqual([false, false, true, true, true]);
  });

  it("gives each scene the viewer's middle attention", () => {
    // The saver's stored attention in scene 1 is 0.5, 0.6 and 0.5; in scene 5 it is 0.2, 0.4 and 0.9.
    const saver = viewerOf(combineFoldPlays(THREE, STORED_SLOTS), "fyp-4-saver-general");
    expect(saver.segment_reactions[0]!.attention).toBe(0.5);
    expect(saver.segment_reactions[4]!.attention).toBe(0.4);
  });

  it("gives each intent its middle value", () => {
    const id = "fyp-4-saver-general";
    const plays = [10, 50, 30].map((share, i) => withViewer(THREE[i]!, id, (p) => ({ ...p, share_intent: share })));
    expect(viewerOf(combineFoldPlays(plays, STORED_SLOTS), id).share_intent).toBe(30);
  });

  it("returns one play unchanged", () => {
    const combined = combineFoldPlays([STORED_PLAY_LEFT_TOGETHER], STORED_SLOTS);
    expect(combined).toEqual(STORED_PLAY_LEFT_TOGETHER);
  });

  it("with two plays that disagree, takes the one where the viewer leaves earlier", () => {
    // Two plays have no middle. The lower one is taken, so a missing play can only make the result
    // more careful, never kinder.
    const combined = combineFoldPlays([STORED_PLAY_STAYED_A, STORED_PLAY_LEFT_TOGETHER], STORED_SLOTS);
    expect(leftScene(viewerOf(combined, "fyp-3-high_engager-general"))).toBe(2);
    expect(pageHeadline(combined)).toBe(7);
  });

  it("builds a viewer who is missing from one play from the plays that have them", () => {
    const id = "fyp-5-sharer-general";
    const without: FoldResponse = { personas: STORED_PLAY_STAYED_A.personas.filter((p) => p.persona_id !== id) };
    const combined = combineFoldPlays([STORED_PLAY_LEFT_TOGETHER, without, STORED_PLAY_STAYED_B], STORED_SLOTS);
    // Left at scene 2 in one play, stayed in the other: the lower of the two.
    expect(leftScene(viewerOf(combined, id))).toBe(2);
    expect(combined.personas).toHaveLength(10);
  });

  it("leaves out a viewer no play answered for", () => {
    const id = "loyalist-1-loyalist-general";
    const plays = THREE.map((play) => ({ personas: play.personas.filter((p) => p.persona_id !== id) }));
    const combined = combineFoldPlays(plays, STORED_SLOTS);
    expect(combined.personas.map((p) => p.persona_id)).not.toContain(id);
    expect(combined.personas).toHaveLength(9);
  });

  it("keeps the second a viewer scrolled past from the play their leaving scene came from", () => {
    // 0 means the viewer never scrolled past. Stored: 9 in the play they left, 0 in the two they stayed.
    const saver = viewerOf(combineFoldPlays(THREE, STORED_SLOTS), "fyp-4-saver-general");
    expect(saver.scroll_past_second).toBe(0);
    const scout = viewerOf(combineFoldPlays(THREE, STORED_SLOTS), "niche_deep-2-niche_deep_scout-general");
    expect(scout.scroll_past_second).toBe(5);
  });
});

describe("watchedThroughFinalScene — still watching when the last scene starts is watching to the end", () => {
  // Owner ruling 2026-12-06. Everyone scrolls on when a video ends, so "swiped in the last scene" is
  // not a reliable sign of leaving early: on a 9.5 s file with a half-second final scene the model
  // marked it in some plays and not in others, and the file scored 2% to 81%.
  const ruled = watchedThroughFinalScene(STORED_PLAY_LEFT_TOGETHER);

  it("keeps a viewer who swiped only in the final scene", () => {
    // Stored: the saver and the purposeful viewer left at 0:09, the start of the 0:09–0:09.5 scene.
    expect(leftScene(viewerOf(STORED_PLAY_LEFT_TOGETHER, "fyp-4-saver-general"))).toBe(4);
    expect(leftScene(viewerOf(ruled, "fyp-4-saver-general"))).toBeNull();
    expect(leftScene(viewerOf(ruled, "fyp-6-purposeful_viewer-general"))).toBeNull();
  });

  it("still loses a viewer who left before the final scene", () => {
    expect(leftScene(viewerOf(ruled, "fyp-1-tough_crowd-general"))).toBe(1);
    expect(leftScene(viewerOf(ruled, "fyp-2-lurker-general"))).toBe(3);
    expect(leftScene(viewerOf(ruled, "fyp-3-high_engager-general"))).toBe(2);
  });

  it("scores the stored 7% play 36%: the two who reached the final scene now count", () => {
    expect(pageHeadline(ruled)).toBe(36);
  });

  it("changes nothing but the swipe marks", () => {
    const strip = (fold: FoldResponse) =>
      fold.personas.map((p) => ({ ...p, segment_reactions: p.segment_reactions.map((r) => r.attention) }));
    expect(strip(ruled)).toEqual(strip(STORED_PLAY_LEFT_TOGETHER));
  });

  it("leaves a play with no final-scene leavers as it is", () => {
    expect(watchedThroughFinalScene(STORED_PLAY_STAYED_A)).toEqual(STORED_PLAY_STAYED_A);
  });

  it("is the same when applied twice", () => {
    expect(watchedThroughFinalScene(ruled)).toEqual(ruled);
  });

  it("does not apply to a clip of one scene, where the first scene is also the last", () => {
    const oneScene: FoldResponse = {
      personas: STORED_PLAY_LEFT_TOGETHER.personas.map((p) => ({
        ...p,
        segment_reactions: [{ attention: 0.3, swipe_predicted: true }],
      })),
    };
    expect(watchedThroughFinalScene(oneScene)).toEqual(oneScene);
  });

  it("with the rule, the three stored plays score 36%, 81% and 80% one at a time and 80% combined", () => {
    const plays = THREE.map(watchedThroughFinalScene);
    expect(plays.map(pageHeadline)).toEqual([36, 81, 80]);
    expect(pageHeadline(combineFoldPlays(plays, STORED_SLOTS))).toBe(80);
  });
});

describe("leavingSecondsOf — what the row keeps of each play", () => {
  it("stores the second each viewer left at, and null for one who stayed", () => {
    const seconds = leavingSecondsOf(STORED_PLAY_LEFT_TOGETHER, STORED_SEGMENTS);
    expect(seconds["fyp-1-tough_crowd-general"]).toBe(3);
    expect(seconds["fyp-4-saver-general"]).toBe(9);
    expect(seconds["loyalist-1-loyalist-general"]).toBeNull();
    expect(Object.keys(seconds)).toHaveLength(10);
  });
});

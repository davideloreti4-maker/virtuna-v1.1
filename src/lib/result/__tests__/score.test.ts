/**
 * The 0–100 score and its breakdown, built from the simulated audience (owner 2026-12-07: "just add
 * the score and breakdown into the simulated audience"). Real rows: `plays-talking` is the first real
 * production run on engine 3.27.0, `plays-split` a 9.5 s file, `early` a row from before plays were kept.
 */
import { describe, expect, it } from "vitest";
import early from "./fixtures/early.json";
import split from "./fixtures/plays-split.json";
import talking from "./fixtures/plays-talking.json";
import { scoreOf } from "../score";
import { videoStateOf } from "../video-model";
import type { ResultRow, VideoModel } from "../types";

function modelOf(fixture: unknown): VideoModel {
  const state = videoStateOf(structuredClone(fixture) as ResultRow);
  if (state.kind !== "result") throw new Error(state.kind);
  return state.model;
}
/** The stored intent index, read straight off the row (not through the page's model). */
const stored = (fixture: unknown, key: string) =>
  Math.round((fixture as { persona_behavioral_aggregate: Record<string, number> }).persona_behavioral_aggregate[key]!);

describe("scoreOf", () => {
  it("breaks the score into six rows: three on watching, three on what viewers do", () => {
    const s = scoreOf(modelOf(talking));
    expect(s.rows.map((r) => r.label)).toEqual(["Hook", "Watch time", "Finish", "Shares", "Saves", "Comments"]);
    expect(s.rows.map((r) => r.group)).toEqual(["watching", "watching", "watching", "actions", "actions", "actions"]);
  });

  it("reads each row off the run: hook at 0:03, watch time as the share of the clip watched, finish, and the stored intents", () => {
    const m = modelOf(talking);
    const byId = Object.fromEntries(scoreOf(m).rows.map((r) => [r.id, r.value]));
    expect(byId.hook).toBe(100); // nobody left in the first 3 seconds
    expect(byId.hold).toBe(Math.round((m.breakdown.avgWatchS.value / m.clipS) * 100));
    expect(byId.hold).toBeGreaterThan(70); // 0:10 of 0:12.7
    expect(byId.finish).toBe(73); // the page's headline
    expect(byId.share).toBe(stored(talking, "share_pct"));
    expect(byId.save).toBe(stored(talking, "save_pct"));
    expect(byId.comment).toBe(stored(talking, "comment_pct"));
  });

  it("is the plain average of its rows, rounded", () => {
    for (const fixture of [talking, split, early]) {
      const s = scoreOf(modelOf(fixture));
      const mean = s.rows.reduce((sum, r) => sum + r.value, 0) / s.rows.length;
      expect(s.value).toBe(Math.round(mean));
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.value).toBeLessThanOrEqual(100);
    }
  });

  it("leaves rewatch out (the noisiest of the four actions over repeat runs)", () => {
    expect(scoreOf(modelOf(talking)).rows.some((r) => r.id === ("rewatch" as string))).toBe(false);
  });

  it("scores on the watching rows alone when the run stored no actions", () => {
    const row = structuredClone(talking) as unknown as ResultRow;
    row.persona_behavioral_aggregate = null;
    const s = scoreOf(modelOf(row));
    expect(s.rows.map((r) => r.id)).toEqual(["hook", "hold", "finish"]);
  });
});

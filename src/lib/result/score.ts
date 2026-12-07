import type { Intent, VideoModel } from "./types";

export type ScoreRowId = "hook" | "hold" | "finish" | "share" | "save" | "comment";

export interface ScoreRow {
  id: ScoreRowId;
  /** Watching rows are read off when viewers leave (the Audience tab); action rows off what they would do (Engagement). */
  group: "watching" | "actions";
  label: string;
  /** 0 to 100, whole. */
  value: number;
}

export interface Score {
  /** 0 to 100, whole: the plain average of `rows`. */
  value: number;
  rows: ScoreRow[];
}

/** Each row's name, in the card's order (the running screen draws the card's empty shape from it). */
export const SCORE_ROW_LABELS: Readonly<Record<ScoreRowId, string>> = {
  hook: "Hook",
  hold: "Watch time",
  finish: "Finish",
  share: "Shares",
  save: "Saves",
  comment: "Comments",
};

/** The three actions that count, in the card's order. Rewatch is left out: over repeat runs of one file
 *  it moved the most (19–42 and 24–45, every choice of three recorded plays, 7 Dec 2026). */
const ACTIONS: ReadonlyArray<Extract<ScoreRowId, Intent["id"]>> = ["share", "save", "comment"];

/**
 * The video's score, 0 to 100, built from the simulated audience only (owner 2026-12-07: "just add the
 * score and breakdown into the simulated audience"). The old craft grader is not used: it gave one
 * clip 29 and 82.
 *
 * Six rows, each 0 to 100: still watching at 0:03 (Hook), the share of the clip watched on average
 * (Watch time), the share who watch to the end (Finish), and the engine's share, save and comment intent
 * indexes. The score is their plain average. Measured over every choice of three recorded plays of two
 * files (7 Dec 2026), that average stayed within 49–59 and 52–63.
 *
 * A clip shorter than 3 seconds has no Hook row; a run that stored no actions is scored on watching alone.
 */
export function scoreOf({ breakdown: b, intents, clipS }: Pick<VideoModel, "breakdown" | "intents" | "clipS">): Score {
  const rows: ScoreRow[] = [];
  const L = SCORE_ROW_LABELS;
  if (b.hook) rows.push({ id: "hook", group: "watching", label: L.hook, value: b.hook.value });
  rows.push({ id: "hold", group: "watching", label: L.hold, value: Math.round(Math.min(1, b.avgWatchS.value / clipS) * 100) });
  rows.push({ id: "finish", group: "watching", label: L.finish, value: b.end.value });
  for (const id of ACTIONS) {
    const intent = intents?.find((i) => i.id === id);
    if (intent) rows.push({ id, group: "actions", label: L[id], value: Math.round(Math.min(100, Math.max(0, intent.value))) });
  }
  return { value: Math.round(rows.reduce((sum, r) => sum + r.value, 0) / rows.length), rows };
}

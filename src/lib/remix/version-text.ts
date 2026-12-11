/**
 * One version of a remix as plain text: the Film it sheet's Copy (remix page polish round 1, item 2, 2026-12-11).
 *
 *   Remix of @tom, version 3
 *
 *   Hook  0:00–0:04
 *   Say: If you catch it, you keep it. Go.
 *   On screen: IF YOU CATCH IT
 *   Shot:
 *   1. Close-up: ...
 *   2. Close-up: ...
 *
 *   The shoot
 *   Setup: ...
 *
 * - The header names the version only when the run wrote more than one (the page shows no switch for one).
 * - Each beat: its name and times, then this version's line ("Say:"; a silent beat has none, its "On screen:" stands),
 *   its on-screen text, its shot ("Shot: ..." on one line; a merged beat's several shots as a numbered list).
 * - "The shoot" only when the version has the card's plan; empty fields are left out everywhere.
 * - A timing that was never read has no beats: the header and the shoot only.
 * - No em dash: the run's own become commas. A caption's line breaks become " / ", so each field is one line.
 *
 * Pure: no React, safe in a browser bundle.
 */
import { timecode } from "@/lib/result/format";
import type { RemixPageBeat, RemixPageModel } from "./page-model";

/** A beat's times, "0:04–0:09" (an en dash: a range). */
export const beatTimes = (beat: { start: number; end: number }) => `${timecode(beat.start)}–${timecode(beat.end)}`;

const present = (line: string | null): line is string => line !== null;

const EM_DASH = /\s*\u2014\s*/gu;
const END_EM_DASHES = /^[\s\u2014]+|[\s\u2014]+$/gu;

/** A value as one plain line: no em dash, its line breaks as " / ", its spaces tidied; null when nothing is left. */
function oneLine(text: string | null): string | null {
  if (!text) return null;
  const parts = text
    .split(/\r?\n/u)
    .map((part) => part.replace(END_EM_DASHES, "").replace(EM_DASH, ", ").replace(/\s+/gu, " "))
    .filter(Boolean);
  return parts.length > 0 ? parts.join(" / ") : null;
}

const field = (name: string, text: string | null): string | null => {
  const value = oneLine(text);
  return value === null ? null : `${name}: ${value}`;
};

/** One shot on its line; several (a merged beat's, one per line) as a numbered list under "Shot:". */
function shotLines(shot: string | null): string[] {
  const shots = (shot ?? "").split(/\r?\n/u).map(oneLine).filter(present);
  if (shots.length === 0) return [];
  if (shots.length === 1) return [`Shot: ${shots[0]}`];
  return ["Shot:", ...shots.map((s, i) => `${i + 1}. ${s}`)];
}

function beatText(beat: RemixPageBeat): string {
  return [
    `${beat.name}  ${beatTimes(beat)}`,
    field("Say", beat.yours),
    field("On screen", beat.yoursOnScreen),
    ...shotLines(beat.shot),
  ]
    .filter(present)
    .join("\n");
}

export function remixVersionText(model: RemixPageModel): string {
  const title = model.source.handle ? `Remix of @${model.source.handle}` : "Remix";
  const header = model.versionCount > 1 ? `${title}, version ${model.version + 1}` : title;
  const plan = model.production;
  const shoot = plan
    ? [field("Setup", plan.setup), field("Shots", plan.shots), field("On screen", plan.onScreenText), field("Edit", plan.edit)].filter(present)
    : [];
  return [header, ...model.beats.map(beatText), shoot.length > 0 ? ["The shoot", ...shoot].join("\n") : null].filter(present).join("\n\n");
}

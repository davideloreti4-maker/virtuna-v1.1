/**
 * The remix page's one model (remix page spec §2, 2026-12-11), built from what a run stores today: the
 * `remix_blueprints` row as `GET /api/remix/blueprint/[id]` answers it, and the run's `remix-card` block.
 *
 * - Beats under 1.5 s are folded (`mergeShortBeats`), their speech cleaned at beat boundaries (`dedupeBeatSpeech`),
 *   and each version's lines joined the same way. A silent side has a null line and its on-screen text; never "".
 * - `frames` and `clips` are keyed by a beat's OWN `index`; a merged beat shows its first member's.
 * - `media` is the original on one clock: the run's beat clips (≤ 4 s from each original beat's start), the scrub
 *   stills wherever no clip covers the time (the logic of `remix-source-viewer.tsx`).
 * - A timing that was never read (`from_fixed_buckets`: an even grid over a likely invented duration) gets no beat
 *   rows and no clips, `timingRead: false`, as both older readers refuse to print it (`remix-beats.tsx`,
 *   `remix-film.ts`). The stills and everything else stay.
 * - Fields Part 2 adds (`card.madeFor`, `card.verdict`, `card.proof.likes`, `blueprint.beats[i].why`,
 *   `script[v][i].swap`) are read defensively: today's rows have none and get null. A card's `madeFor` and
 *   `verdict` belong to its own version (`blueprintVariant`), so another version gets null for both.
 * - `production` is the card's shoot plan ("Film it", task 6 addendum §8), its empty rows left out; like `madeFor`
 *   it describes the card's own version, so another version gets null (the page then lists each beat's shot).
 *
 * Pure, and safe in a browser bundle: no I/O, nothing from `beat-frames.ts` / `beat-clips.ts` (ffmpeg, node:fs).
 */
import type { BeatRole } from "@/lib/engine/remix/blueprint";
import type { RemixCardBlock } from "@/lib/tools/blocks";
import type { BlueprintAnswer } from "./blueprint-answer";
import { lineLookup, mergeShortBeats } from "./merge-beats";
import { changedWords, type DiffToken } from "./word-diff";

/** Mirrors SCRUB_FRAME_COUNT in beat-frames.ts, not imported: that module pulls ffmpeg. Change both together. */
const SCRUB_FRAME_COUNT = 30;
/** Mirrors MAX_CLIP_DURATION_S in beat-clips.ts, not imported: that module pulls node:child_process. */
const MAX_CLIP_DURATION_S = 4;
/** Mirrors MAX_BEAT_FRAMES in beat-frames.ts (the beats the scrub grid's span was taken over), not imported: ffmpeg. */
const MAX_BEAT_FRAMES = 8;

const BEAT_NAMES: Record<BeatRole, string> = { hook: "Hook", setup: "Setup", turn: "Turn", payoff: "Payoff", close: "Close" };

export interface RemixPageBeat {
  name: string;
  start: number;
  end: number;
  /** The original's still at this beat (its first member's frame); null when none was cut. */
  still: string | null;
  /** The original's silent clip from this beat's start (its first member's); null when none was cut. */
  clip: string | null;
  why: string | null;
  /** What they said, cleaned at beat boundaries; null on a silent beat. */
  theirs: string | null;
  theirsOnScreen: string | null;
  /** What you say in this version; null when the version's line is silent. */
  yours: string | null;
  yoursOnScreen: string | null;
  shot: string | null;
  /** [their thing, your thing] when the beat swaps one. */
  swap: readonly [string, string] | null;
  /** Your line is their line, word for word. */
  same: boolean;
  /** Your line's words, `changed` where they differ from theirs; [] when you say nothing. */
  tokens: DiffToken[];
}

export interface RemixVerdict { provenance: "projected"; mode: "end" | "hook"; yours: number; original: number }

/** The card's shoot plan for this version (`production`); a row the card left empty is null. */
export interface RemixShootPlan { setup: string | null; shots: string | null; onScreenText: string | null; edit: string | null }

export interface RemixPageMedia {
  /** The original's length: the one clock the clips and stills play on. */
  durationS: number;
  /** The scrub stills on their time grid, in time order. */
  scrub: { t: number; url: string }[];
  /** One silent clip per original beat that has one, in time order. */
  clips: { start: number; duration: number; url: string }[];
}

export interface RemixPageModel {
  blueprintId: string;
  version: number;
  versionCount: number;
  /** false when the beat timing is the fallback grid, not a read of the video: `beats` and `media.clips` are then []. */
  timingRead: boolean;
  source: { handle: string | null; url: string | null; views: number | null; likes: number | null; cover: string | null };
  /** The whole-video line (`sourceDecode.whyPlain`); null when the run has none, never the longer decode prose. */
  whyPlain: string | null;
  madeFor: string | null;
  beats: RemixPageBeat[];
  verdict: RemixVerdict | null;
  /** The shoot plan; null when the card has none, every row is empty, or the card is another version's. */
  production: RemixShootPlan | null;
  media: RemixPageMedia;
}

/** A field a stored object may carry before our types know it. */
function field(obj: unknown, key: string): unknown {
  return obj !== null && typeof obj === "object" && key in obj ? (obj as Record<string, unknown>)[key] : undefined;
}
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const finite = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** Views the page may print, as the chat's pointer reads them (`shownViews`): a stored 0 is no count. */
const countOf = (v: unknown): number | null => {
  const n = finite(v);
  return n !== null && n > 0 ? n : null;
};
/** "tom" from "@tom": the page writes the @ itself, as the pointer does. */
const handleOf = (v: unknown): string | null => text(text(v)?.replace(/^@+/, ""));

function swapOf(v: unknown): readonly [string, string] | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const [theirs, yours] = [text(v[0]), text(v[1])];
  return theirs && yours ? [theirs, yours] : null;
}

function verdictOf(v: unknown): RemixVerdict | null {
  const mode = field(v, "mode");
  const yours = finite(field(v, "yours"));
  const original = finite(field(v, "original"));
  if (field(v, "provenance") !== "projected" || (mode !== "end" && mode !== "hook") || yours === null || original === null) return null;
  return { provenance: "projected", mode, yours, original };
}

function productionOf(v: unknown): RemixShootPlan | null {
  const plan: RemixShootPlan = {
    setup: text(field(v, "setup")),
    shots: text(field(v, "shots")),
    onScreenText: text(field(v, "onScreenText")),
    edit: text(field(v, "edit")),
  };
  return Object.values(plan).some((row) => row !== null) ? plan : null;
}

/** Sparse `{ index → url }` as `[index, url]`, numeric order (lexical puts "10" before "2"), empty urls dropped. */
function entries(map: Record<number, string>): [number, string][] {
  return Object.entries(map)
    .map(([k, url]): [number, string | null] => [Number(k), text(url)])
    .filter((e): e is [number, string] => Number.isFinite(e[0]) && e[1] !== null)
    .sort((a, b) => a[0] - b[0]);
}

export function buildRemixPageModel(input: {
  blueprintId: string;
  card: RemixCardBlock["props"];
  answer: BlueprintAnswer;
  version?: number;
}): RemixPageModel {
  const { blueprintId, card, answer } = input;
  const originals = answer.blueprint.beats;
  const versionCount = answer.script.length;
  const cardVersion = card.blueprintVariant ?? 0;
  const asked = input.version ?? cardVersion;
  const version = Math.min(Math.max(0, Number.isFinite(asked) ? Math.trunc(asked) : 0), Math.max(0, versionCount - 1));
  const ownVersion = version === cardVersion;
  // `=== true`, as remix-beats.tsx reads it: the jsonb is cast without a parse, and absent means a real read.
  const timingRead = answer.blueprint.from_fixed_buckets !== true;

  const { beats: merged, versions } = mergeShortBeats(originals, answer.script);
  const lines = versions[version] ?? [];
  // The version's own line for an ORIGINAL beat position, paired as `mergeShortBeats` pairs them (by beat index).
  const rawLineAt = lineLookup(originals, answer.script[version] ?? []);

  const beats = !timingRead ? [] : merged.map((m, k): RemixPageBeat => {
    const first = originals[m.members[0]!]!;
    const line = lines[k];
    const theirs = m.spoken;
    const yours = text(line?.spoken);
    const { tokens, same } = changedWords(theirs, yours);
    return {
      name: BEAT_NAMES[m.role],
      start: m.t_start,
      end: m.t_end,
      still: text(answer.frames[first.index]),
      clip: text(answer.clips[first.index]),
      why: m.members.map((i) => text(field(originals[i], "why"))).find((w) => w !== null) ?? null,
      theirs,
      theirsOnScreen: m.on_screen_text,
      yours,
      yoursOnScreen: text(line?.on_screen_text),
      shot: text(line?.shot),
      swap: m.members.map((i) => swapOf(field(rawLineAt(i), "swap"))).find((s) => s !== null) ?? null,
      same,
      tokens,
    };
  });

  // The span `extractBeatFrames` cut the scrub grid over (beat-frames.ts: max of duration_s and the first beats' ends).
  // Rows cut after 2026-12-08 used the scrape's length instead, which the row does not store (Part 2 will persist it).
  const gridSpan = Math.max(finite(answer.blueprint.duration_s) ?? 0, ...originals.slice(0, MAX_BEAT_FRAMES).map((b) => b.t_end), 0);
  const durationS = Math.max(gridSpan, ...originals.map((b) => b.t_end));
  const scrub = entries(answer.scrubFrames).map(([i, url]) => ({ t: ((i + 0.5) * gridSpan) / SCRUB_FRAME_COUNT, url }));
  const clips = !timingRead ? [] : originals
    .flatMap((b) => {
      const url = text(answer.clips[b.index]);
      return url ? [{ start: b.t_start, duration: Math.min(MAX_CLIP_DURATION_S, Math.max(0, b.duration_s)), url }] : [];
    })
    .sort((a, b) => a.start - b.start);

  const proof = card.proof ?? null;
  return {
    blueprintId,
    version,
    versionCount,
    timingRead,
    source: {
      handle: handleOf(proof?.handle),
      url: text(proof?.videoUrl) ?? text(answer.sourceUrl),
      views: countOf(proof?.views),
      likes: finite(field(proof, "likes")),
      cover: scrub[0]?.url ?? text(proof?.coverUrl) ?? text(card.coverUrl),
    },
    whyPlain: text(card.sourceDecode?.whyPlain),
    madeFor: ownVersion ? text(field(card, "madeFor")) : null,
    beats,
    verdict: ownVersion ? verdictOf(field(card, "verdict")) : null,
    production: ownVersion ? productionOf(card.production) : null,
    media: { durationS, scrub, clips },
  };
}

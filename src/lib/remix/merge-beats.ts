import type { BeatRole, BlueprintBeat } from "@/lib/engine/remix/blueprint";
import { dedupeBeatSpeech } from "./beat-text";

/** One beat of one written version, as `remix_blueprints.script[v][i]` stores it. */
export interface ScriptLine { index: number; spoken: string; on_screen_text: string; shot: string; repair?: string }

export interface MergedBeat {
  role: BeatRole;
  t_start: number;
  t_end: number;
  spoken: string | null;
  on_screen_text: string | null;
  visual_event: string;
  /** The original beat indexes folded into this one. */
  members: number[];
}

const join = (parts: readonly (string | null | undefined)[], sep: string): string =>
  parts.map((p) => (p ?? "").trim()).filter(Boolean).join(sep);
const joinDistinct = (parts: readonly (string | null | undefined)[], sep: string): string =>
  [...new Set(parts.map((p) => (p ?? "").trim()).filter(Boolean))].join(sep);

/** Remix page spec §5.3: beats under `minS` seconds fold into a same-role neighbour, else the previous beat. */
export function mergeShortBeats(
  beats: readonly BlueprintBeat[],
  versions: readonly (readonly ScriptLine[])[],
  minS = 1.5,
): { beats: MergedBeat[]; versions: ScriptLine[][] } {
  const groups: number[][] = beats.map((_, i) => [i]);
  const span = (g: number[]) => beats[g[g.length - 1]!]!.t_end - beats[g[0]!]!.t_start;
  const roleOf = (g: number[]) => beats[g[0]!]!.role;
  for (;;) {
    const at = groups.findIndex((g) => span(g) < minS);
    if (at < 0 || groups.length < 2) break;
    const prev = at > 0 ? groups[at - 1]! : null;
    const next = at < groups.length - 1 ? groups[at + 1]! : null;
    const role = roleOf(groups[at]!);
    const intoPrev = prev && (roleOf(prev) === role || !next || roleOf(next) !== role);
    if (intoPrev) {
      groups.splice(at - 1, 2, [...prev!, ...groups[at]!]);
    } else {
      groups.splice(at, 2, [...groups[at]!, ...next!]);
    }
  }
  const spoken = dedupeBeatSpeech(beats.map((b) => b.spoken));
  const merged: MergedBeat[] = groups.map((g) => {
    const longest = [...g].sort((a, b) => (beats[b]!.t_end - beats[b]!.t_start) - (beats[a]!.t_end - beats[a]!.t_start) || a - b)[0]!;
    return {
      role: beats[longest]!.role,
      t_start: beats[g[0]!]!.t_start,
      t_end: beats[g[g.length - 1]!]!.t_end,
      spoken: join(g.map((i) => spoken[i]), " ") || null,
      on_screen_text: joinDistinct(g.map((i) => beats[i]!.on_screen_text), "\n") || null,
      visual_event: join(g.map((i) => beats[i]!.visual_event), "; "),
      members: g,
    };
  });
  const mergedVersions = versions.map((lines) => {
    const lineAt = lineLookup(beats, lines);
    return groups.map((g, index) => {
      const ls = g.map(lineAt);
      return {
        index,
        spoken: join(ls.map((l) => l?.spoken), " "),
        on_screen_text: joinDistinct(ls.map((l) => l?.on_screen_text), "\n"),
        // One line per member: a merged beat's shots are separate set-ups, read as a list, not one sentence.
        shot: join(ls.map((l) => l?.shot), "\n"),
        repair: join(ls.map((l) => l?.repair), " ") || undefined,
      };
    });
  });
  return { beats: merged, versions: mergedVersions };
}

/**
 * A version's line for beat position `i`. The adapt schema does not force one line per beat in beat order, so lines
 * are matched on `ScriptLine.index` === `BlueprintBeat.index`; only when those indexes are not a clean set
 * (duplicates, or an index no beat has) does it fall back to position.
 */
export function lineLookup(beats: readonly BlueprintBeat[], lines: readonly ScriptLine[]): (i: number) => ScriptLine | undefined {
  const beatIndexes = new Set(beats.map((b) => b.index));
  const byIndex = new Map(lines.map((l) => [l.index, l]));
  const clean = beatIndexes.size === beats.length && byIndex.size === lines.length && lines.every((l) => beatIndexes.has(l.index));
  return clean ? (i) => byIndex.get(beats[i]!.index) : (i) => lines[i];
}

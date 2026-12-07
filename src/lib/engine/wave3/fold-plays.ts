/**
 * Several plays of the audience, combined into one (2026-12-06).
 *
 * One play is ten viewers, and six of them carry about 15% of the audience each, so one viewer
 * changing their mind moved "watched to the end" by 15 points: one unchanged file scored 31% to 66%
 * over twelve prod runs. Viewers inside one play also move together: another file scored 7% in the
 * play where five heavy viewers left at once, and 81% and 80% in the two where they stayed.
 *
 * So the audience is played several times and each viewer gets their MIDDLE result. A mean of the
 * plays would score that second file 56%, a number no play produced; the middle scores it 80%.
 *
 * Pure: no model call, no logger. `runFold` (fold.ts) makes the calls and hands the answers here.
 */
import type { FoldResponse } from "./fold-prompts";
import type { PersonaSlot } from "./persona-registry";
import type { SegmentGrid } from "../types";

type FoldViewer = FoldResponse["personas"][number];

/** One play of the audience: the same request, its own seed. */
export interface FoldPlay {
  seed: number;
  temperature: number;
}

/** The scene a viewer leaves in: the first one that predicts a swipe. Null when they stay. */
export function leftScene(viewer: FoldViewer): number | null {
  const first = viewer.segment_reactions.findIndex((r) => r.swipe_predicted);
  return first < 0 ? null : first;
}

/**
 * A viewer who is still watching when the LAST scene starts has watched to the end (owner ruling
 * 2026-12-06). Their swipe in that scene is taken off; nothing else in the answer changes.
 *
 * Everyone scrolls on when a video ends, so "swiped in the last scene" does not tell leaving early
 * from watching it out, and the model marked it in some plays and not in others. Measured on thirty
 * plays of one 9.5 s file with a half-second final scene: it scored 2% to 81% with those swipes
 * counted as leaving; with this rule and three plays, 65% to 81%.
 *
 * The last scene is about a sixth of a clip (median 17% over the 19 prod audiences of the 120 days to
 * 2026-12-06, 38% at most), so this also forgives a real exit in that stretch. A clip of ONE scene is
 * left alone: its first scene is its last, and the rule would keep every viewer.
 */
export function watchedThroughFinalScene(fold: FoldResponse): FoldResponse {
  return {
    ...fold,
    personas: fold.personas.map((viewer) => {
      const last = viewer.segment_reactions.length - 1;
      if (last < 1 || leftScene(viewer) !== last) return viewer;
      return { ...viewer, segment_reactions: viewer.segment_reactions.map((r) => ({ ...r, swipe_predicted: false })) };
    }),
  };
}

/** Sorts a viewer who stayed after every viewer who left. */
const STAYED = Number.MAX_SAFE_INTEGER;

/** The middle of a list of numbers; with an even count, halfway between the two middle ones. */
function middle(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
}

/**
 * One audience from several plays of the same viewers.
 *
 * For each asked viewer, over the plays that answered for them:
 *  - the leaving scene is the middle one, a viewer who stayed counting as the latest. With an even
 *    count there is no middle and the EARLIER of the two is taken, so a lost play can make the
 *    result more careful and never kinder;
 *  - the second they scrolled past comes from that same play;
 *  - attention per scene and each intent are the middle value.
 *
 * Viewers come back in the order they were asked for. A viewer no play answered for is left out;
 * `runFold` holds the result to its floor of six. One play comes back as it is.
 */
export function combineFoldPlays(plays: FoldResponse[], slots: PersonaSlot[]): FoldResponse {
  if (plays.length === 1) return plays[0]!;

  const personas: FoldViewer[] = [];
  for (const slot of slots) {
    const entries = plays.flatMap((play) => play.personas.find((p) => p.persona_id === slot.persona_id) ?? []);
    if (entries.length === 0) continue;

    const byLeaving = entries
      .map((viewer, order) => ({ viewer, order, at: leftScene(viewer) ?? STAYED }))
      .sort((a, b) => a.at - b.at || a.order - b.order);
    const mid = byLeaving[Math.floor((byLeaving.length - 1) / 2)]!.viewer;
    const left = leftScene(mid);
    const over = (pick: (viewer: FoldViewer) => number) => middle(entries.map(pick));

    personas.push({
      archetype: mid.archetype,
      persona_id: mid.persona_id,
      watch_through_pct: over((v) => v.watch_through_pct),
      share_intent: over((v) => v.share_intent),
      comment_intent: over((v) => v.comment_intent),
      save_intent: over((v) => v.save_intent),
      rewatch_intent: over((v) => v.rewatch_intent),
      scroll_past_second: mid.scroll_past_second,
      segment_reactions: mid.segment_reactions.map((_, scene) => ({
        attention: middle(entries.flatMap((v) => v.segment_reactions[scene]?.attention ?? [])),
        swipe_predicted: left !== null && scene >= left,
      })),
      ...groupOf(entries),
    });
  }
  return { personas };
}

/**
 * The viewer as a group of 100 over several plays (2026-12-07): each count is the middle of the plays
 * that gave a group answer, point by point, and so is each action count. When no play's list goes up,
 * neither does their middle. Nothing when no play answered.
 */
function groupOf(entries: FoldViewer[]): Pick<FoldViewer, "still_watching_early" | "still_watching" | "per_100"> {
  const grouped = entries.filter((v) => v.still_watching_early && v.still_watching);
  const acted = entries.flatMap((v) => v.per_100 ?? []);
  const pointwise = (lists: number[][]) => lists[0]!.map((_, i) => middle(lists.map((l) => l[i]!)));
  return {
    ...(grouped.length > 0
      ? {
          still_watching_early: pointwise(grouped.map((v) => v.still_watching_early!)),
          still_watching: pointwise(grouped.map((v) => v.still_watching!)),
        }
      : {}),
    ...(acted.length > 0
      ? {
          per_100: {
            likes: middle(acted.map((a) => a.likes)),
            comments: middle(acted.map((a) => a.comments)),
            shares: middle(acted.map((a) => a.shares)),
            saves: middle(acted.map((a) => a.saves)),
            follows: middle(acted.map((a) => a.follows)),
          },
        }
      : {}),
  };
}

/**
 * What the row keeps of one play: the second each viewer left at (the start of their leaving scene,
 * as `swipe_predicted_at` is stored), null for a viewer who stayed. Enough to work out how far the
 * plays disagree on every number the result page shows.
 */
export function leavingSecondsOf(fold: FoldResponse, segments: SegmentGrid[]): Record<string, number | null> {
  const seconds: Record<string, number | null> = {};
  for (const viewer of fold.personas) {
    const scene = leftScene(viewer);
    seconds[viewer.persona_id] = scene === null ? null : (segments[scene]?.t_start ?? null);
  }
  return seconds;
}

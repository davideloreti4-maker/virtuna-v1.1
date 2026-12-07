import { timecode } from "./format";
import type { Audience, Verdict, VerdictKind } from "./types";

/** Everyone gone by the end of the named scene, as a plain fraction. */
const part = (lostPct: number) =>
  lostPct >= 72 ? "Most" : lostPct >= 58 ? "Two thirds" : lostPct >= 42 ? "Half" : "A third";

/**
 * The page's one sentence, counted in viewers (owner ruling 2026-11-19). One heavy viewer is about
 * 15 points, so a percent threshold would flip on a 2% viewer; a count does not.
 *
 *  - Two or more heavy viewers leave in one scene: the sentence names that scene, the one that
 *    loses the most, the earlier on a tie. "A third leave by 0:03." The fraction is everyone gone
 *    by the END of that scene, so it reads like the rows ("Left by 0:03").
 *  - Otherwise, two or more heavy viewers leave over the clip: "They leave bit by bit."
 *  - Otherwise: "Most watch to the end.", or "They watch to the end." when nobody leaves.
 *
 * No cut and no projected gain follow from this data, so the sentence promises none.
 */
export function verdictOf(audience: Audience): Verdict {
  if (audience.grouped) return cohortVerdictOf(audience);
  const { scenes, viewers, points } = audience;
  const after = (k: number) => points[k + 1]![1];
  const loss = scenes.map((_, k) => points[k]![1] - after(k));
  const heavyOut = scenes.map((_, k) => viewers.filter((v) => v.heavy && v.leftScene === k).length);
  const heavyGone = heavyOut.reduce((sum, n) => sum + n, 0);

  let named = -1;
  heavyOut.forEach((count, k) => {
    if (count >= 2 && (named < 0 || loss[k]! > loss[named]! + 0.01)) named = k;
  });

  if (named < 0) {
    if (heavyGone >= 2) return { kind: "leak", sentence: "They leave bit by bit.", scene: null };
    const everyone = heavyGone === 0 && after(scenes.length - 1) >= 99.5;
    return { kind: "holds", sentence: everyone ? "They watch to the end." : "Most watch to the end.", scene: null };
  }
  return namedVerdict(audience, named);
}

/**
 * A scene has to lose this much of a cohort audience to be named. It is the share one heavy viewer
 * carried, the step the count rule above names a scene on.
 */
const COHORT_NAMED_LOSS = 15;

/**
 * The sentence for an audience of cohorts (engine 3.29.0): there are no single viewers to count, the
 * line is 1,000 people. The scene that loses the most is named when it loses 15 points or more (the
 * earlier on a tie). Otherwise the line thins evenly: "Most watch to the end." while half or more
 * are there at the end, "They leave bit by bit." under that.
 */
function cohortVerdictOf(audience: Audience): Verdict {
  const { scenes, points } = audience;
  const loss = scenes.map((_, k) => points[k]![1] - points[k + 1]![1]);
  let named = -1;
  loss.forEach((lost, k) => {
    if (lost >= COHORT_NAMED_LOSS && (named < 0 || lost > loss[named]! + 0.01)) named = k;
  });
  if (named >= 0) return namedVerdict(audience, named);
  return points[points.length - 1]![1] >= 50
    ? { kind: "holds", sentence: "Most watch to the end.", scene: null }
    : { kind: "leak", sentence: "They leave bit by bit.", scene: null };
}

/** The sentence that names scene `named`: everyone gone by its end, as a plain fraction. */
function namedVerdict({ scenes, points }: Audience, named: number): Verdict {
  const after = (k: number) => points[k + 1]![1];
  const { t0, t1 } = scenes[named]!;
  const who = part(Math.round(100 - after(named)));
  const kind: VerdictKind =
    named === 0 ? "opening" : named === scenes.length - 1 ? "ending" : t0 <= 3 ? "early" : "middle";
  const seconds = Math.round(t1);
  const sentence =
    named === 0
      ? seconds <= 1
        ? `${who} leave in the first second.`
        : `${who} leave in the first ${seconds} seconds.`
      : `${who} leave by ${timecode(t1)}.`;
  return { kind, sentence, scene: named };
}

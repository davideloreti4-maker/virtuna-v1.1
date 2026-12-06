import { avgWatchSeconds } from "./avg-watch";
import { OPENING_S } from "./count";
import { watchingAt } from "./curve";
import type { Audience, Breakdown, Margin, Stop } from "./types";

/**
 * The lowest and highest of a number over the plays, with the shown value counted in: the shown
 * audience is each viewer's middle result, which no single play has to match. Null without two plays:
 * one play says nothing about how far the next would land.
 */
function marginOf(value: number, plays: readonly number[]): Margin | null {
  if (plays.length < 2) return null;
  return { low: Math.min(value, ...plays), high: Math.max(value, ...plays) };
}

/** The scene that loses the most of an audience: its index and the share lost. Null when nobody leaves. */
function biggestLoss(audience: Audience): { scene: number; lost: number } | null {
  let scene = -1;
  let lost = 0;
  audience.scenes.forEach((_, k) => {
    const here = audience.points[k]![1] - audience.points[k + 1]![1];
    // Strictly more: the earlier scene keeps a tie. The 0.01 is the same slack `verdictOf` gives rounding.
    if (here > lost + 0.01) {
      scene = k;
      lost = here;
    }
  });
  return scene < 0 ? null : { scene, lost };
}

/**
 * The score's breakdown (owner 2026-12-06): where the still-watching line stands after the hook,
 * halfway and at the end, how long the audience watches on average, and the scene that loses the most.
 *
 * `plays` are the run's kept plays as audiences (`playAudiencesOf`). Each number's margin is how far
 * it lies apart over them; a row with fewer than two has no margin, and says so by `plays`.
 */
export function breakdownOf(audience: Audience, plays: readonly Audience[]): Breakdown {
  const stop = (at: (a: Audience) => number): Stop => {
    const value = Math.round(at(audience));
    return { value, margin: marginOf(value, plays.map((p) => Math.round(at(p)))) };
  };
  const { clipS } = audience;
  const middleS = clipS / 2;
  const avg = avgWatchSeconds(audience);
  const most = biggestLoss(audience);
  const scene = most && audience.scenes[most.scene]!;

  return {
    plays: plays.length,
    hook: clipS >= OPENING_S ? stop((a) => watchingAt(a.points, OPENING_S)) : null,
    hookS: OPENING_S,
    middle: stop((a) => watchingAt(a.points, middleS)),
    middleS,
    end: stop((a) => a.points[a.points.length - 1]![1]),
    avgWatchS: { value: avg, margin: marginOf(avg, plays.map(avgWatchSeconds)) },
    mostLeave:
      most && scene
        ? {
            t0: scene.t0,
            t1: scene.t1,
            lost: Math.round(most.lost),
            agree: plays.length < 2 ? null : plays.filter((p) => biggestLoss(p)?.scene === most.scene).length,
          }
        : null,
  };
}

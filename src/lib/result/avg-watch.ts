import type { Audience } from "./types";

/**
 * How long the simulated audience watches on average, in seconds: the area under the
 * still-watching line (`audience.line`). Between two of its points the loss is spread evenly,
 * because the engine does not say when in between a viewer leaves.
 *
 * The older helper (`watchStatsOf`) counts every leaver at the START of their scene and reads low.
 */
export function avgWatchSeconds(audience: Audience): number {
  const { line } = audience;
  let area = 0;
  for (let i = 1; i < line.length; i++) {
    const [t0, v0] = line[i - 1]!;
    const [t1, v1] = line[i]!;
    area += ((v0 + v1) / 2) * (t1 - t0);
  }
  return area / 100;
}

import { ARCHETYPES } from "@/lib/engine/wave3/persona-registry";
import { HEAVY_PCT, watchingAt } from "./curve";
import { groupName, timecode } from "./format";
import type { Audience, GroupRow, GroupStatus, Verdict, Viewer } from "./types";

/** A group of people has "left" once its share still watching is under this part. */
const MOST_GONE = 0.5;

/**
 * The ten viewer groups at the playhead, in the app's fixed order. Everything is counted by
 * weight, like the number: a group is as large as the weight its viewers carry.
 *
 * A single viewer is gone once the playhead passes the END of the scene they leave in, all at once:
 * the engine does not say when inside the scene.
 *
 * A viewer with a cohort (engine 3.29.0) is 100 people who thin out along their own line: the group
 * is lit by the share of them still watching, and it has left once most of them are gone (`most`).
 * Its `leftBy` is the first time on its line under half, whether or not the playhead is there yet.
 */
export function groupsAt(audience: Audience, verdict: Verdict, t: number): GroupRow[] {
  const endOf = (scene: number) => audience.scenes[scene]!.t1;
  const stays = (v: Viewer) => v.leftScene == null || t < endOf(v.leftScene);
  const shareAt = (v: Viewer, at: number) => (v.cohort ? watchingAt(v.line, at) / 100 : stays(v) ? 1 : 0);
  const named = verdict.scene == null ? null : audience.scenes[verdict.scene]!;
  return ARCHETYPES.map((group) => {
    const viewers = audience.viewers.filter((v) => v.group === group);
    const weight = viewers.reduce((sum, v) => sum + v.weight, 0);
    // A group can carry no weight at all (its slot is missing from the run's weights). It still
    // has viewers, so its state is counted in viewers instead.
    const partOf = (at: number) =>
      weight > 0
        ? viewers.reduce((sum, v) => sum + v.weight * shareAt(v, at), 0) / weight
        : viewers.length > 0
          ? viewers.reduce((sum, v) => sum + shareAt(v, at), 0) / viewers.length
          : 0;
    const lit = partOf(t);
    const base = {
      group,
      name: groupName(group),
      present: viewers.length > 0,
      weight,
      heavy: viewers.some((v) => v.weight >= HEAVY_PCT),
      lit,
    };

    if (viewers.length > 0 && viewers.every((v) => v.cohort)) {
      const times = [...new Set(viewers.flatMap((v) => v.line.map(([at]) => at)))].sort((a, b) => a - b);
      const leftBy = times.find((at) => partOf(at) < MOST_GONE) ?? null;
      return {
        ...base,
        status: (lit < MOST_GONE ? "left" : "watching") as GroupStatus,
        leftBy,
        named: named != null && leftBy != null && leftBy > named.t0 && leftBy <= named.t1,
        most: true,
      };
    }

    const status: GroupStatus =
      viewers.length === 0 ? "absent" : lit >= 0.999 ? "watching" : lit <= 0.001 ? "left" : "leaving";
    const everyoneLeaves = viewers.length > 0 && viewers.every((v) => v.leftScene != null);
    return {
      ...base,
      status,
      leftBy: everyoneLeaves ? Math.max(...viewers.map((v) => endOf(v.leftScene!))) : null,
      named: verdict.scene != null && viewers.length > 0 && viewers.every((v) => v.leftScene === verdict.scene),
      most: false,
    };
  });
}

/** The rows under their headings: who leaves (earliest first), who stays, who is not in the run. */
export function groupSections(rows: GroupRow[]): { left: GroupRow[]; stayed: GroupRow[]; absent: GroupRow[] } {
  const present = rows.filter((r) => r.present);
  return {
    // Array.prototype.sort is stable: groups that leave at the same time keep the app's order.
    left: present.filter((r) => r.leftBy != null).sort((a, b) => a.leftBy! - b.leftBy!),
    stayed: present.filter((r) => r.leftBy == null),
    absent: rows.filter((r) => !r.present),
  };
}

/** The words at the end of a row. No percentages and no head counts. */
export function groupWord(row: GroupRow, t: number, clipS: number): string {
  if (!row.present) return "Not in this run";
  if (row.status === "left") return `${row.most ? "Most left" : "Left"} by ${timecode(row.leftBy ?? t)}`;
  // A group with several viewers of whom only some are gone.
  if (row.status === "leaving") return "Some left";
  return t >= clipS ? "To the end" : "Watching";
}

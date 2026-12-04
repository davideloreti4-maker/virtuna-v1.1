import { archetypeDisplayName } from "@/lib/audience/archetype-names";
import { GROUP_NAME } from "./group-names";

/** Seconds as `m:ss`, rounded to the whole second. */
export function timecode(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * A viewer group's name as the new look writes it ("Fast scrollers"). Any slug: one outside the ten (stored rows
 * with such slugs exist, #282) keeps the old fallback, the slug title-cased, in sentence case.
 */
export function groupName(group: string): string {
  if (Object.prototype.hasOwnProperty.call(GROUP_NAME, group)) return GROUP_NAME[group as keyof typeof GROUP_NAME];
  return archetypeDisplayName(group)
    .split(" ")
    .map((word, i) => (i === 0 ? word : word.toLowerCase()))
    .join(" ");
}

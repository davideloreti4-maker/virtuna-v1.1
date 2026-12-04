import { SAMPLE, type Group } from "../sample";

/*
 * What the platform's panels share: the example account read the way the panels show it, and the prototype's small
 * helpers (s5.js: timecodes, counts, its seeded random numbers), plus dots drawn as SVG paths.
 */

export const NAME = SAMPLE.creator.name.split(" ")[0] ?? SAMPLE.creator.name;
export const CLIP = SAMPLE.clipSeconds;
/** How many of the 1,000 watch to the end (460). */
export const END = Math.round((SAMPLE.curve.at(-1) ?? 0) * 1000);
/** The ten groups by share, largest first (a stable sort: the prototype's panel order). */
export const BY_SHARE: readonly Group[] = [...SAMPLE.groups].sort((a, b) => b.share - a.share);
/** The first second whole groups are gone by (0:03). */
export const FIRST_GONE = Math.min(...BY_SHARE.flatMap((g) => (g.goneBy === null ? [] : [g.goneBy])));

export const tc = (t: number) => `0:${String(Math.floor(Math.max(0, Math.min(CLIP, t)))).padStart(2, "0")}`;
export const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** A count as a word ("four"), as the panels' sentences say it. */
export const countWord = (n: number) => NUMBER_WORDS[n] ?? String(n);
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "A, B, C and D". */
export const listOf = (names: readonly string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The prototype's seeded random numbers (s5.js `rnd`), so a shuffled picture is the same picture every time. */
export function rnd(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** One zero-length line per dot: with round caps each draws a circle, so a few paths hold a thousand dots. */
export const dotsPath = (cells: readonly (readonly [number, number])[]) => cells.map(([x, y]) => `M${x} ${y}h0`).join("");

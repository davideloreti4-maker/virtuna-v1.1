/**
 * compare-model.ts — Compare (spec 2026-12-05-audience-overview, 3.4): two sides, each an audience of the
 * creator's own that has groups or viewers in general; the rows by the size of their gap; the headline; the
 * bars' scale. Pure (`__tests__/purity.test.ts`).
 *
 * Every percent is the ring's own count (`groupsOf` / `groupsOfPersonas`), as on the audience's page and the
 * overview. A group only one side has shows a dash and sorts after every shared row.
 */
import type { Audience } from "@/lib/audience/audience-types";
import { GENERAL_BASELINE_SIGNATURE } from "@/lib/audience/general-baseline-signature";
import { ARCHETYPES, type Archetype } from "@/lib/engine/wave3/persona-registry";
import { groupsOf, groupsOfPersonas, initialOf, interestsOf, ownAudiences, summaryOf, switcherChoicesOf, type AccountRef, type Face, type PageGroup } from "./audience-model";
import { firstSentence } from "@/lib/thread-next/first-sentence";
import { AUDIENCE_STRINGS } from "./audience-words";
import type { Invite } from "./overview-model";

export const GENERAL_SIDE = "general";
export const COMPARE_HREF = "/audience/compare";

/** The smallest gap, in points, the headline names; under it the headline says how close the groups are. */
export const HEADLINE_GAP_MIN = 5;

export interface SideRead {
  /** The summary's first sentence as written; viewers in general: their own line. */
  sentence: string | null;
  works: string | null;
  flat: string | null;
  interests: string[];
}
export interface SharedInterests {
  both: string[];
  onlyA: string[];
  onlyB: string[];
}

export interface CompareSide {
  id: string;
  name: string;
  line: string;
  face: Face;
  groups: PageGroup[];
  /** An audience has a page; viewers in general have none. */
  hasPage: boolean;
  read: SideRead;
}
export interface Words {
  text: string;
  /** The read's one-liner (drawn in quotes); else how they judge a video. */
  quoted: boolean;
}
export interface CompareRow {
  group: Archetype;
  name: string;
  a: number | null;
  b: number | null;
  /** a − b in points; null when a side lacks the group. */
  gap: number | null;
  aWords: Words | null;
  bWords: Words | null;
}
export interface Comparison {
  rows: CompareRow[];
  biggest: CompareRow | null;
  scale: number;
  /** The largest gap, in points, of the rows both sides have; 0 when none. */
  spread: number;
}
export interface Pair {
  a: string;
  b: string;
}
export type CompareParams = { a?: string | string[]; b?: string | string[] };
export type CompareRead =
  | { kind: "redirect"; to: string }
  | { kind: "failed" }
  | { kind: "compare"; sides: CompareSide[]; pair: Pair; invite: Invite };

const S = AUDIENCE_STRINGS;
const RING_ORDER: ReadonlyMap<string, number> = new Map(ARCHETYPES.map((group, i) => [group, i]));

export const compareHref = ({ a, b }: Pair): string => `${COMPARE_HREF}?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`;

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

/** An audience's read for Compare. */
function readOfAudience(a: Audience): SideRead {
  const summary = summaryOf(a);
  return {
    sentence: summary === null ? null : (firstSentence(summary) ?? summary),
    works: text(a.signature?.audience?.what_resonates),
    flat: text(a.signature?.audience?.what_falls_flat),
    interests: interestsOf(a.signature?.audience?.interest_tags),
  };
}

/** Viewers in general: what Attila simulates without an audience. */
export function generalSide(): CompareSide {
  return {
    id: GENERAL_SIDE,
    name: S.viewersInGeneral,
    line: S.viewersInGeneralLine,
    face: { initial: initialOf(S.viewersInGeneral), picture: null, platform: null },
    groups: groupsOfPersonas(GENERAL_BASELINE_SIGNATURE.audience.personas).groups,
    hasPage: false,
    read: {
      sentence: S.viewersInGeneralLine,
      works: text(GENERAL_BASELINE_SIGNATURE.audience.what_resonates),
      flat: text(GENERAL_BASELINE_SIGNATURE.audience.what_falls_flat),
      interests: interestsOf(GENERAL_BASELINE_SIGNATURE.audience.interest_tags),
    },
  };
}

/** The audiences of the creator's own that have groups, in the overview's order, then viewers in general. */
export function sidesOf(audiences: readonly Audience[], accounts: readonly AccountRef[], defaultId: string | null): CompareSide[] {
  const byId = new Map(ownAudiences(audiences).map((a) => [a.id, a]));
  const mine = switcherChoicesOf(audiences, accounts, defaultId)
    .map((c): CompareSide => ({ id: c.id, name: c.name, line: c.line, face: c.face, groups: groupsOf(byId.get(c.id)!).groups, hasPage: true, read: readOfAudience(byId.get(c.id)!) }))
    .filter((s) => s.groups.length > 0);
  return [...mine, generalSide()];
}

/** One parameter as an id: a single value, lower case (ids are stored in lower case); a repeated one is none. */
const one = (value: string | string[] | undefined): string | null => (typeof value === "string" ? value.toLowerCase() : null);

/**
 * The two sides an address asks for, or the defaults (spec 3.4): `a` the audience new chats use, else the
 * first; `b` the first other side (the next audience, else viewers in general). Null with no audience that has
 * groups.
 */
export function resolveCompare(params: CompareParams, sides: readonly CompareSide[], defaultId: string | null): Pair | null {
  const mine = sides.filter((s) => s.id !== GENERAL_SIDE);
  if (mine.length === 0) return null;
  const known = (id: string | null) => (id !== null && sides.some((s) => s.id === id) ? id : null);
  const a = known(one(params.a)) ?? (mine.find((s) => s.id === defaultId) ?? mine[0]!).id;
  const asked = known(one(params.b));
  const b = asked !== null && asked !== a ? asked : sides.find((s) => s.id !== a)!.id;
  return { a, b };
}

const wordsOf = (g: PageGroup | undefined): Words | null => {
  if (!g) return null;
  if (g.line !== null) return { text: g.line, quoted: true };
  return g.judge !== null ? { text: g.judge, quoted: false } : null;
};

export function compareOf(a: CompareSide, b: CompareSide): Comparison {
  const left = new Map(a.groups.map((g) => [g.group, g]));
  const right = new Map(b.groups.map((g) => [g.group, g]));
  const rows: CompareRow[] = [];
  for (const group of ARCHETYPES) {
    const x = left.get(group);
    const y = right.get(group);
    if (!x && !y) continue;
    const ap = x?.percent ?? null;
    const bp = y?.percent ?? null;
    rows.push({ group, name: (x ?? y)!.name, a: ap, b: bp, gap: ap !== null && bp !== null ? ap - bp : null, aWords: wordsOf(x), bWords: wordsOf(y) });
  }
  rows.sort((r, s) => {
    if ((r.gap === null) !== (s.gap === null)) return r.gap === null ? 1 : -1;
    const by = Math.abs(s.gap ?? 0) - Math.abs(r.gap ?? 0);
    return by !== 0 ? by : RING_ORDER.get(r.group)! - RING_ORDER.get(s.group)!;
  });
  const first = rows[0];
  const spread = first && first.gap !== null ? Math.abs(first.gap) : 0;
  const biggest = first && first.gap !== null && Math.abs(first.gap) >= HEADLINE_GAP_MIN ? first : null;
  const scale = Math.max(1, ...rows.flatMap((r) => [r.a ?? 0, r.b ?? 0]));
  return { rows, biggest, scale, spread };
}

/** A pick on one side: the other side's audience swaps the two (spec 3.4). */
export function swapPick(pair: Pair, side: "a" | "b", id: string): Pair {
  const other = side === "a" ? pair.b : pair.a;
  if (id === other) return { a: pair.b, b: pair.a };
  return side === "a" ? { a: id, b: pair.b } : { a: pair.a, b: id };
}

/** Interests both sides have, then each side's own, in each side's order; compared without case. */
export function sharedInterests(a: SideRead, b: SideRead): SharedInterests {
  const inB = new Set(b.interests.map((i) => i.toLowerCase()));
  const inA = new Set(a.interests.map((i) => i.toLowerCase()));
  return {
    both: a.interests.filter((i) => inB.has(i.toLowerCase())),
    onlyA: a.interests.filter((i) => !inB.has(i.toLowerCase())),
    onlyB: b.interests.filter((i) => !inA.has(i.toLowerCase())),
  };
}

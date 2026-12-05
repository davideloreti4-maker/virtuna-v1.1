/**
 * overview-model.ts — `/audience`'s overview (spec 2026-12-05-audience-overview, 3.2 and 3.3): one card per
 * audience of the creator's own, in the switcher's order, each saying what stands out against general viewers.
 *
 * Pure (`__tests__/purity.test.ts`). A percent is the one the audience's page shows: the ring's own count
 * (`groupsOf`), `round(count / 10)`. General viewers' percents are their baseline put through the same function.
 * Gaps are in percentage points, never a ratio (2% against 5% is not a large difference).
 */
import type { Audience } from "@/lib/audience/audience-types";
import { GENERAL_BASELINE_SIGNATURE } from "@/lib/audience/general-baseline-signature";
import { ARCHETYPES, type Archetype } from "@/lib/engine/wave3/persona-registry";
import { groupsOf, groupsOfPersonas, ownAudiences, switcherChoicesOf, type AccountRef, type Face } from "./audience-model";

/** The smallest gap, in points, a card names (measured on prod 2026-12-05: every audience with groups shows a line). */
export const STANDOUT_MIN = 5;

export interface GroupPercent {
  group: Archetype;
  name: string;
  percent: number;
}
export interface Standout {
  group: Archetype;
  name: string;
  mine: number;
  general: number;
}
export type Standouts = { kind: "none" } | { kind: "close" } | { kind: "gaps"; more: Standout | null; fewer: Standout | null };
export interface OverviewCard {
  id: string;
  name: string;
  line: string;
  face: Face;
  isDefault: boolean;
  /** The groups the mini ring draws, largest first; empty for an audience with no groups. */
  arcs: GroupPercent[];
  standouts: Standouts;
}
export type Invite = "creator" | "new";
export interface AudienceOverview {
  cards: OverviewCard[];
  invite: Invite;
  canCompare: boolean;
}
export type OverviewRead = { kind: "failed" } | { kind: "none" } | { kind: "overview"; overview: AudienceOverview };

const RING_ORDER: ReadonlyMap<string, number> = new Map(ARCHETYPES.map((group, i) => [group, i]));

/** General viewers' percent per group. */
export const GENERAL_PERCENTS: ReadonlyMap<Archetype, number> = new Map(
  groupsOfPersonas(GENERAL_BASELINE_SIGNATURE.audience.personas).groups.map((g) => [g.group, g.percent]),
);

const gapOf = (s: Standout) => s.mine - s.general;
const sooner = (x: Standout, y: Standout) => RING_ORDER.get(x.group)! < RING_ORDER.get(y.group)!;

/** The largest gap above general viewers and the largest below, each from `STANDOUT_MIN` points. */
export function standoutsOf(groups: readonly GroupPercent[]): Standouts {
  if (groups.length === 0) return { kind: "none" };
  let more: Standout | null = null;
  let fewer: Standout | null = null;
  for (const g of groups) {
    const general = GENERAL_PERCENTS.get(g.group);
    if (general === undefined) continue;
    const s: Standout = { group: g.group, name: g.name, mine: g.percent, general };
    const gap = gapOf(s);
    if (gap >= STANDOUT_MIN && (more === null || gap > gapOf(more) || (gap === gapOf(more) && sooner(s, more)))) more = s;
    if (gap <= -STANDOUT_MIN && (fewer === null || gap < gapOf(fewer) || (gap === gapOf(fewer) && sooner(s, fewer)))) fewer = s;
  }
  return more === null && fewer === null ? { kind: "close" } : { kind: "gaps", more, fewer };
}

/** The invitation card's kind: one audience asks for another creator's; any other count, a new audience. */
export function inviteOf(count: number): Invite {
  return count === 1 ? "creator" : "new";
}

export function overviewOf(audiences: readonly Audience[], accounts: readonly AccountRef[], defaultId: string | null): AudienceOverview {
  const byId = new Map(ownAudiences(audiences).map((a) => [a.id, a]));
  const cards = switcherChoicesOf(audiences, accounts, defaultId).map((choice): OverviewCard => {
    const arcs = groupsOf(byId.get(choice.id)!).groups.map(({ group, name, percent }) => ({ group, name, percent }));
    return { id: choice.id, name: choice.name, line: choice.line, face: choice.face, isDefault: choice.selected, arcs, standouts: standoutsOf(arcs) };
  });
  return { cards, invite: inviteOf(cards.length), canCompare: cards.some((c) => c.arcs.length > 0) };
}

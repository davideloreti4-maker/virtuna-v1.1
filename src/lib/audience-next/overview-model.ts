/**
 * overview-model.ts — `/audience`'s overview (spec 2026-12-06-audience-insight-first, section 5): one card
 * per audience of the creator's own, in the switcher's order, each with Attila's read in words: the summary as
 * written, its first interests, how long ago it was read. A card with groups and no summary names its two
 * largest groups. Pure (`__tests__/purity.test.ts`); the clock is given (`now`).
 */
import type { Audience } from "@/lib/audience/audience-types";
import {
  groupsOf, identityOf, interestsOf, ownAudiences, readDaysOf, summaryOf, switcherChoicesOf, type AccountRef, type Face,
} from "./audience-model";
import { factsLine, mostly, readAgo } from "./audience-words";

/** Interests a card shows (one line). */
export const CARD_INTERESTS = 3;

export interface OverviewCard {
  id: string;
  name: string;
  /** "TikTok", "Another creator · TikTok", "Described by you"; "" when nothing is known. */
  line: string;
  face: Face;
  isDefault: boolean;
  /** "Read 4 months ago"; null with no read date. */
  read: string | null;
  /** The read's summary as written; null when it has none. */
  summary: string | null;
  /** The first `CARD_INTERESTS` interests, as words. */
  interests: string[];
  /** Groups and no summary: "Mostly silent viewers and commenters"; else null. */
  fallback: string | null;
  hasGroups: boolean;
}
export type Invite = "creator" | "new";
export interface AudienceOverview {
  cards: OverviewCard[];
  invite: Invite;
  canCompare: boolean;
}
export type OverviewRead = { kind: "failed" } | { kind: "none" } | { kind: "overview"; overview: AudienceOverview };

/** The invitation card's kind: one audience asks for another creator's; any other count, a new audience. */
export function inviteOf(count: number): Invite {
  return count === 1 ? "creator" : "new";
}

export function overviewOf(
  audiences: readonly Audience[],
  accounts: readonly AccountRef[],
  defaultId: string | null,
  now: Date,
): AudienceOverview {
  const byId = new Map(ownAudiences(audiences).map((a) => [a.id, a]));
  const cards = switcherChoicesOf(audiences, accounts, defaultId).map((choice): OverviewCard => {
    const a = byId.get(choice.id)!;
    const { kind, platform } = identityOf(a, accounts, audiences);
    const { groups } = groupsOf(a);
    const days = readDaysOf(a, now);
    const summary = summaryOf(a);
    return {
      id: choice.id,
      name: choice.name,
      line: factsLine(kind, platform, null),
      face: choice.face,
      isDefault: choice.selected,
      read: days === null ? null : readAgo(days),
      summary,
      interests: interestsOf(a.signature?.audience?.interest_tags).slice(0, CARD_INTERESTS),
      fallback: summary === null && groups.length > 0 ? mostly(groups[0]!.name, groups[1]?.name ?? null) : null,
      hasGroups: groups.length > 0,
    };
  });
  return { cards, invite: inviteOf(cards.length), canCompare: cards.some((c) => c.hasGroups) };
}

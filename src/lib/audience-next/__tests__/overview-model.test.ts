/**
 * The overview's model (spec 2026-12-06-audience-insight-first, section 5): one card per audience of the
 * creator's own, each with the read in words (summary, interests, age) instead of percent gaps; the
 * invitation; whether Compare has anything. Real fixtures (`./audiences`), the real ring counts.
 */
import { describe, expect, it } from "vitest";
import { GENERAL_AUDIENCE, PRESET_AUDIENCES } from "@/lib/audience/audience-repo";
import { groupsOf } from "../audience-model";
import { CARD_INTERESTS, inviteOf, overviewOf } from "../overview-model";
import * as A from "./audiences";

const NOW = new Date("2026-11-25T12:00:00Z");
const ACCOUNTS = [A.account()];
const MINE = A.own({}, { summary: "A made-up crowd that rewards a payoff.", interests: ["visual_effects", "ai_art", "magic", "travel"], scrapedAt: "2026-08-05T09:00:00Z" });
const LEO = A.other({ id: A.uuid(2), name: "@leo.makes" }, { handle: "leo.makes" });
const EMPTY = A.described({ id: A.uuid(3), name: "Nobody yet" }, { personas: [] });

describe("overviewOf — the cards", () => {
  it("only the creator's own audiences, the switcher's order", () => {
    const o = overviewOf([GENERAL_AUDIENCE, ...PRESET_AUDIENCES, LEO, MINE], ACCOUNTS, null, NOW);
    expect(o.cards.map((c) => c.id)).toEqual([MINE.id, LEO.id]);
  });

  it("a card with a read: the summary as written, the first three interests, the age, the platform line", () => {
    const [card] = overviewOf([MINE], ACCOUNTS, null, NOW).cards;
    expect(card!.summary).toBe("A made-up crowd that rewards a payoff.");
    expect(CARD_INTERESTS).toBe(3);
    expect(card!.interests).toEqual(["Visual effects", "AI art", "Magic"]);
    expect(card!.read).toBe("Read 3 months ago");
    expect(card!.line).toBe("TikTok");
    expect(card!.fallback).toBeNull();
    expect(card!.hasGroups).toBe(true);
  });

  it("another creator's line, and no summary: the two largest groups in words", () => {
    const [card] = overviewOf([LEO], ACCOUNTS, null, NOW).cards;
    const [first, second] = groupsOf(LEO).groups;
    expect(card!.line).toBe("Another creator · TikTok");
    expect(card!.summary).toBeNull();
    expect(card!.fallback).toBe(`Mostly ${first!.name[0]!.toLowerCase()}${first!.name.slice(1)} and ${second!.name[0]!.toLowerCase()}${second!.name.slice(1)}`);
  });

  it("a thin read is no read: no summary or interests, the two largest groups in words (owner 2026-12-07)", () => {
    const thin = A.own({ calibration: { source: "description", handle: "nia.tests" }, goal_label: null }, { summary: "A made-up crowd.", interests: ["ai_art"] });
    const [card] = overviewOf([thin], ACCOUNTS, null, NOW).cards;
    const [first] = groupsOf(thin).groups;
    expect(card!.summary).toBeNull();
    expect(card!.interests).toEqual([]);
    expect(card!.fallback).toMatch(new RegExp(`^Mostly ${first!.name[0]!.toLowerCase()}${first!.name.slice(1)}`));
  });

  it("no groups: no fallback, no Compare from it", () => {
    const [card] = overviewOf([EMPTY], ACCOUNTS, null, NOW).cards;
    expect(card!.hasGroups).toBe(false);
    expect(card!.fallback).toBeNull();
    expect(card!.line).toBe("Described by you");
  });

  it("the default is marked", () => {
    expect(overviewOf([MINE, LEO], ACCOUNTS, LEO.id, NOW).cards.map((c) => c.isDefault)).toEqual([false, true]);
  });
});

describe("overviewOf — the invitation and Compare", () => {
  it("one audience asks for another creator's; more, a new audience", () => {
    expect(inviteOf(1)).toBe("creator");
    expect(overviewOf([MINE], ACCOUNTS, null, NOW).invite).toBe("creator");
    expect(overviewOf([MINE, LEO], ACCOUNTS, null, NOW).invite).toBe("new");
  });

  it("Compare needs one audience with groups", () => {
    expect(overviewOf([EMPTY], ACCOUNTS, null, NOW).canCompare).toBe(false);
    expect(overviewOf([EMPTY, MINE], ACCOUNTS, null, NOW).canCompare).toBe(true);
  });
});

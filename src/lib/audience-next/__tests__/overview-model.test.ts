/**
 * The overview's model (spec 2026-12-05-audience-overview, 3.2 and 3.3): the cards, what stands out against
 * general viewers, the invitation. Real fixtures (`./audiences`), the real ring counts.
 */
import { describe, expect, it } from "vitest";
import { GENERAL_AUDIENCE, PRESET_AUDIENCES } from "@/lib/audience/audience-repo";
import type { Archetype } from "@/lib/engine/wave3/persona-registry";
import { groupName } from "@/lib/result/format";
import { groupsOf } from "../audience-model";
import { GENERAL_PERCENTS, STANDOUT_MIN, inviteOf, overviewOf, standoutsOf, type GroupPercent } from "../overview-model";
import * as A from "./audiences";

const g = (group: Archetype, percent: number): GroupPercent => ({ group, name: groupName(group), percent });
/** A group `gap` points away from general viewers. */
const at = (group: Archetype, gap: number): GroupPercent => g(group, GENERAL_PERCENTS.get(group)! + gap);

describe("standoutsOf — what stands out against general viewers", () => {
  it("general viewers' percents come from their baseline", () => {
    expect(GENERAL_PERCENTS.get("lurker")).toBe(22);
    expect(GENERAL_PERCENTS.get("purposeful_viewer")).toBe(5);
    expect(GENERAL_PERCENTS.size).toBe(10);
  });

  it("a gap of exactly 5 points is shown, 4 is not", () => {
    expect(STANDOUT_MIN).toBe(5);
    expect(standoutsOf([at("purposeful_viewer", 5), at("sharer", 4), at("lurker", -4)])).toEqual({
      kind: "gaps",
      more: { group: "purposeful_viewer", name: "Searchers", mine: 10, general: 5 },
      fewer: null,
    });
  });

  it("the largest gap below is Fewer", () => {
    expect(standoutsOf([at("lurker", -11), at("tough_crowd", -6), at("saver", 2)])).toEqual({
      kind: "gaps",
      more: null,
      fewer: { group: "lurker", name: "Silent viewers", mine: 11, general: 22 },
    });
  });

  it("both at once", () => {
    const s = standoutsOf([at("high_engager", 14), at("tough_crowd", -8)]);
    expect(s.kind === "gaps" && [s.more?.group, s.fewer?.group]).toEqual(["high_engager", "tough_crowd"]);
  });

  it("equal gaps go to the ring's order, not the list's", () => {
    const s = standoutsOf([at("saver", 10), at("high_engager", 10)]);
    expect(s.kind === "gaps" && s.more?.group).toBe("high_engager");
  });

  it("neither gap reaches 5: close to general viewers", () => {
    expect(standoutsOf([at("lurker", -4), at("saver", 4), at("sharer", 0)])).toEqual({ kind: "close" });
  });

  it("no groups: none", () => {
    expect(standoutsOf([])).toEqual({ kind: "none" });
  });

  it("an audience with three groups compares only those (nothing below general viewers here)", () => {
    expect(standoutsOf([g("purposeful_viewer", 40), g("saver", 35), g("loyalist", 25)])).toEqual({
      kind: "gaps",
      more: { group: "purposeful_viewer", name: "Searchers", mine: 40, general: 5 },
      fewer: null,
    });
  });
});

describe("overviewOf — the cards", () => {
  const MINE = A.own();
  const LEO = A.other();
  const EMPTY = A.described({ id: A.uuid(7), name: "Empty", signature: null, personas: [] });
  const ACCOUNTS = [A.account()];

  it("one card per audience of the creator's own, their own account first; General and the presets left out", () => {
    const o = overviewOf([GENERAL_AUDIENCE, ...PRESET_AUDIENCES, LEO, MINE], ACCOUNTS, null);
    expect(o.cards.map((c) => c.id)).toEqual([MINE.id, LEO.id]);
    expect(o.cards[0]).toMatchObject({ name: "@nia.tests", line: "TikTok · 12 videos read" });
  });

  it("a card's arcs are the audience page's groups (the ring's own counts), and its lines come from them", () => {
    const [card] = overviewOf([MINE], ACCOUNTS, null).cards;
    expect(card!.arcs).toEqual(groupsOf(MINE).groups.map(({ group, name, percent }) => ({ group, name, percent })));
    expect(card!.standouts).toEqual(standoutsOf(card!.arcs));
  });

  it("the audience new chats use is marked", () => {
    expect(overviewOf([MINE, LEO], ACCOUNTS, LEO.id).cards.map((c) => c.isDefault)).toEqual([false, true]);
  });

  it("an audience with no groups is still a card: no arcs, nothing stands out", () => {
    const o = overviewOf([MINE, EMPTY], ACCOUNTS, null);
    expect(o.cards[1]).toMatchObject({ id: EMPTY.id, arcs: [], standouts: { kind: "none" } });
  });

  it("the invitation: one audience asks for another creator; two or more, a new audience", () => {
    expect(overviewOf([MINE], ACCOUNTS, null).invite).toBe("creator");
    expect(overviewOf([MINE, LEO], ACCOUNTS, null).invite).toBe("new");
    expect(inviteOf(0)).toBe("new");
  });

  it("Compare is offered only when some card has groups", () => {
    expect(overviewOf([EMPTY], ACCOUNTS, null).canCompare).toBe(false);
    expect(overviewOf([EMPTY, MINE], ACCOUNTS, null).canCompare).toBe(true);
  });
});

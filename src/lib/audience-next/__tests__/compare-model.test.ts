/**
 * Compare's model (spec 2026-12-05-audience-overview, 3.4): which two, the rows in order, the headline, the
 * bars' scale, the swap. Real fixtures (`./audiences`) for the sides; hand-made groups for the row rules.
 */
import { describe, expect, it } from "vitest";
import type { Archetype } from "@/lib/engine/wave3/persona-registry";
import { groupName } from "@/lib/result/format";
import type { PageGroup } from "../audience-model";
import { GENERAL_SIDE, compareHref, compareOf, generalSide, resolveCompare, sidesOf, swapPick, type CompareSide } from "../compare-model";
import * as A from "./audiences";

const MINE = A.own();
const LEO = A.other();
const PARENTS = A.described();
const EMPTY = A.described({ id: A.uuid(7), name: "Empty", signature: null, personas: [] });
const ACCOUNTS = [A.account()];
const SIDES = sidesOf([MINE, LEO, PARENTS, EMPTY], ACCOUNTS, MINE.id);

const pg = (group: Archetype, percent: number, line: string | null = null, judge: string | null = null): PageGroup => ({
  group,
  name: groupName(group),
  line,
  count: percent * 10,
  percent,
  judge,
  seen: null,
});
const side = (id: string, groups: PageGroup[]): CompareSide => ({ id, name: id, line: "", face: { initial: "X", picture: null }, groups, hasPage: true });

describe("sidesOf — what can be compared", () => {
  it("the audiences with groups in the overview's order, then viewers in general", () => {
    expect(SIDES.map((s) => s.id)).toEqual([MINE.id, LEO.id, PARENTS.id, GENERAL_SIDE]);
    expect(SIDES.at(-1)).toMatchObject({
      name: "Viewers in general",
      line: "Who Attila simulates without an audience",
      hasPage: false,
      face: { initial: "V", picture: null, platform: null },
    });
    expect(SIDES.at(-1)!.groups).toHaveLength(10);
  });
});

describe("resolveCompare — which two", () => {
  it("no parameters: the audience new chats use against the next audience", () => {
    expect(resolveCompare({}, SIDES, MINE.id)).toEqual({ a: MINE.id, b: LEO.id });
  });
  it("no default among them: the first card", () => {
    expect(resolveCompare({}, SIDES, null)).toEqual({ a: MINE.id, b: LEO.id });
  });
  it("one audience with groups: against viewers in general", () => {
    expect(resolveCompare({}, sidesOf([MINE, EMPTY], ACCOUNTS, MINE.id), MINE.id)).toEqual({ a: MINE.id, b: GENERAL_SIDE });
  });
  it("two it knows: those, an id in capitals too", () => {
    expect(resolveCompare({ a: LEO.id.toUpperCase(), b: GENERAL_SIDE }, SIDES, MINE.id)).toEqual({ a: LEO.id, b: GENERAL_SIDE });
  });
  it("an unknown id, an audience without groups, a repeated parameter: the default", () => {
    expect(resolveCompare({ a: "nope", b: LEO.id }, SIDES, MINE.id)).toEqual({ a: MINE.id, b: LEO.id });
    expect(resolveCompare({ a: EMPTY.id }, SIDES, MINE.id)).toEqual({ a: MINE.id, b: LEO.id });
    expect(resolveCompare({ a: [LEO.id, MINE.id] }, SIDES, MINE.id)).toEqual({ a: MINE.id, b: LEO.id });
  });
  it("the same on both sides: the right side falls back to the first other", () => {
    expect(resolveCompare({ a: LEO.id, b: LEO.id }, SIDES, MINE.id)).toEqual({ a: LEO.id, b: MINE.id });
    expect(resolveCompare({ a: GENERAL_SIDE, b: GENERAL_SIDE }, SIDES, MINE.id)).toEqual({ a: GENERAL_SIDE, b: MINE.id });
  });
  it("no audience with groups: nothing to compare", () => {
    expect(resolveCompare({}, sidesOf([EMPTY], ACCOUNTS, null), null)).toBeNull();
  });
  it("the address", () => {
    expect(compareHref({ a: MINE.id, b: GENERAL_SIDE })).toBe(`/audience/compare?a=${MINE.id}&b=general`);
  });
});

describe("compareOf — the rows", () => {
  it("the biggest gap first; equal gaps in the ring's order", () => {
    const c = compareOf(
      side("a", [pg("lurker", 15), pg("high_engager", 24), pg("saver", 12)]),
      side("b", [pg("lurker", 22), pg("high_engager", 10), pg("saver", 5)]),
    );
    expect(c.rows.map((r) => [r.group, r.gap])).toEqual([["high_engager", 14], ["saver", 7], ["lurker", -7]]);
    expect(c.biggest?.group).toBe("high_engager");
  });

  it("a group one side lacks: a dash, after every shared row, never the headline", () => {
    const c = compareOf(side("a", [pg("purposeful_viewer", 40), pg("saver", 60)]), side("b", [pg("saver", 58), pg("lurker", 42)]));
    expect(c.rows.map((r) => [r.group, r.a, r.b, r.gap])).toEqual([
      ["saver", 60, 58, 2],
      ["lurker", null, 42, null],
      ["purposeful_viewer", 40, null, null],
    ]);
    expect(c.biggest?.group).toBe("saver");
  });

  it("bars are scaled to the largest percent on the page", () => {
    expect(compareOf(side("a", [pg("high_engager", 50)]), side("b", [pg("high_engager", 10)])).scale).toBe(50);
  });

  it("no gap at all: no headline", () => {
    const same = [pg("lurker", 50), pg("saver", 50)];
    expect(compareOf(side("a", same), side("b", same)).biggest).toBeNull();
  });

  it("each side's words: its line, quoted; else how they judge a video; else none", () => {
    const [row] = compareOf(side("a", [pg("saver", 20, "Saving this", "Judges by the recipe")]), side("b", [pg("saver", 8, null, "Saves what pays off")])).rows;
    expect(row).toMatchObject({ aWords: { text: "Saving this", quoted: true }, bWords: { text: "Saves what pays off", quoted: false } });
    expect(compareOf(side("a", [pg("saver", 20)]), side("b", [pg("saver", 8)])).rows[0]).toMatchObject({ aWords: null, bWords: null });
  });

  it("viewers in general carry how they judge a video for every group", () => {
    expect(generalSide().groups.every((g) => g.judge !== null)).toBe(true);
  });
});

describe("swapPick", () => {
  it("the other side's audience swaps the two; another sets that side; the same changes nothing", () => {
    expect(swapPick({ a: "x", b: "y" }, "a", "y")).toEqual({ a: "y", b: "x" });
    expect(swapPick({ a: "x", b: "y" }, "b", "z")).toEqual({ a: "x", b: "z" });
    expect(swapPick({ a: "x", b: "y" }, "a", "x")).toEqual({ a: "x", b: "y" });
  });
});

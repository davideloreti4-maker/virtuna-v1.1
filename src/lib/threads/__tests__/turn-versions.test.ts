// src/lib/threads/__tests__/turn-versions.test.ts
import { describe, expect, it } from "vitest";
import { planReplacement, resolveVersions, withInlineVersions, withoutGroup } from "@/lib/threads/turn-versions";

type Row = { id: string; role: string; blocks: Array<{ type: string; props: unknown }> };
const Q = (id: string, text: string, replaces?: string): Row => ({
  id,
  role: "user",
  blocks: [{ type: "markdown", props: replaces ? { text, replaces } : { text } }],
});
const A = (id: string, text: string): Row => ({ id, role: "assistant", blocks: [{ type: "markdown", props: { text } }] });
const C = (id: string, chosen: string): Row => ({ id, role: "assistant", blocks: [{ type: "turn-choice", props: { chosen } }] });
const S = (id: string, status: string): Row => ({ id, role: "assistant", blocks: [{ type: "turn-status", props: { status, turnId: "t" } }] });
const ids = (rows: readonly { id?: string }[]) => rows.map((r) => r.id);

describe("resolveVersions", () => {
  it("a thread with no versions is its own current path, every question a group of one", () => {
    const thread = [Q("q1", "a?"), A("a1", "A."), Q("q2", "b?"), A("a2", "B.")];
    const r = resolveVersions(thread);
    expect(r.rows).toEqual(thread);
    expect(r.groups.map((g) => g.members.map((m) => m.userRowId))).toEqual([["q1"], ["q2"]]);
    expect(r.last?.members[0]?.userRowId).toBe("q2");
  });

  it("a Try again and an Edit join the turn they replace: the newest is current, at the first version's place", () => {
    const r = resolveVersions([
      Q("q0", "x?"), A("a0", "X."),
      Q("q1", "a?"), A("a1", "one"),
      Q("q2", "a?", "q1"), A("a2", "two"),
      Q("q3", "a, but short?", "q2"), A("a3", "three"),
    ]);
    expect(ids(r.rows)).toEqual(["q0", "a0", "q3", "a3"]);
    expect(r.last?.members.map((m) => m.userRowId)).toEqual(["q1", "q2", "q3"]);
    expect(r.last?.current).toBe(2);
  });

  it("a version made from an older one joins the same turn", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), Q("q3", "a?", "q1"), A("a3", "three")]);
    expect(r.last?.members.map((m) => m.userRowId)).toEqual(["q1", "q2", "q3"]);
    expect(ids(r.rows)).toEqual(["q3", "a3"]);
  });

  it("a choice makes an older version current, and its row is never part of a turn", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1")]);
    expect(r.last?.current).toBe(0);
    expect(ids(r.rows)).toEqual(["q1", "a1"]);
    expect(r.last?.members[1]?.rows.map((x) => x.id)).toEqual(["q2", "a2"]);
  });

  it("a version made after a choice is current again; of two choices the later wins", () => {
    const made = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1"), Q("q3", "a?", "q1"), A("a3", "three")]);
    expect(made.last?.current).toBe(2);
    expect(ids(made.rows)).toEqual(["q3", "a3"]);
    const twice = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1"), C("c2", "q2")]);
    expect(twice.last?.current).toBe(1);
  });

  it("ignores a choice naming a stranger, and a link to a missing row or to an answer", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "b?", "nope"), A("a2", "two"), Q("q3", "c?", "a2"), A("a3", "three"), C("c1", "stranger")]);
    expect(r.groups.map((g) => g.members.map((m) => m.userRowId))).toEqual([["q1"], ["q2"], ["q3"]]);
    expect(ids(r.rows)).toEqual(["q1", "a1", "q2", "a2", "q3", "a3"]);
  });

  it("a turn with versions mid-thread keeps its place, on the version the thread continued from", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1"), Q("q9", "next?"), A("a9", "next.")]);
    expect(ids(r.rows)).toEqual(["q1", "a1", "q9", "a9"]);
    expect(r.last?.members.map((m) => m.userRowId)).toEqual(["q9"]);
    expect(r.groups[0]?.current).toBe(0);
  });

  it("a stopped version keeps its status row", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "part"), S("s1", "stopped"), Q("q2", "a?", "q1"), A("a2", "two")]);
    expect(r.last?.members[0]?.rows.map((x) => x.id)).toEqual(["q1", "a1", "s1"]);
  });

  it("rows before the first question stay first, outside every group", () => {
    const r = resolveVersions([A("x", "hello"), Q("q1", "a?"), A("a1", "one")]);
    expect(ids(r.rows)).toEqual(["x", "q1", "a1"]);
    expect(r.groups).toHaveLength(1);
  });

  // final review 2026-12-08 (I1): a row with no question of its own (a refine, a field's Read, a react card)
  // belongs to the version that was current when it was stored, not to the newest by place.
  it("a row stored after a flip back joins the version on screen, not the newest", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1"), A("o", "orphan")]);
    expect(r.last?.current).toBe(0);
    expect(ids(r.rows)).toEqual(["q1", "a1", "o"]);
    expect(ids(r.last!.members[1]!.rows)).toEqual(["q2", "a2"]);
  });

  it("a row stored after a choice of the newest version stays in it", () => {
    const r = resolveVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1"), C("c2", "q2"), A("o", "orphan")]);
    expect(r.last?.current).toBe(1);
    expect(ids(r.rows)).toEqual(["q2", "a2", "o"]);
    expect(ids(r.last!.members[0]!.rows)).toEqual(["q1", "a1"]);
  });

  it("a choice naming another turn's question never moves a row", () => {
    const r = resolveVersions([
      Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"),
      Q("q9", "next?"), C("c1", "q1"), A("a9", "next."),
    ]);
    expect(ids(r.last!.members[0]!.rows)).toEqual(["q9", "a9"]);
    expect(ids(r.groups[0]!.members[0]!.rows)).toEqual(["q1", "a1"]);
    expect(ids(r.groups[0]!.members[1]!.rows)).toEqual(["q2", "a2"]);
  });
});

describe("withoutGroup", () => {
  it("leaves out every row of the turn being replaced", () => {
    const r = resolveVersions([Q("q0", "x?"), A("a0", "X."), Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two")]);
    expect(ids(withoutGroup(r.rows, r.last!))).toEqual(["q0", "a0"]);
  });
});

describe("withInlineVersions", () => {
  it("the current version's question carries every version; a turn of one carries none; choice rows are gone", () => {
    const out = withInlineVersions([Q("q0", "x?"), A("a0", "X."), Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1")]);
    expect(ids(out)).toEqual(["q0", "a0", "q1", "a1"]);
    expect(out[0]).not.toHaveProperty("versions");
    expect(out[2]!.versions).toEqual({
      current: 0,
      members: [
        [Q("q1", "a?"), A("a1", "one")],
        [Q("q2", "a?", "q1"), A("a2", "two")],
      ],
    });
  });

  it("a row stored after a flip back rides in the chosen version's member", () => {
    const out = withInlineVersions([Q("q1", "a?"), A("a1", "one"), Q("q2", "a?", "q1"), A("a2", "two"), C("c1", "q1"), A("o", "orphan")]);
    expect(ids(out)).toEqual(["q1", "a1", "o"]);
    expect(out[0]!.versions?.members.map(ids)).toEqual([
      ["q1", "a1", "o"],
      ["q2", "a2"],
    ]);
  });
});

describe("planReplacement", () => {
  const base = [Q("q0", "x?"), A("a0", "X."), Q("q1", "a?"), A("a1", "one")];

  it("refuses anything but a version of the newest question", () => {
    expect(planReplacement(base, "q0", "x?")).toEqual({ kind: "refuse" });
    expect(planReplacement(base, "nope", "a?")).toEqual({ kind: "refuse" });
    expect(planReplacement([], "q1", "a?")).toEqual({ kind: "refuse" });
  });

  it("a version with an answer gets a new version", () => {
    expect(planReplacement(base, "q1", "a?")).toEqual({ kind: "new" });
  });

  it("a version with no answer, last in the thread, asked in its own words, is answered in place", () => {
    const thread = [...base, Q("q2", "a?", "q1")];
    expect(planReplacement(thread, "q2", "a?")).toEqual({ kind: "answer-in-place", userRowId: "q2" });
    expect(planReplacement([...thread, C("c1", "q2")], "q2", "a?")).toEqual({ kind: "answer-in-place", userRowId: "q2" });
    expect(planReplacement(thread, "q2", "other words")).toEqual({ kind: "new" });
  });

  it("a retried replacement whose run failed reuses its question row", () => {
    const thread = [...base, Q("q2", "a?", "q1")];
    expect(planReplacement(thread, "q1", "a?")).toEqual({ kind: "reuse", userRowId: "q2" });
    expect(planReplacement(thread, "q1", "different")).toEqual({ kind: "new" });
  });

  it("a choice after the question naming another version makes a new version, and the new answer is current", () => {
    const thread = [...base, Q("q2", "a?", "q1"), C("c1", "q1")];
    expect(planReplacement(thread, "q1", "a?")).toEqual({ kind: "new" });
    const after = resolveVersions([...thread, Q("q3", "a?", "q1"), A("a3", "three")]);
    expect(after.last?.members[after.last.current]?.userRowId).toBe("q3");
    expect(ids(after.rows)).toEqual(["q0", "a0", "q3", "a3"]);
  });

  it("a version with no answer is not answered in place when a later choice names another version", () => {
    const thread = [...base, Q("q2", "a?", "q1"), C("c1", "q1")];
    expect(planReplacement(thread, "q2", "a?")).toEqual({ kind: "new" });
  });

  it("a later choice naming the version itself still answers it in place, and its answer is current", () => {
    const thread = [...base, Q("q2", "a?", "q1"), C("c1", "q2")];
    expect(planReplacement(thread, "q2", "a?")).toEqual({ kind: "answer-in-place", userRowId: "q2" });
    const after = resolveVersions([...thread, A("a2", "two")]);
    expect(after.last?.members[after.last.current]?.userRowId).toBe("q2");
    expect(ids(after.rows)).toEqual(["q0", "a0", "q2", "a2"]);
  });

  it("a later choice naming the reused question still reuses it, and its answer is current", () => {
    const thread = [...base, Q("q2", "a?", "q1"), C("c1", "q2")];
    expect(planReplacement(thread, "q1", "a?")).toEqual({ kind: "reuse", userRowId: "q2" });
    const after = resolveVersions([...thread, A("a2", "two")]);
    expect(after.last?.members[after.last.current]?.userRowId).toBe("q2");
  });
});

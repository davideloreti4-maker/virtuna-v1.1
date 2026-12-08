/**
 * fold-thread-summary.test.ts — the background fold (spec 2026-12-08-chat-rolling-summary-design.md §5,
 * §6), with the real row loader, version resolver and store running against the in-memory database. Only
 * the model call is faked: it records what it was sent.
 */
import { describe, expect, it, vi } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "./fake-messages-db";
import { loadMessages } from "@/lib/threads/messages";
import { fetchThreadSummaries, readThreadSummaries, insertThreadSummary } from "@/lib/threads/thread-summary-store";
import { resolveVersions } from "@/lib/threads/turn-versions";
import { pathKey, pickValidSummary, FOLD_SYSTEM_PROMPT, SUMMARY_MAX_CHARS } from "@/lib/threads/thread-summary";
import { foldThreadSummary, type FoldComplete } from "@/lib/threads/fold-thread-summary";

const T = "thread-1";
/** A uuid per number: a question that is replaced or chosen must carry a uuid to pass the block registry. */
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function thread() {
  const db = fakeMessagesDb();
  let clock = 0;
  const put = (id: string, role: "user" | "assistant", blocks: unknown[]) =>
    db.tables.messages!.push({
      id,
      thread_id: T,
      role,
      created_at: new Date(Date.UTC(2025, 11, 1, 0, 0, clock++)).toISOString(),
      body: { kcGenVersion: "gen.1.0.0", blocks },
    });
  const md = (text: string, extra: Record<string, unknown> = {}) => ({ type: "markdown", props: { text, ...extra } });
  return {
    db,
    ask: (n: number, text: string, replaces?: number) => put(uid(n), "user", [md(text, replaces === undefined ? {} : { replaces: uid(replaces) })]),
    answer: (n: number, text: string) => put(`${uid(n)}-a`, "assistant", [md(text)]),
    choose: (n: number) => put(`choice-${n}-${clock}`, "assistant", [{ type: "turn-choice", props: { chosen: uid(n) } }]),
    /** `count` plain exchanges numbered from `from`. */
    fill: (from: number, count: number) => {
      for (let i = from; i < from + count; i++) {
        put(uid(i), "user", [md(`question ${i}`)]);
        put(`${uid(i)}-a`, "assistant", [md(`answer ${i}`)]);
      }
    },
  };
}

/** The real loaders on the fake database, and a model that records its input and answers `reply`. */
function depsFor(db: FakeMessagesDb, reply: string | (() => Promise<string>) = "The creator's summary.") {
  const sent: string[] = [];
  const complete = vi.fn<FoldComplete>(async (system, user) => {
    expect(system).toBe(FOLD_SYSTEM_PROMPT);
    sent.push(user);
    return typeof reply === "string" ? reply : reply();
  });
  return {
    sent,
    complete,
    deps: {
      loadRows: (id: string) => loadMessages(id, db.client as never),
      readSummaries: (id: string) => fetchThreadSummaries(db.client as never, id),
      insert: (row: Parameters<typeof insertThreadSummary>[0]) => insertThreadSummary(row, db.client as never),
      complete,
    },
  };
}
const summaries = (db: FakeMessagesDb) => db.tables.thread_summaries ?? [];
const path = async (db: FakeMessagesDb) => resolveVersions(await loadMessages(T, db.client as never)).rows;

describe("foldThreadSummary", () => {
  it("at most FOLD_AT_ENTRIES entries: no model call, no row", async () => {
    const t = thread();
    t.fill(0, 15);
    const { deps, complete } = depsFor(t.db);
    expect(await foldThreadSummary(T, deps)).toEqual({ status: "skipped", reason: "not-due" });
    expect(complete).not.toHaveBeenCalled();
    expect(summaries(t.db)).toEqual([]);
  });

  it("past 30 entries: folds the oldest whole turns down to 20, one row naming exactly those path rows", async () => {
    const t = thread();
    t.fill(0, 16);
    const { deps, sent } = depsFor(t.db);
    expect(await foldThreadSummary(T, deps)).toEqual({ status: "folded", foldedRows: 12 });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Creator: question 5");
    expect(sent[0]).not.toContain("question 6");
    const p = await path(t.db);
    expect(summaries(t.db)).toHaveLength(1);
    expect(summaries(t.db)[0]).toMatchObject({
      thread_id: T,
      folded_rows: 12,
      through_row_id: `${uid(5)}-a`,
      path_key: pathKey(p.slice(0, 12)),
      summary: "The creator's summary.",
      model: "qwen3.8-flash",
    });
    // The row stands for this path when read back.
    expect(pickValidSummary(p, await readThreadSummaries(t.db.client as never, T))?.folded_rows).toBe(12);
  });

  it("an early turn edited (Rex → Biscuit): the fold reads only the version on the path", async () => {
    const t = thread();
    t.ask(0, "My dog is called Rex and I film on Tuesdays");
    t.answer(0, "Noted: Rex, Tuesdays.");
    t.ask(100, "My dog is called Biscuit and I film on Tuesdays", 0);
    t.answer(100, "Noted: Biscuit, Tuesdays.");
    t.fill(1, 16);
    const { deps, sent } = depsFor(t.db);
    expect((await foldThreadSummary(T, deps)).status).toBe("folded");
    expect(sent[0]).toContain("Biscuit");
    expect(sent[0]).not.toContain("Rex");
  });

  it("an early turn flipped back to its first version: the fold reads only that version", async () => {
    const t = thread();
    t.ask(0, "My dog is called Rex and I film on Tuesdays");
    t.answer(0, "Noted: Rex, Tuesdays.");
    t.ask(100, "My dog is called Biscuit and I film on Tuesdays", 0);
    t.answer(100, "Noted: Biscuit, Tuesdays.");
    t.choose(0);
    t.fill(1, 16);
    const { deps, sent } = depsFor(t.db);
    expect((await foldThreadSummary(T, deps)).status).toBe("folded");
    expect(sent[0]).toContain("Rex");
    expect(sent[0]).not.toContain("Biscuit");
  });

  it("never folds the newest question's turn: a version stored last pins the boundary at its question", async () => {
    // Question 3 replaced by a version stored after everything else: the thread's newest question is question
    // 3's group, whose current version sits at path index 6. KEEP_ENTRIES alone would fold at 12, past it.
    const t = thread();
    t.fill(0, 16);
    t.ask(300, "SECOND TRY OF QUESTION THREE", 3);
    t.answer(300, "ANSWER TO THE SECOND TRY");
    const p = await path(t.db);
    expect(p).toHaveLength(32);
    expect(p.findIndex((r) => r.id === uid(300))).toBe(6);
    const { deps, sent, complete } = depsFor(t.db);
    expect(await foldThreadSummary(T, deps)).toEqual({ status: "skipped", reason: "no-boundary" });
    expect(complete).not.toHaveBeenCalled();
    expect(summaries(t.db)).toEqual([]);
    const all = sent.join("\n");
    for (const text of ["question 3", "answer 3", "SECOND TRY OF QUESTION THREE", "ANSWER TO THE SECOND TRY"]) {
      expect(all).not.toContain(text);
    }
  });

  it("a second fold extends the first: the previous summary, then only the turns after its coverage", async () => {
    const t = thread();
    t.fill(0, 16);
    await foldThreadSummary(T, depsFor(t.db, "SUMMARY ONE").deps);
    t.fill(16, 6);
    const { deps, sent } = depsFor(t.db, "SUMMARY TWO");
    expect(await foldThreadSummary(T, deps)).toEqual({ status: "folded", foldedRows: 24 });
    expect(sent[0]).toContain("<<<PREVIOUS_SUMMARY>>>\nSUMMARY ONE\n");
    expect(sent[0]).toContain("Creator: question 6");
    expect(sent[0]).toContain("Creator: question 11");
    expect(sent[0]).not.toContain("question 5");
    expect(sent[0]).not.toContain("question 12");
  });

  it("a model error, an empty answer or a timeout: no row, a failed result, never a throw", async () => {
    for (const reply of [
      async () => { throw new Error("DashScope 500"); },
      async () => "   ",
      async () => "<think>hmm</think>",
    ]) {
      const t = thread();
      t.fill(0, 16);
      const result = await foldThreadSummary(T, depsFor(t.db, reply).deps);
      expect(result.status).toBe("failed");
      expect(summaries(t.db)).toEqual([]);
    }
    const t = thread();
    t.fill(0, 16);
    const { deps } = depsFor(t.db);
    const hang: FoldComplete = (_s, _u, signal) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
    expect((await foldThreadSummary(T, { ...deps, complete: hang, timeoutMs: 10 })).status).toBe("failed");
    expect(summaries(t.db)).toEqual([]);
  });

  it("drops a <think> block and clips to the table's CHECK", async () => {
    const t = thread();
    t.fill(0, 16);
    await foldThreadSummary(T, depsFor(t.db, `<think>plan</think>${"y".repeat(SUMMARY_MAX_CHARS + 100)}`).deps);
    const s = summaries(t.db)[0]!.summary as string;
    expect(s.startsWith("y")).toBe(true);
    expect(s.length).toBe(SUMMARY_MAX_CHARS);
  });

  it("clips on code points: an emoji straddling the cut is kept whole, never half a surrogate pair", async () => {
    // The emoji is code point 4,000 but UTF-16 units 4,000 and 4,001: a clip on units keeps half of it, a
    // lone surrogate PostgREST refuses. The CHECK counts characters (code points), as this clip does.
    const t = thread();
    t.fill(0, 16);
    await foldThreadSummary(T, depsFor(t.db, `${"y".repeat(SUMMARY_MAX_CHARS - 1)}😀 and more after the cut`).deps);
    const s = summaries(t.db)[0]!.summary as string;
    expect(s.endsWith("😀")).toBe(true);
    expect(Array.from(s)).toHaveLength(SUMMARY_MAX_CHARS);
    expect(s).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });

  it("a failed summary read stops the fold (spec §8): no model call, no row, a failed result", async () => {
    const t = thread();
    t.fill(0, 16);
    t.db.failOn("thread_summaries", "select");
    const { deps, complete } = depsFor(t.db);
    const result = await foldThreadSummary(T, deps);
    expect(result).toMatchObject({ status: "failed" });
    expect((result as { reason: string }).reason).toContain(`thread_id=${T}`);
    expect(complete).not.toHaveBeenCalled();
    expect(summaries(t.db)).toEqual([]);
  });

  it("a failed insert is a failed result, never a throw", async () => {
    const t = thread();
    t.fill(0, 16);
    t.db.failOn("thread_summaries", "insert");
    expect((await foldThreadSummary(T, depsFor(t.db).deps)).status).toBe("failed");
  });
});

/**
 * A run's progress on its question row, and an answer's steps on its own row (spec 2026-12-07 §3.2,
 * §3.3b). The database is the in-memory stand-in; the message helpers and validation run for real.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { createServiceClient } from "@/lib/supabase/service";
import { createClient } from "@/lib/supabase/server";
import { insertMessage, insertMessageOnce, insertUserTurnUnlessRepeat, loadMessages } from "@/lib/threads/messages";
import {
  findRecentQuestion,
  questionRunWriter,
  recentQuestionRunWriter,
  stampRecentVideoRun,
  VIDEO_STAMP_WINDOW_MS,
  withRun,
  writeAnswerSteps,
} from "../question-run";
import type { RunStep, StoredRun } from "@/lib/tools/run-steps";

const THREAD = "thread-1";
const ask = (text: string) => ({ type: "markdown", props: { text } });
const STEP: RunStep = { id: "find", words: "Looked through proven videos", status: "done" };
const RUN: StoredRun = { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: [STEP] };
const agoIso = (ms: number) => new Date(Date.now() - ms).toISOString();

let db: FakeMessagesDb;
beforeEach(() => {
  vi.clearAllMocks();
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
  (createClient as Mock).mockResolvedValue(db.client);
});

type Row = Record<string, unknown>;
/** The table as it is now, deep-copied. */
const snapshot = (): Row[] => structuredClone(db.tables.messages!);
/** Every row but `id` exactly as in `before`: a write reaches its own row and no other. */
const expectOnlyChanged = (before: Row[], id: string) => {
  const others = (rows: Row[]) => rows.filter((r) => r.id !== id);
  expect(db.tables.messages).toHaveLength(before.length);
  expect(others(db.tables.messages!)).toEqual(others(before));
};

describe("withRun", () => {
  it("sets the run on either body form and never touches the blocks", () => {
    expect(withRun({ kcGenVersion: "gen.1.0.0", blocks: [ask("x")] }, RUN)).toEqual({ kcGenVersion: "gen.1.0.0", blocks: [ask("x")], run: RUN });
    expect(withRun([ask("x")], RUN)).toEqual({ blocks: [ask("x")], run: RUN });
    expect(withRun({ kcGenVersion: "gen.1.0.0", blocks: [ask("x")], run: { skill: "old" } }, RUN)).toMatchObject({ run: RUN });
  });

  it("refuses a body with no blocks", () => {
    expect(withRun(null, RUN)).toBeNull();
    expect(withRun({ kcGenVersion: "gen.1.0.0" }, RUN)).toBeNull();
  });
});

describe("questionRunWriter", () => {
  it("keeps the run on the question row; the thread reads it back on that message, its blocks intact", async () => {
    const question = await insertUserTurnUnlessRepeat(THREAD, ask("3 hooks for meal prep"), "gen.1.0.0");
    await questionRunWriter(question)!(RUN);
    const [message] = await loadMessages(THREAD);
    expect(message!.blocks).toEqual([ask("3 hooks for meal prep")]);
    expect(message!.run).toEqual(RUN);
  });

  it("a later write replaces the earlier run", async () => {
    const question = await insertUserTurnUnlessRepeat(THREAD, ask("q"), "gen.1.0.0");
    const write = questionRunWriter(question)!;
    await write(RUN);
    await write({ ...RUN, ended: "failed" });
    expect((await loadMessages(THREAD))[0]!.run).toEqual({ ...RUN, ended: "failed" });
  });

  it("a write reaches the question row only: the chat's earlier rows and another chat's stay as they were", async () => {
    await insertMessage(THREAD, "user", [ask("an earlier question")], undefined, { run: { ...RUN, steps: [] } });
    await insertMessage(THREAD, "assistant", [ask("an earlier answer")], "gen.1.0.0", { steps: [STEP] });
    await insertMessage("thread-other", "user", [ask("another chat's question")], "gen.1.0.0");
    const question = await insertUserTurnUnlessRepeat(THREAD, ask("q"), "gen.1.0.0");
    const before = snapshot();
    await questionRunWriter(question)!(RUN);
    expectOnlyChanged(before, question.id);
    expect(db.tables.messages!.find((r) => r.id === question.id)!.body).toMatchObject({ run: RUN });
  });

  it("a same-text Retry reuses the row: the newer run restamps it and owns it; the first run's late writes never cover it", async () => {
    // Hooks, ideas and script keep running on the server after Stop, so run A can still write after
    // run B (the Retry, same question text, same row) has started.
    const runA: StoredRun = { skill: "hooks", startedAt: "2026-12-07T10:00:00.000Z", steps: [{ ...STEP, status: "active", words: "Looking through proven videos" }] };
    const runB: StoredRun = { skill: "hooks", startedAt: "2026-12-07T10:00:40.000Z", steps: [] };
    const questionA = await insertUserTurnUnlessRepeat(THREAD, ask("3 hooks for meal prep"), "gen.1.0.0");
    const writeA = questionRunWriter(questionA)!;
    await writeA(runA);

    const questionB = await insertUserTurnUnlessRepeat(THREAD, ask("3 hooks for meal prep"), "gen.1.0.0");
    expect(questionB.id).toBe(questionA.id);
    const writeB = questionRunWriter(questionB)!;
    await writeB(runB);
    // Restamped: the reopen window counts from the Retry (plan decision 8).
    expect((await loadMessages(THREAD))[0]!.run).toEqual(runB);

    // Run A ends late, failed: the row still holds run B, its blocks intact.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await writeA({ ...runA, steps: [{ ...runA.steps[0]!, status: "failed" }], ended: "failed" });
    warn.mockRestore();
    const [message] = await loadMessages(THREAD);
    expect(message!.run).toEqual(runB);
    expect(message!.blocks).toEqual([ask("3 hooks for meal prep")]);
    expect(db.tables.messages).toHaveLength(1);

    // Run B goes on writing.
    await writeB({ ...runB, steps: [STEP] });
    expect((await loadMessages(THREAD))[0]!.run).toEqual({ ...runB, steps: [STEP] });
  });

  it("a failed read of the stored run is logged and the write goes ahead: the row is this run's unless a newer run is seen", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const question = await insertUserTurnUnlessRepeat(THREAD, ask("q"), "gen.1.0.0");
    db.failOn("messages", "select");
    await questionRunWriter(question)!(RUN);
    expect((await loadMessages(THREAD))[0]!.run).toEqual(RUN);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("writing anyway"));
    warn.mockRestore();
  });

  it("no row, or a row without its body, gives no writer", () => {
    expect(questionRunWriter(null)).toBeUndefined();
    expect(questionRunWriter(undefined)).toBeUndefined();
    expect(questionRunWriter({ id: "m-1" })).toBeUndefined();
  });

  it("a failed write is logged, not thrown", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const question = await insertUserTurnUnlessRepeat(THREAD, ask("q"), "gen.1.0.0");
    db.failOn("messages", "update");
    await expect(questionRunWriter(question)!(RUN)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("a question the client stored (remix, explore): found, then kept", () => {
  const remixRun = (startedAt: string): StoredRun => ({ skill: "remix", startedAt, steps: [] });

  it("findRecentQuestion: the chat's latest question, when its run is this skill's and started inside the window", async () => {
    await insertMessage(THREAD, "user", [ask("https://www.tiktok.com/@x/video/1")], undefined, { run: remixRun(agoIso(5_000)) });
    expect(await findRecentQuestion(THREAD, "remix", 120_000)).toMatchObject({ run: { skill: "remix" } });
    expect(await findRecentQuestion(THREAD, "explore", 120_000)).toBeNull();
    expect(await findRecentQuestion(THREAD, "remix", 1_000)).toBeNull();
    expect(await findRecentQuestion("thread-other", "remix", 120_000)).toBeNull();
  });

  it("findRecentQuestion: a newer question without a run is not mistaken for the run's", async () => {
    await insertMessage(THREAD, "user", [ask("remix this")], undefined, { run: remixRun(agoIso(5_000)) });
    await insertMessage(THREAD, "user", [ask("and something else")]);
    expect(await findRecentQuestion(THREAD, "remix", 120_000)).toBeNull();
  });

  it("recentQuestionRunWriter: a first write before the question lands does nothing; once it lands the run is kept, on the row's own start", async () => {
    const write = recentQuestionRunWriter(THREAD, "remix");
    await write({ skill: "remix", startedAt: agoIso(0), steps: [] });
    expect(db.tables.messages).toHaveLength(0);
    const startedAt = agoIso(2_000);
    await insertMessage(THREAD, "user", [ask("remix this")], undefined, { run: remixRun(startedAt) });
    const step: RunStep = { id: "get", words: "Got the video", status: "done" };
    await write({ skill: "remix", startedAt: agoIso(0), steps: [step] });
    const [message] = await loadMessages(THREAD);
    expect(message!.blocks).toEqual([ask("remix this")]);
    expect(message!.run).toEqual({ skill: "remix", startedAt, steps: [step] });
  });

  it("findRecentQuestion: a question whose run ended, or one already answered, is not a run's", async () => {
    await insertMessage(THREAD, "user", [ask("remix this")], undefined, { run: { ...remixRun(agoIso(5_000)), ended: "failed" } });
    expect(await findRecentQuestion(THREAD, "remix", 120_000)).toBeNull();
    await insertMessage("thread-2", "user", [ask("remix that")], undefined, { run: remixRun(agoIso(5_000)) });
    await insertMessage("thread-2", "assistant", [ask("Here is the remix.")], "gen.1.0.0");
    expect(await findRecentQuestion("thread-2", "remix", 120_000)).toBeNull();
  });

  it("recentQuestionRunWriter: a second run's first write, before its question lands, leaves the previous run's question alone; its next write lands on its own", async () => {
    // The previous remix, 30 s ago, inside the window and still the chat's last message.
    const previous = await insertMessage(THREAD, "user", [ask("https://www.tiktok.com/@x/video/1")], undefined, { run: remixRun(agoIso(30_000)) });
    await insertMessage("thread-other", "user", [ask("another chat's question")], undefined, { run: remixRun(agoIso(0)) });
    const write = recentQuestionRunWriter(THREAD, "remix");
    const beforeFirst = snapshot();
    await write({ skill: "remix", startedAt: agoIso(0), steps: [] });
    expect(db.tables.messages).toEqual(beforeFirst);

    const startedAt = agoIso(500);
    const current = await insertMessage(THREAD, "user", [ask("https://www.tiktok.com/@x/video/2")], undefined, { run: remixRun(startedAt) });
    const beforeSecond = snapshot();
    const step: RunStep = { id: "get", words: "Got the video", status: "done" };
    await write({ skill: "remix", startedAt: agoIso(0), steps: [step] });
    expectOnlyChanged(beforeSecond, current.id);
    expect(db.tables.messages!.find((r) => r.id === previous.id)).toEqual(beforeFirst.find((r) => r.id === previous.id));
    const messages = await loadMessages(THREAD);
    expect(messages.find((m) => m.id === current.id)!.run).toEqual({ skill: "remix", startedAt, steps: [step] });
  });
});

describe("stampRecentVideoRun", () => {
  const testRun = (agoMs: number) => ({ skill: "test", startedAt: new Date(Date.now() - agoMs).toISOString(), steps: [] });

  it("the latest question, a video test begun inside the window: its run gets the id", async () => {
    await insertMessage(THREAD, "user", [ask("take.mp4")], undefined, { run: testRun(5_000) });
    expect(await stampRecentVideoRun(THREAD, "an-1", { retryMs: 0 })).toBe(true);
    expect((await loadMessages(THREAD))[0]!.run).toMatchObject({ skill: "test", analysisId: "an-1" });
  });

  it("the question lands after the first look: one retry finds it", async () => {
    const stamping = stampRecentVideoRun(THREAD, "an-2", { retryMs: 30 });
    await new Promise((r) => setTimeout(r, 5));
    await insertMessage(THREAD, "user", [ask("take.mp4")], undefined, { run: testRun(0) });
    expect(await stamping).toBe(true);
    expect((await loadMessages(THREAD))[0]!.run!.analysisId).toBe("an-2");
  });

  it("the latest question at the first look is a previous run's, already stamped (a failed test, sent again): the retry finds this run's own", async () => {
    const previous = await insertMessage(THREAD, "user", [ask("take.mp4")], undefined, { run: { ...testRun(20_000), analysisId: "an-prev" } });
    const stamping = stampRecentVideoRun(THREAD, "an-new", { retryMs: 30 });
    await new Promise((r) => setTimeout(r, 5));
    const current = await insertMessage(THREAD, "user", [ask("take.mp4")], undefined, { run: testRun(0) });
    expect(await stamping).toBe(true);
    const messages = await loadMessages(THREAD);
    expect(messages.find((m) => m.id === previous.id)!.run!.analysisId).toBe("an-prev");
    expect(messages.find((m) => m.id === current.id)!.run!.analysisId).toBe("an-new");
  });

  it("never stamps: a run older than the window, a latest question that is not a video test, a run already stamped, no question", async () => {
    expect(await stampRecentVideoRun(THREAD, "an-0", { retryMs: 0 })).toBe(false);
    await insertMessage(THREAD, "user", [ask("old take")], undefined, { run: testRun(VIDEO_STAMP_WINDOW_MS + 5_000) });
    expect(await stampRecentVideoRun(THREAD, "an-3", { retryMs: 0 })).toBe(false);
    await insertMessage(THREAD, "user", [ask("hooks")], "gen.1.0.0", { run: RUN });
    expect(await stampRecentVideoRun(THREAD, "an-4", { retryMs: 0 })).toBe(false);
    await insertMessage(THREAD, "user", [ask("take.mp4")], undefined, { run: { ...testRun(1_000), analysisId: "an-5" } });
    expect(await stampRecentVideoRun(THREAD, "an-6", { retryMs: 0 })).toBe(false);
    const runs = (await loadMessages(THREAD)).map((m) => m.run?.analysisId ?? null);
    expect(runs).toEqual([null, null, "an-5"]);
  });

  it("never a question with an answer after it: a video test whose card already landed is left alone", async () => {
    await insertMessage(THREAD, "user", [ask("take.mp4")], undefined, { run: testRun(5_000) });
    await insertMessage(THREAD, "assistant", [ask("Here is how it went.")], "gen.1.0.0");
    const before = snapshot();
    expect(await stampRecentVideoRun(THREAD, "an-7", { retryMs: 0 })).toBe(false);
    expect(db.tables.messages).toEqual(before);
  });

  it("writes the question's row only, its blocks and start intact: earlier rows and another chat's stay as they were", async () => {
    await insertMessage(THREAD, "user", [ask("an earlier take")], undefined, { run: { ...testRun(40_000), analysisId: "an-old" } });
    await insertMessage(THREAD, "assistant", [ask("an earlier answer")], "gen.1.0.0");
    await insertMessage("thread-other", "user", [ask("another chat's take")], undefined, { run: testRun(1_000) });
    const run = testRun(2_000);
    const question = await insertMessage(THREAD, "user", [ask("take.mp4")], undefined, { run });
    const before = snapshot();
    expect(await stampRecentVideoRun(THREAD, "an-8", { retryMs: 0 })).toBe(true);
    expectOnlyChanged(before, question.id);
    const stamped = (await loadMessages(THREAD)).find((m) => m.id === question.id)!;
    expect(stamped.blocks).toEqual([ask("take.mp4")]);
    expect(stamped.run).toEqual({ ...run, analysisId: "an-8" });
  });

  it("a failed read or write is logged, never thrown, and reports no stamp", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await insertMessage(THREAD, "user", [ask("take.mp4")], undefined, { run: testRun(5_000) });
    db.failOn("messages", "update");
    await expect(stampRecentVideoRun(THREAD, "an-9", { retryMs: 0 })).resolves.toBe(false);
    expect((await loadMessages(THREAD))[0]!.run).not.toHaveProperty("analysisId");
    db.failOn("messages", "select");
    await expect(stampRecentVideoRun(THREAD, "an-10", { retryMs: 0 })).resolves.toBe(false);
    (createServiceClient as Mock).mockImplementationOnce(() => {
      throw new Error("no service client");
    });
    await expect(stampRecentVideoRun(THREAD, "an-11", { retryMs: 0 })).resolves.toBe(false);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });
});

describe("insertMessage / insertMessageOnce / loadMessages carry steps and runs", () => {
  it("an answer stored with its steps reads them back; one stored without has no steps key", async () => {
    await insertMessage(THREAD, "assistant", [ask("Here are three.")], "gen.1.0.0", { steps: [STEP] });
    await insertMessage(THREAD, "assistant", [ask("And one more.")], "gen.1.0.0");
    const [withSteps, without] = await loadMessages(THREAD);
    expect(db.tables.messages![0]!.body).toEqual({ kcGenVersion: "gen.1.0.0", blocks: [ask("Here are three.")], steps: [STEP] });
    expect(withSteps!.steps).toEqual([STEP]);
    expect(without).not.toHaveProperty("steps");
    expect(without).not.toHaveProperty("run");
    expect(db.tables.messages![1]!.body).toEqual({ kcGenVersion: "gen.1.0.0", blocks: [ask("And one more.")] });
  });

  it("a row written once at a chosen id (the chat's turn rows) carries steps the same way", async () => {
    await insertMessageOnce("row-1", THREAD, "assistant", [ask("Five hooks are up.")], "gen.1.0.0", { steps: [STEP] });
    expect((await loadMessages(THREAD))[0]!.steps).toEqual([STEP]);
  });

  it("a question stored with a run and no stamp keeps the object form", async () => {
    const run: StoredRun = { skill: "remix", startedAt: RUN.startedAt, steps: [] };
    await insertMessage(THREAD, "user", [ask("remix this")], undefined, { run });
    expect(db.tables.messages![0]!.body).toEqual({ blocks: [ask("remix this")], run });
    expect((await loadMessages(THREAD))[0]!.run).toEqual(run);
  });

  it("no extras, or empty steps: the body is exactly as before", async () => {
    await insertMessage(THREAD, "user", [ask("hi")]);
    await insertMessage(THREAD, "assistant", [ask("x")], "gen.1.0.0", { steps: [] });
    expect(db.tables.messages![0]!.body).toEqual([ask("hi")]);
    expect(db.tables.messages![1]!.body).toEqual({ kcGenVersion: "gen.1.0.0", blocks: [ask("x")] });
  });

  it("writeAnswerSteps: steps attached to a row already written (a chat turn with no text row)", async () => {
    const { row } = await insertMessageOnce("run-row", THREAD, "assistant", [ask("cards")], "gen.1.0.0");
    await writeAnswerSteps(row, [STEP]);
    const [message] = await loadMessages(THREAD);
    expect(message!.blocks).toEqual([ask("cards")]);
    expect(message!.steps).toEqual([STEP]);
  });

  it("writeAnswerSteps reaches its own row only", async () => {
    await insertMessage(THREAD, "user", [ask("q")], undefined, { run: { ...RUN, steps: [] } });
    await insertMessage("thread-other", "assistant", [ask("another chat's answer")], "gen.1.0.0");
    const { row } = await insertMessageOnce("run-row", THREAD, "assistant", [ask("cards")], "gen.1.0.0");
    await insertMessage(THREAD, "assistant", [ask("a later row")], "gen.1.0.0");
    const before = snapshot();
    await writeAnswerSteps(row, [STEP]);
    expectOnlyChanged(before, "run-row");
    expect(db.tables.messages!.find((r) => r.id === "run-row")!.body).toMatchObject({ steps: [STEP] });
  });
});

describe("rows stored before steps existed still load", () => {
  const row = (id: string, role: string, body: unknown, second: number) => ({
    id,
    thread_id: THREAD,
    role,
    body,
    created_at: new Date(Date.UTC(2025, 5, 1, 0, 0, second)).toISOString(),
  });

  it("a bare blocks array and a { kcGenVersion, blocks } wrapper load as before, with no run or steps key", async () => {
    db.tables.messages!.push(
      row("old-1", "user", [ask("an old question")], 1),
      row("old-2", "assistant", { kcGenVersion: "gen.0.9.0", blocks: [ask("an old answer")] }, 2),
    );
    const messages = await loadMessages(THREAD);
    expect(messages.map((m) => m.blocks)).toEqual([[ask("an old question")], [ask("an old answer")]]);
    for (const m of messages) {
      expect(m).not.toHaveProperty("run");
      expect(m).not.toHaveProperty("steps");
    }
  });

  it("a malformed run or steps is dropped; the blocks still load", async () => {
    db.tables.messages!.push(
      row("bad-1", "user", { blocks: [ask("q")], run: { skill: "hooks" } }, 1),
      row("bad-2", "assistant", { blocks: [ask("a")], steps: [{ id: "x" }, "nope"] }, 2),
    );
    const [question, answer] = await loadMessages(THREAD);
    expect(question!.blocks).toEqual([ask("q")]);
    expect(question).not.toHaveProperty("run");
    expect(answer!.blocks).toEqual([ask("a")]);
    expect(answer).not.toHaveProperty("steps");
  });
});

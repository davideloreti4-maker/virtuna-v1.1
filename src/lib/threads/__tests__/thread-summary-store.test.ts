/**
 * thread-summary-store.test.ts — the rolling summary's reads and writes, against the in-memory store
 * (the database is the I/O boundary; the helpers run for real).
 */
import { describe, expect, it } from "vitest";
import { fakeMessagesDb } from "./fake-messages-db";
import {
  fetchThreadSummaries,
  insertThreadSummary,
  readThreadSummaries,
  SUMMARIES_READ,
} from "@/lib/threads/thread-summary-store";

const row = (n: number, thread_id = "t1") => ({
  thread_id,
  path_key: "a".repeat(64),
  folded_rows: n,
  through_row_id: `r${n}`,
  summary: `summary ${n}`,
  model: "qwen3.8-flash",
});

describe("thread summary store", () => {
  it("reads a thread's newest summaries first, at most SUMMARIES_READ, and no other thread's", async () => {
    const db = fakeMessagesDb();
    for (let n = 1; n <= SUMMARIES_READ + 2; n++) await insertThreadSummary(row(n), db.client as never);
    await insertThreadSummary(row(99, "other"), db.client as never);
    const got = await readThreadSummaries(db.client as never, "t1");
    expect(got.map((r) => r.folded_rows)).toEqual([7, 6, 5, 4, 3]);
    expect(got[0]).toMatchObject({ thread_id: "t1", summary: "summary 7", path_key: "a".repeat(64) });
  });

  it("a failed read is no summary, never an error", async () => {
    const db = fakeMessagesDb();
    await insertThreadSummary(row(1), db.client as never);
    db.failOn("thread_summaries", "select");
    await expect(readThreadSummaries(db.client as never, "t1")).resolves.toEqual([]);
  });

  it("fetchThreadSummaries: a failed read throws, naming the thread (the fold stops on it)", async () => {
    const db = fakeMessagesDb();
    await insertThreadSummary(row(1), db.client as never);
    db.failOn("thread_summaries", "select");
    await expect(fetchThreadSummaries(db.client as never, "t1")).rejects.toThrow("thread_id=t1");
  });

  it("a failed insert throws, naming the thread", async () => {
    const db = fakeMessagesDb();
    db.failOn("thread_summaries", "insert");
    await expect(insertThreadSummary(row(1), db.client as never)).rejects.toThrow("thread_id=t1");
    expect(db.tables.thread_summaries ?? []).toEqual([]);
  });
});

/**
 * route-thread-summary.test.ts — the rolling summary through the real route and loop (spec
 * 2026-12-08-chat-rolling-summary-design.md §4, §5.1), with only the I/O faked (turn-harness.ts).
 */
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { db, foldRequests, kept, lastRequest, order, post, readAll, script, scriptFold, seedTurn, settle, stateOf, textRound } from "./turn-harness";
import { QWEN_UTILITY_MODEL } from "@/lib/engine/qwen/models";
import { pathKey } from "@/lib/threads/thread-summary";
import { resolveVersions } from "@/lib/threads/turn-versions";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const T1 = "40000000-0000-4000-8000-000000000001";
const T2 = "40000000-0000-4000-8000-000000000002";

/** `count` finished exchanges, question i answered by answer i. */
function seedExchanges(count: number, from = 0) {
  for (let i = from; i < from + count; i++) seedTurn(uid(i), { ask: `question ${i}`, answer: `answer ${i}` });
}
const messages = () => lastRequest().messages as Array<{ role: string; content: unknown }>;
const summaries = () => db().tables.thread_summaries ?? [];
const settleWork = () => Promise.all(kept);
const blocksOf = (r: Record<string, unknown>) => ((r.body as { blocks?: Array<{ type: string; props: unknown }> }).blocks ?? []);
const storedPath = () =>
  resolveVersions(
    [...db().tables.messages!]
      .sort((a, b) => (String(a.created_at) < String(b.created_at) ? -1 : 1))
      .map((r) => ({ id: String(r.id), role: String(r.role), blocks: blocksOf(r) })),
  ).rows;

describe("the rolling summary in the chat route", () => {
  it("a turn that takes the tail past 30 entries folds the oldest turns after it is delivered", async () => {
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    onTestFinished(() => logs.mockRestore());
    seedExchanges(16);
    scriptFold(["The creator's dog is Biscuit; they film on Tuesdays."]);
    script([textRound("Noted.")]);
    await readAll(await post({ ask: "question 16", turnId: T1 }));
    await settleWork();

    // One line per model call: how it ended and what it cost, for the live sample (spec §10.2).
    const answered = logs.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("thread summary: model answered"));
    expect(answered).toHaveLength(1);
    for (const field of ['"finishReason":"stop"', '"promptTokens":1000', '"completionTokens":100']) expect(answered[0]).toContain(field);

    expect(foldRequests()).toHaveLength(1);
    expect(foldRequests()[0]).toMatchObject({ model: QWEN_UTILITY_MODEL, enable_thinking: false });
    const input = JSON.stringify(foldRequests()[0]!.messages);
    expect(input).toContain("question 0");
    expect(input).not.toContain("question 16");
    expect(summaries()).toHaveLength(1);
    expect(summaries()[0]).toMatchObject({ folded_rows: 14, through_row_id: `${uid(6)}-a`, path_key: pathKey(storedPath().slice(0, 14)) });
  });

  it("the next turn reads the summary as the note after the system message, then the turns after its coverage", async () => {
    seedExchanges(16);
    scriptFold(["The creator's dog is Biscuit; they film on Tuesdays."]);
    script([textRound("Noted.")]);
    await readAll(await post({ ask: "question 16", turnId: T1 }));
    await settleWork();

    script([textRound("Biscuit, and Tuesdays.")]);
    await readAll(await post({ ask: "what's my dog's name?", turnId: T2 }));
    const m = messages();
    expect(m[0]!.role).toBe("system");
    expect(m[1]!.role).toBe("user");
    expect(String(m[1]!.content)).toMatch(/^\[Earlier in this chat/);
    expect(String(m[1]!.content)).toContain("Biscuit");
    expect(m[2]).toEqual({ role: "user", content: "question 7" });
    expect(JSON.stringify(m)).not.toContain("question 6\"");
    // 20 entries after the coverage, the note, the system message and the ask.
    expect(m).toHaveLength(23);
  });

  it("a summary that does not match the current path is ignored", async () => {
    seedExchanges(12);
    db().tables.thread_summaries = [
      { id: "s1", thread_id: "thread-1", path_key: "f".repeat(64), folded_rows: 4, through_row_id: `${uid(1)}-a`, summary: "STALE SUMMARY", model: "qwen3.8-flash", created_at: "2026-12-08T00:00:00.000Z" },
    ];
    script([textRound("ok")]);
    await readAll(await post({ ask: "next", turnId: T1 }));
    expect(JSON.stringify(messages())).not.toContain("STALE SUMMARY");
    expect(messages()[1]).toEqual({ role: "user", content: "question 0" });
  });

  it("a short chat: no fold call, no row, the prior turns as before", async () => {
    seedExchanges(5);
    script([textRound("ok")]);
    await readAll(await post({ ask: "next", turnId: T1 }));
    await settleWork();
    expect(foldRequests()).toEqual([]);
    expect(summaries()).toEqual([]);
    expect(messages()).toHaveLength(12);
  });

  it("a failed fold changes nothing the creator sees and stores nothing", async () => {
    seedExchanges(16);
    scriptFold([new Error("DashScope 500")]);
    script([textRound("Noted.")]);
    const body = await readAll(await post({ ask: "question 16", turnId: T1 }));
    await settleWork();
    expect(foldRequests()).toHaveLength(1);
    expect(body).toContain("event: done");
    expect(summaries()).toEqual([]);
  });

  it("the fold runs after the stream closes: the reply has ended while the fold is still out (§5.1)", async () => {
    seedExchanges(16);
    let release!: (reply: string) => void;
    scriptFold([new Promise<string>((r) => (release = r))]);
    script([textRound("Noted.")]);
    const body = readAll(await post({ ask: "question 16", turnId: T1 }));
    try {
      await vi.waitFor(() => expect(foldRequests()).toHaveLength(1));
      await settle();
      // The fold's model call is out and held; the creator's reply has already ended.
      expect(await stateOf(Promise.all(kept))).toBe("pending");
      expect(await stateOf(body)).toBe("resolved");
      expect(await body).toMatch(/event: done\ndata: \{\}\n\n$/);
      expect(summaries()).toEqual([]);
    } finally {
      release("The creator's dog is Biscuit; they film on Tuesdays.");
    }
    await settleWork();
    expect(summaries()).toHaveLength(1);
  });

  it("a persona turn reads no summary, sends no note and never folds (§4.5)", async () => {
    seedExchanges(22);
    // A summary valid for the open chat's path, with 32 entries after its coverage: a fold would be due there.
    db().tables.thread_summaries = [
      { id: "s1", thread_id: "thread-1", path_key: pathKey(storedPath().slice(0, 12)), folded_rows: 12, through_row_id: `${uid(5)}-a`, summary: "VALID SUMMARY", model: "qwen3.8-flash", created_at: "2026-12-08T00:00:00.000Z" },
    ];
    scriptFold(["NEVER ASKED"]);
    script([textRound("I stopped at the first line.")]);
    const body = await readAll(
      await post({
        ask: "why did you stop?",
        turnId: T1,
        personaGrounding: {
          archetype: "saver",
          reactionToConcept: { verdict: "stop", quote: "I'd save this for my next night shift." },
          conceptText: "Meal prep for the hours nobody feeds you.",
        },
      }),
    );
    await settleWork();
    expect(body).toContain("event: done");
    // The persona path really ran: its in-voice system prompt went to the model.
    expect(String(messages()[0]!.content)).toContain("Archetype: saver.");
    expect(order).not.toContain("db:thread_summaries");
    expect(JSON.stringify(messages())).not.toContain("VALID SUMMARY");
    expect(JSON.stringify(messages())).not.toContain("Earlier in this chat");
    expect(foldRequests()).toEqual([]);
  });

  it("CHAT_THREAD_SUMMARY=false: today's last 20 entries, no summary read, no fold", async () => {
    vi.stubEnv("CHAT_THREAD_SUMMARY", "false");
    seedExchanges(16);
    const p = () => storedPath();
    db().tables.thread_summaries = [
      { id: "s1", thread_id: "thread-1", path_key: pathKey(p().slice(0, 12)), folded_rows: 12, through_row_id: `${uid(5)}-a`, summary: "VALID SUMMARY", model: "qwen3.8-flash", created_at: "2026-12-08T00:00:00.000Z" },
    ];
    script([textRound("ok")]);
    await readAll(await post({ ask: "question 16", turnId: T1 }));
    await settleWork();
    expect(JSON.stringify(messages())).not.toContain("VALID SUMMARY");
    expect(messages()).toHaveLength(22);
    expect(messages()[1]).toEqual({ role: "user", content: "question 6" });
    expect(foldRequests()).toEqual([]);
  });

  it("a Try again of the last turn keeps the summary and leaves the replaced answer out", async () => {
    seedExchanges(16);
    seedTurn(uid(16), { ask: "question 16", answer: "OLD ANSWER 16" });
    const p = storedPath();
    db().tables.thread_summaries = [
      { id: "s1", thread_id: "thread-1", path_key: pathKey(p.slice(0, 12)), folded_rows: 12, through_row_id: `${uid(5)}-a`, summary: "VALID SUMMARY", model: "qwen3.8-flash", created_at: "2026-12-08T00:00:00.000Z" },
    ];
    script([textRound("New answer.")]);
    await readAll(await post({ ask: "question 16", turnId: T1, replaces: uid(16) }));
    expect(String(messages()[1]!.content)).toContain("VALID SUMMARY");
    expect(JSON.stringify(messages())).not.toContain("OLD ANSWER 16");
  });
});

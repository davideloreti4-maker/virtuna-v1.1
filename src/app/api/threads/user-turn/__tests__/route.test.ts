/**
 * /api/threads/user-turn stores a client-sent question; with `skill` (remix, explore, a video test) it
 * names the run the question starts, at once (spec 2026-12-07 §3.3b), so a reload mid-run waits on the
 * right run. With `retry` (the composer's Retry of a remix or explore run) the same question row's run
 * starts again, on the server's clock (plan decision 8), so the Retry's progress is kept on it. The
 * database is the in-memory stand-in; the message helpers run for real.
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/http/csrf-guard", () => ({ csrfGuard: vi.fn(() => null) }));
vi.mock("@/lib/threads/threads", () => ({
  createOpenThreadLazy: vi.fn().mockResolvedValue({ id: "t1" }),
  setThreadTitleIfEmpty: vi.fn().mockResolvedValue(false),
}));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { insertMessage } from "@/lib/threads/messages";
import { POST } from "../route";

let db: FakeMessagesDb;
const post = (body: unknown) =>
  POST(new Request("http://localhost/api/threads/user-turn", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));
type Body = { blocks: unknown[]; run: { skill: string; startedAt: string; steps: unknown[]; ended?: string } };
const LINK = "https://www.tiktok.com/@x/video/1";
const ask = (text: string) => [{ type: "markdown", props: { text } }];

beforeEach(() => {
  vi.clearAllMocks();
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
  (createClient as Mock).mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1" } } }) } });
});

describe("POST /api/threads/user-turn", () => {
  it("a question with a skill names its run at once", async () => {
    const res = await post({ text: LINK, skill: "remix" });
    expect(res.status).toBe(200);
    const body = db.tables.messages![0]!.body as Body;
    expect(body.blocks).toEqual([{ type: "markdown", props: { text: LINK } }]);
    expect(body.run.skill).toBe("remix");
    expect(body.run.steps).toEqual([]);
    expect(Number.isFinite(Date.parse(body.run.startedAt))).toBe(true);
  });

  it("without a skill, or with one this door does not start, the body is exactly as before", async () => {
    await post({ text: "plain" });
    await post({ text: "hooks please", skill: "hooks" });
    expect(db.tables.messages!.map((m) => m.body)).toEqual([
      [{ type: "markdown", props: { text: "plain" } }],
      [{ type: "markdown", props: { text: "hooks please" } }],
    ]);
  });

  it("a send with a skill is a new question each time, even with the same words (only a Retry restarts one)", async () => {
    await post({ text: LINK, skill: "remix" });
    await post({ text: LINK, skill: "remix" });
    expect(db.tables.messages).toHaveLength(2);
  });
});

describe("POST /api/threads/user-turn — a Retry restarts its question's run", () => {
  it("the failed question, still the chat's last message: the same row, a new start, no steps, not ended", async () => {
    const before = new Date(Date.now() - 60_000).toISOString();
    const failed = { skill: "remix", startedAt: before, steps: [{ id: "get", words: "Getting the video", status: "failed" as const }], ended: "failed" as const };
    await insertMessage("t1", "user", ask(LINK), undefined, { run: failed });

    const res = await post({ text: LINK, skill: "remix", retry: true });

    expect(res.status).toBe(200);
    expect(db.tables.messages).toHaveLength(1);
    const body = db.tables.messages![0]!.body as Body;
    expect(body.blocks).toEqual(ask(LINK));
    expect(body.run.skill).toBe("remix");
    expect(body.run.steps).toEqual([]);
    expect(body.run.ended).toBeUndefined();
    expect(Date.parse(body.run.startedAt)).toBeGreaterThan(Date.parse(before));
    expect(Date.now() - Date.parse(body.run.startedAt)).toBeLessThan(5_000);
  });

  it("a question stored in the bare form (before runs were named) gains its run in the object form", async () => {
    await insertMessage("t1", "user", ask("app promo"));
    await post({ text: "app promo", skill: "explore", retry: true });
    expect(db.tables.messages).toHaveLength(1);
    const body = db.tables.messages![0]!.body as Body;
    expect(body.blocks).toEqual(ask("app promo"));
    expect(body.run).toMatchObject({ skill: "explore", steps: [] });
  });

  it("the question is not the chat's last message (its first store was lost): it is stored, with its run", async () => {
    await insertMessage("t1", "user", ask("earlier"));
    await insertMessage("t1", "assistant", ask("An answer."));
    await post({ text: LINK, skill: "remix", retry: true });
    expect(db.tables.messages).toHaveLength(3);
    const body = db.tables.messages![2]!.body as Body;
    expect(body.blocks).toEqual(ask(LINK));
    expect(body.run).toMatchObject({ skill: "remix", steps: [] });
    // The rows before it are untouched.
    expect(db.tables.messages![0]!.body).toEqual(ask("earlier"));
  });

  it("`retry` without a run skill is an ordinary store, as before", async () => {
    await insertMessage("t1", "user", ask("plain"));
    await post({ text: "plain", retry: true });
    expect(db.tables.messages!.map((m) => m.body)).toEqual([ask("plain"), ask("plain")]);
  });
});

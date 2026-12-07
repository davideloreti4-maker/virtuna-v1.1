import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";
import { POST } from "../route";

const T = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const Q0 = "10000000-0000-4000-8000-000000000000";
const Q1 = "20000000-0000-4000-8000-000000000000";
const Q2 = "30000000-0000-4000-8000-000000000000";

let store: FakeMessagesDb;
let user: { id: string } | null;

beforeEach(() => {
  store = fakeMessagesDb();
  user = { id: "u1" };
  store.tables.threads!.push({ id: T, user_id: "u1", updated_at: "before" });
  (createClient as Mock).mockResolvedValue({ ...store.client, auth: { getUser: async () => ({ data: { user } }) } });
  (createServiceClient as Mock).mockReturnValue(store.client);
  const md = (text: string, replaces?: string) => [{ type: "markdown", props: replaces ? { text, replaces } : { text } }];
  const rows: Array<[string, "user" | "assistant", unknown[]]> = [
    [Q0, "user", md("what is a hook?")],
    ["a0", "assistant", md("The first line.")],
    [Q1, "user", md("best time to post?")],
    ["a1", "assistant", md("Evenings.")],
    [Q2, "user", md("best time to post?", Q1)],
    ["a2", "assistant", md("Mornings.")],
  ];
  rows.forEach(([id, role, body], i) =>
    store.tables.messages!.push({ id, thread_id: T, role, body, created_at: new Date(Date.UTC(2025, 0, 1, 0, 0, i)).toISOString() }),
  );
});

const post = (threadId: string, body: unknown) =>
  POST(
    new Request(`http://localhost/api/threads/${threadId}/turn-choice`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: threadId }) },
  );
const choices = () => store.tables.messages!.filter((r) => JSON.stringify(r.body).includes("turn-choice"));

describe("POST /api/threads/[id]/turn-choice (chat regenerate and edit §5.2)", () => {
  it("writes the choice of an older version of the last turn, without moving the chat up the list", async () => {
    const res = await post(T, { chosen: Q1 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, written: true });
    expect(choices()).toHaveLength(1);
    expect(store.tables.threads![0]!.updated_at).toBe("before");
  });

  it("a version already current writes nothing", async () => {
    expect(await (await post(T, { chosen: Q2 })).json()).toEqual({ ok: true, written: false });
    expect(choices()).toHaveLength(0);
  });

  it("refuses a question that is not a version of the last turn (409) and a chosen that is not a uuid (400)", async () => {
    expect((await post(T, { chosen: Q0 })).status).toBe(409);
    expect((await post(T, { chosen: "q1" })).status).toBe(400);
    expect(choices()).toHaveLength(0);
  });

  it("someone else's chat is not found; a signed-out request is refused", async () => {
    user = { id: "u2" };
    expect((await post(T, { chosen: Q1 })).status).toBe(404);
    user = null;
    expect((await post(T, { chosen: Q1 })).status).toBe(401);
    expect(choices()).toHaveLength(0);
  });
});

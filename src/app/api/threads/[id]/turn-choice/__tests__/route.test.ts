import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));
// The shared limiter's store (Upstash) is the boundary: its SDK is stood in, `rateLimitGuard` runs for real.
// Upstash env stays unset except in the rate-limit test (the guard then fails open).
const limiter = vi.hoisted(() => ({
  answer: { success: true, limit: 20, remaining: 19, reset: 0 },
  prefixes: [] as string[],
  calls: [] as string[],
}));
vi.mock("@upstash/redis", () => ({ Redis: class {} }));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow() {
      return {};
    }
    constructor(opts: { prefix: string }) {
      limiter.prefixes.push(opts.prefix);
    }
    async limit(id: string) {
      limiter.calls.push(id);
      return limiter.answer;
    }
  },
}));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";
import { loadMessages } from "@/lib/threads/messages";
import { resolveVersions } from "@/lib/threads/turn-versions";
import { POST } from "../route";

const T = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const Q0 = "10000000-0000-4000-8000-000000000000";
const Q1 = "20000000-0000-4000-8000-000000000000";
const Q2 = "30000000-0000-4000-8000-000000000000";
const Q3 = "40000000-0000-4000-8000-000000000000";

let store: FakeMessagesDb;
let user: { id: string } | null;
let md: (text: string, replaces?: string) => unknown[];

beforeEach(() => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  limiter.answer = { success: true, limit: 20, remaining: 19, reset: 0 };
  store = fakeMessagesDb();
  user = { id: "u1" };
  store.tables.threads!.push({ id: T, user_id: "u1", updated_at: "before" });
  (createClient as Mock).mockResolvedValue({ ...store.client, auth: { getUser: async () => ({ data: { user } }) } });
  (createServiceClient as Mock).mockReturnValue(store.client);
  md = (text: string, replaces?: string) => [{ type: "markdown", props: replaces ? { text, replaces } : { text } }];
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

afterEach(() => vi.unstubAllEnvs());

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
    const res = await post(T, { chosen: Q1, newest: Q2 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, written: true });
    expect(choices()).toHaveLength(1);
    expect(store.tables.threads![0]!.updated_at).toBe("before");
  });

  it("a version already current writes nothing", async () => {
    expect(await (await post(T, { chosen: Q2, newest: Q2 })).json()).toEqual({ ok: true, written: false });
    expect(choices()).toHaveLength(0);
  });

  it("refuses a question that is not a version of the last turn (409) and a chosen that is not a uuid (400)", async () => {
    expect((await post(T, { chosen: Q0, newest: Q2 })).status).toBe(409);
    expect((await post(T, { chosen: "q1", newest: Q2 })).status).toBe(400);
    expect(choices()).toHaveLength(0);
  });

  // #680 follow-up: a flip names the newest version the screen held. A newer one stored since (a Try again
  // pressed while the flip was in flight, or one from another tab) refuses it, so the run writing that
  // version keeps its late rows in it.
  it("refuses a flip made before a newer version was stored (409): the newest version stays current and keeps its late rows", async () => {
    const at = (s: number) => new Date(Date.UTC(2025, 0, 1, 0, 1, s)).toISOString();
    store.tables.messages!.push({ id: Q3, thread_id: T, role: "user", body: md("best time to post?", Q1), created_at: at(0) });
    const res = await post(T, { chosen: Q1, newest: Q2 });
    expect(res.status).toBe(409);
    expect(choices()).toHaveLength(0);

    // The Try again's answer lands after the refused flip: it is the newest version's.
    store.tables.messages!.push({ id: "a3", thread_id: T, role: "assistant", body: md("Noon."), created_at: at(1) });
    const { last } = resolveVersions(await loadMessages(T));
    expect(last?.members.map((m) => m.userRowId)).toEqual([Q1, Q2, Q3]);
    expect(last?.current).toBe(2);
    expect(last?.members[2]!.rows.map((r) => r.id)).toEqual([Q3, "a3"]);
    expect(last?.members[0]!.rows.map((r) => r.id)).toEqual([Q1, "a1"]);
  });

  it("a flip that names the newest version stored is written, even when the version shown is an older one", async () => {
    const at = (s: number) => new Date(Date.UTC(2025, 0, 1, 0, 1, s)).toISOString();
    store.tables.messages!.push({ id: Q3, thread_id: T, role: "user", body: md("best time to post?", Q1), created_at: at(0) });
    expect(await (await post(T, { chosen: Q2, newest: Q3 })).json()).toEqual({ ok: true, written: true });
    expect(resolveVersions(await loadMessages(T)).last?.current).toBe(1);
  });

  it("refuses a flip with no newest, or a newest that is not a uuid (400)", async () => {
    expect((await post(T, { chosen: Q1 })).status).toBe(400);
    expect((await post(T, { chosen: Q1, newest: "q2" })).status).toBe(400);
    expect(choices()).toHaveLength(0);
  });

  // final review 2026-12-08: a body of `null` is a bad request, not a crash.
  it("refuses a null body (400), and a body with no chosen", async () => {
    expect((await post(T, null)).status).toBe(400);
    expect((await post(T, {})).status).toBe(400);
    expect(choices()).toHaveLength(0);
  });

  it("is rate limited per user: a refused request gets 429 and writes nothing", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
    limiter.answer = { success: false, limit: 20, remaining: 0, reset: Date.now() + 30_000 };
    const res = await post(T, { chosen: Q1, newest: Q2 });
    expect(res.status).toBe(429);
    expect(limiter.calls).toEqual(["u1"]);
    expect(limiter.prefixes).toEqual(["rl:tools:turn-choice"]);
    expect(choices()).toHaveLength(0);
  });

  it("someone else's chat is not found; a signed-out request is refused", async () => {
    user = { id: "u2" };
    expect((await post(T, { chosen: Q1, newest: Q2 })).status).toBe(404);
    user = null;
    expect((await post(T, { chosen: Q1, newest: Q2 })).status).toBe(401);
    expect(choices()).toHaveLength(0);
  });
});

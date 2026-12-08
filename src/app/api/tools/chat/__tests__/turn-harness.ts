/**
 * turn-harness.ts — runs POST /api/tools/chat for real, with only its I/O faked (turn durability
 * plan, Task 6). Import it FIRST in a test file: its `vi.mock` calls must register before the route.
 *
 * Real: the route, the agent loop, the block registry, the message helpers (writing to the in-memory
 * `fake-messages-db`), the stop flags (the dev map) and the turn control.
 * Faked at the boundary: the Supabase clients (the fake store), the thread lookup, the Qwen client
 * (scripted rounds, see `script` / `hold` / `failRound`), the credit ledger, the hooks and ideas skills'
 * engines (each keeps its real name, schema and price), and `keepAlive` (collects the work).
 */
import { beforeEach, afterEach, vi, type Mock } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { turnStatusBlock } from "@/lib/tools/blocks";
import type { StreamChunk } from "@/lib/tools/chat-agent-loop";

/** The slice of a skill run's context the harness's runs report through. */
type RunContext = {
  onStage?: (name: string, status: "active" | "done") => void;
  onSource?: (proof: unknown) => void;
  /** The grounding seam's find report (the videos the pick compared), as the route's context takes it. */
  onFind?: (find: { carried: boolean; items: Array<{ kind: "video" | "profile" | "frame"; image?: string | null; label?: string | null }> }) => void;
};

const shared = vi.hoisted(() => ({
  ledger: [] as Array<{ action: string }>,
  kept: [] as Promise<unknown>[],
  /** The order of a request's first steps: `keepAlive`, the auth client, and every table it touches. */
  order: [] as string[],
  /** Called while the hooks skill runs (see `failRunWrite`, `holdRunWrite`). */
  onRun: null as (() => void) | null,
  /** The args each hooks run was handed, in order (what the loop passes the engine: topic, anchor, cards). */
  hookRuns: [] as unknown[],
  /** The args each ideas run was handed, in order. */
  ideaRuns: [] as unknown[],
  /** The next hooks run waits here before it returns (see `holdRun`). */
  runHold: null as { reached: () => void; gate: Promise<void> } | null,
  /** What the next hooks runs report through their context, before and after their hold (`reportRun`). */
  runReport: { before: null as ((ctx: RunContext) => void) | null, after: null as ((ctx: RunContext) => void) | null },
  /** The next hooks runs return no card (see `runMakesNoCard`). */
  noCard: false,
  /** The next `threads` touch (the second half of a message write) waits here (see `holdRunWrite`). */
  writeHold: null as { reached: () => void; gate: Promise<void> } | null,
  /** A hook card as the hooks runner returns one (registry-valid, so the real write boundary takes it). */
  HOOK_CARD: {
    type: "hook-card",
    props: {
      hookLine: "The cafeteria locks at 2am. My shift ends at 7.",
      audienceArchetype: "night-shift nurses",
      mechanism: "a concrete stake in the first line",
      seedHook: "The cafeteria locks at 2am. My shift ends at 7.",
      rank: 1,
      band: "Strong",
      fraction: "7/10 stop",
      scrollQuote: "I have lived this exact night.",
      model: "sim1-flash",
      channel: "spoken",
    },
  },
  /** An idea card as the ideas runner returns one (registry-valid). */
  IDEA_CARD: {
    type: "idea-card",
    props: {
      title: "The 2am cafeteria",
      angle: "a night shift told through the one meal it allows",
      whyItFits: "night-shift nurses live this",
      mechanism: "a concrete stake",
      seedHook: "The cafeteria locks at 2am. My shift ends at 7.",
      needsTake: false,
      topic: "meal prep",
      take: "prep for the hours nobody feeds you",
      format: null,
      band: "Strong",
      fraction: "7/10 stop",
      scrollQuote: "I have lived this exact night.",
      model: "sim1-flash",
    },
  },
}));
export const ledger = shared.ledger;
export const hookRuns = shared.hookRuns;
export const ideaRuns = shared.ideaRuns;
export const kept = shared.kept;
export const order = shared.order;
/** "resolved" once `p` has settled, "pending" while it still holds the function open. */
export async function stateOf(p: Promise<unknown>): Promise<"resolved" | "pending"> {
  return Promise.race([
    p.then(
      () => "resolved" as const,
      () => "resolved" as const,
    ),
    new Promise<"pending">((r) => setImmediate(() => r("pending"))),
  ]);
}
export const HOOK_CARD = shared.HOOK_CARD;

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/threads/threads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/threads/threads")>()),
  createOpenThreadLazy: vi.fn(),
  getOpenThread: vi.fn(),
  setThreadTitleIfEmpty: vi.fn(async () => false),
}));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));

const qwen = vi.hoisted(() => ({
  rounds: [] as Array<() => AsyncIterable<unknown>>,
  failAt: new Map<number, Error>(),
  calls: [] as Array<Record<string, unknown>>,
  /** Answers for non-streaming calls (the rolling summary's fold), in order. A promise holds its call until it settles. */
  plain: [] as Array<string | Error | Promise<string>>,
  /** The params of every non-streaming call, in order. Never counted as a round. */
  plainCalls: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/lib/engine/qwen/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
  getQwenClient: () => ({
    chat: {
      completions: {
        create: async (params: Record<string, unknown>, opts?: { signal?: AbortSignal }) => {
          // A non-streaming call is not a chat round (the rolling summary's fold): answered from `plain`.
          if (params.stream !== true) {
            qwen.plainCalls.push(params);
            const next = qwen.plain.shift();
            if (next instanceof Error) throw next;
            const content = (await next) ?? "";
            return {
              choices: [{ message: { content }, finish_reason: "stop" }],
              usage: { prompt_tokens: 1_000, completion_tokens: 100, total_tokens: 1_100 },
            };
          }
          // Copied at call time: the loop pushes its reply and tool results onto this same array afterwards.
          qwen.calls.push(Array.isArray(params.messages) ? { ...params, messages: [...params.messages] } : params);
          const n = qwen.calls.length;
          const failure = qwen.failAt.get(n);
          if (failure) throw failure;
          const source = qwen.rounds[n - 1]?.() ?? (async function* () {})();
          // The SDK's stream stops on the request's signal: a chunk after an abort is an AbortError.
          return (async function* () {
            for await (const chunk of source) {
              if (opts?.signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
              yield chunk;
            }
          })();
        },
      },
    },
  }),
}));

vi.mock("@/lib/billing/credit-gate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/credit-gate")>()),
  creditGate: vi.fn(async () => ({ refusal: null, verdict: { tier: "pro" } })),
  billUsage: vi.fn(async ({ action }: { action: string }) => void shared.ledger.push({ action })),
}));

vi.mock("@/lib/tools/skill-dispatch", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/tools/skill-dispatch")>();
  const hooks = real.SKILL_TOOLS.find((s) => s.skillKey === "hooks")!;
  // The runner's engine is the I/O here: the skill keeps its real name, schema and price.
  const fakeHooks = {
    ...hooks,
    run: async (args: unknown, ctx: RunContext) => {
      shared.hookRuns.push(args);
      shared.onRun?.();
      shared.runReport.before?.(ctx);
      const held = shared.runHold;
      if (held) {
        shared.runHold = null;
        held.reached();
        await held.gate;
      }
      shared.runReport.after?.(ctx);
      return { blocks: shared.noCard ? [] : [shared.HOOK_CARD], warnings: [] };
    },
  };
  // A second generator. It runs and bills like the hooks one, so a test can prove a run did NOT happen
  // by the ledger, not only by the tool list.
  const ideas = real.SKILL_TOOLS.find((s) => s.skillKey === "ideas")!;
  const fakeIdeas = {
    ...ideas,
    run: async (args: unknown) => {
      shared.ideaRuns.push(args);
      return { blocks: [shared.IDEA_CARD], warnings: [] };
    },
  };
  return { ...real, SKILL_TOOLS: [fakeHooks, fakeIdeas], FREE_SKILL_TOOLS: [] };
});

vi.mock("@/lib/server/keep-alive", () => ({
  keepAlive: (work: Promise<unknown>) => {
    shared.order.push("keepAlive");
    shared.kept.push(work);
  },
}));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { createOpenThreadLazy, getOpenThread } from "@/lib/threads/threads";
import { insertMessageOnce } from "@/lib/threads/messages";
import { __resetStopFlagsForTests } from "@/lib/threads/stop-flags";
import { POST } from "@/app/api/tools/chat/route";

export const THREAD = "thread-1";
let store: FakeMessagesDb;
let signedInAs: { id: string; is_anonymous: boolean } | null = null;
/** The request is made by no one (a signed-out visitor): the route answers 401. */
export function signOut(): void {
  signedInAs = null;
}
/** The request is made by an anonymous /go visitor. */
export function signInAnonymously(id = "anon-1"): void {
  signedInAs = { id, is_anonymous: true };
}
export const db = () => store;

/** Resolves when a held round has streamed its first group and is waiting for `release()`. */
let holding: Promise<void> | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("CHAT_AGENT_DISPATCH", "true");
  vi.stubEnv("COMPOSED_CARDS", "false");
  // No Upstash here: the stop flags use the dev map and the rate limiter fails open.
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  ledger.length = 0;
  hookRuns.length = 0;
  ideaRuns.length = 0;
  kept.length = 0;
  order.length = 0;
  qwen.rounds = [];
  qwen.failAt.clear();
  qwen.calls = [];
  qwen.plain = [];
  qwen.plainCalls = [];
  holding = null;
  shared.onRun = null;
  shared.runHold = null;
  shared.runReport.before = null;
  shared.runReport.after = null;
  shared.noCard = false;
  shared.writeHold = null;
  seededTurns = 0;
  __resetStopFlagsForTests();
  store = fakeMessagesDb();
  signedInAs = { id: "u1", is_anonymous: false };
  store.tables.threads!.push({ id: THREAD, user_id: "u1", title: null, active_audience_id: null });
  (createClient as Mock).mockImplementation(async () => ({
    ...store.client,
    from: (table: string) => {
      order.push(`db:${table}`);
      return store.client.from(table);
    },
    auth: {
      getUser: vi.fn(async () => {
        order.push("auth");
        return { data: { user: signedInAs } };
      }),
    },
  }));
  // The service client is the store's, except that a held write's `threads` touch waits for its gate.
  (createServiceClient as Mock).mockReturnValue({
    from: (table: string) => {
      order.push(`db:${table}`);
      const held = shared.writeHold;
      if (table !== "threads" || !held) return store.client.from(table);
      shared.writeHold = null;
      held.reached();
      return {
        update: (patch: Record<string, unknown>) => ({
          eq: (col: string, value: unknown) => ({
            then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
              held.gate
                .then(() => (store.client.from(table) as { update: (p: unknown) => { eq: (c: string, v: unknown) => PromiseLike<unknown> } }).update(patch).eq(col, value))
                .then(resolve, reject),
          }),
        }),
      };
    },
  });
  const thread = { id: THREAD, user_id: "u1", active_audience_id: null };
  (createOpenThreadLazy as Mock).mockResolvedValue(thread);
  (getOpenThread as Mock).mockResolvedValue(thread);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const chunks = (list: StreamChunk[]) => () => (async function* () { for (const c of list) yield c; })();
export const textRound = (text: string) => chunks([{ choices: [{ delta: { content: text } }] }]);
export const callRound = (name: string, args: object) =>
  chunks([
    { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args) } }] } }] },
  ]);

/** The model's rounds, in order. */
export function script(rounds: Array<() => AsyncIterable<unknown>>): void {
  qwen.rounds = rounds;
}
/** The answers the next non-streaming calls (the rolling summary's fold) get, in order; a promise holds its call. */
export function scriptFold(replies: Array<string | Error | Promise<string>>): void {
  qwen.plain = [...replies];
}
/** The params of every non-streaming call so far. */
export const foldRequests = () => qwen.plainCalls;
/** Round `n` (1-based) throws instead of streaming. */
export function failRound(n: number, error: Error): void {
  qwen.failAt.set(n, error);
}
/** The next hooks run's row fails to write (armed while it runs, after the user turn is stored). */
export function failRunWrite(): void {
  shared.onRun = () => store.failOn("messages", "insert");
}

type Held = { reached: Promise<void>; release: () => void };
function gated(): Held & { slot: { reached: () => void; gate: Promise<void> } } {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let reached!: () => void;
  const reachedP = new Promise<void>((r) => (reached = r));
  return { reached: reachedP, release, slot: { reached, gate } };
}
/** The next hooks run waits, mid-run, until `release()`; `reached` resolves once it is waiting. */
export function holdRun(): Held {
  const h = gated();
  shared.runHold = h.slot;
  return { reached: h.reached, release: h.release };
}
/**
 * What the next hooks runs report through their context: `before` as the run starts, `after` once its
 * hold (if any) is released. Use the order the real runner reports (Task 5 of the steps plan measures
 * it): grounding active, grounding done, source, Generating active, Generating done.
 */
export function reportRun(before: (ctx: RunContext) => void, after?: (ctx: RunContext) => void): void {
  shared.runReport.before = before;
  shared.runReport.after = after ?? null;
}
/** The hooks runs return no card, as a writer that kept none does (the runner returns, it does not throw). */
export function runMakesNoCard(): void {
  shared.noCard = true;
}
/**
 * The next hooks run's row write is held after its insert lands (armed while the run works, so the
 * user turn's write is not the one held): `reached` resolves once the write is out.
 */
export function holdRunWrite(): Held {
  const h = gated();
  shared.onRun = () => void (shared.writeHold = h.slot);
  return { reached: h.reached, release: h.release };
}
/** Lets every pending callback run: the route no longer waits for a loop it ended early. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
}
/**
 * Round `n` streams `first`, then waits for `release()` before streaming `rest`. `post()` resolves only
 * once the round is waiting, so a test acts on a turn that is mid-prose rather than racing its start.
 */
export function hold(n: number, first: Array<{ text: string }>, ...rest: Array<Array<{ text: string }>>): () => void {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let reached!: () => void;
  holding = new Promise<void>((r) => (reached = r));
  const toChunk = (t: { text: string }): StreamChunk => ({ choices: [{ delta: { content: t.text } }] });
  qwen.rounds[n - 1] = () =>
    (async function* () {
      for (const t of first) yield toChunk(t);
      // Reached only after the loop took every chunk of `first` and asked for the next one.
      reached();
      await gate;
      for (const group of rest) for (const t of group) yield toChunk(t);
    })();
  return release;
}
/** The params of the most recent model call. */
export const lastRequest = () => qwen.calls.at(-1)!;
/** The params of the model call at index `i` (0 = round 1). */
export const requestAt = (i: number) => qwen.calls[i]!;

export async function post(body: Record<string, unknown>, opts: { signal?: AbortSignal } = {}): Promise<Response> {
  const res = await POST(
    new Request("http://localhost/api/tools/chat", {
      method: "POST",
      body: JSON.stringify({ platform: "tiktok", ...body }),
      headers: { "Content-Type": "application/json" },
      signal: opts.signal,
    }),
  );
  if (holding) {
    await holding;
    holding = null;
  }
  return res;
}

export async function readAll(res: Response): Promise<string> {
  return res.text();
}

/** A cut-off turn already in the thread, as Task 6 writes one. Each seeded turn sorts after the last. */
export function seedCutOffTurn(turnId: string, t: { ask: string; delivered: string[]; prose: string }): void {
  const rows = store.tables.messages!;
  const minute = rows.filter((r) => String(r.id).startsWith("seed-user-")).length;
  const at = (i: number) => new Date(Date.UTC(2025, 11, 31, 0, minute, i)).toISOString();
  rows.push({ id: `seed-user-${turnId}`, thread_id: THREAD, role: "user", created_at: at(1), body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "markdown", props: { text: t.ask } }] } });
  t.delivered.forEach((skill, n) =>
    rows.push({ id: deriveRowId(turnId, `run:${n}`), thread_id: THREAD, role: "assistant", created_at: at(2 + n), body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "run-header", props: { skill } }, HOOK_CARD] } }),
  );
  rows.push({ id: deriveRowId(turnId, "text"), thread_id: THREAD, role: "assistant", created_at: at(10), body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "markdown", props: { text: t.prose } }] } });
  rows.push({ id: deriveRowId(turnId, "status"), thread_id: THREAD, role: "assistant", created_at: at(11), body: { kcGenVersion: "gen.1.0.0", blocks: [turnStatusBlock("cut-off", turnId, t.delivered)] } });
}

/** How many finished turns and choices this test seeded: each sorts after the last, before every cut-off seed. */
let seededTurns = 0;

/**
 * A finished turn already in the thread (chat regenerate and edit): its question row at `userId` (a uuid:
 * a `replaces` naming it must validate), optionally naming the question it replaces and carrying the chip it
 * was sent with, then each of `blocks`
 * in a row of its own, then `answer` as its text row (none: a question with no answer).
 */
export function seedTurn(
  userId: string,
  t: { ask: string; answer?: string; replaces?: string; blocks?: unknown[]; chip?: { skill: string; anchor?: string; cards?: string[] } },
): void {
  seededTurns += 1;
  const at = (i: number) => new Date(Date.UTC(2025, 11, 30, 0, seededTurns, i)).toISOString();
  const rows = store.tables.messages!;
  const body = (blocks: unknown[]) => ({ kcGenVersion: "gen.1.0.0", blocks });
  rows.push({
    id: userId,
    thread_id: THREAD,
    role: "user",
    created_at: at(0),
    body: body([{ type: "markdown", props: { text: t.ask, ...(t.replaces ? { replaces: t.replaces } : {}), ...(t.chip ? { chip: t.chip } : {}) } }]),
  });
  (t.blocks ?? []).forEach((b, i) =>
    rows.push({ id: `${userId}-b${i}`, thread_id: THREAD, role: "assistant", created_at: at(1 + i), body: body([b]) }),
  );
  if (t.answer !== undefined) {
    rows.push({ id: `${userId}-a`, thread_id: THREAD, role: "assistant", created_at: at(40), body: body([{ type: "markdown", props: { text: t.answer } }]) });
  }
}

/** A version choice row naming `chosen`, after every seeded turn so far. */
export function seedChoice(chosen: string): void {
  seededTurns += 1;
  store.tables.messages!.push({
    id: `choice-${seededTurns}`,
    thread_id: THREAD,
    role: "assistant",
    created_at: new Date(Date.UTC(2025, 11, 30, 0, seededTurns, 0)).toISOString(),
    body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "turn-choice", props: { chosen } }] },
  });
}

export { insertMessageOnce };

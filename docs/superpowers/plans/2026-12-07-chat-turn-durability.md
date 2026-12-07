# Chat Turn Durability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every chat turn is saved as the creator saw it, on every way it can end, and Stop stops the server, without charging for a paid run it cut short.

**Architecture:** The route keeps its end-of-turn write but runs it on every exit (done, Stop, error, soft deadline) from its own record of what it streamed. Paid skill cards are written inside the loop at delivery, before the bill. Stop is a flag in Upstash that the route reads when the browser disconnects and at every round boundary. A disconnect without the flag lets the turn finish under `keepAlive`. A cut-off turn can be finished with "Retry the rest", which binds no skill that already delivered.

**Tech Stack:** Next.js 16 route handlers (App Router), TypeScript, Supabase (`messages` table), Upstash Redis (`@upstash/redis`), Vitest, React (new-look thread under `NEXT_PUBLIC_NEW_LOOK`).

**Spec:** `docs/superpowers/specs/2026-12-07-chat-turn-durability-design.md` (approved 2026-12-07). Read it first.

## Global Constraints

- Product rules (owner, 2026-12-07, verbatim from the spec §2):
  1. Stop keeps what the creator saw, marked "Stopped". The server stops too.
  2. A paid run in flight at Stop is cancelled, with no charge.
  3. Leaving without Stop finishes in the background.
  4. An error keeps what was delivered and offers "Retry the rest".
- Copy, exactly: status lines "Stopped" and "The answer was cut off."; button "Retry the rest"; the `error` frame's message is "The answer was cut off." (never the provider's raw message).
- Order for a skill run's cards: write the row → bill → stream (`onBlock`). A failed write throws before billing.
- Soft deadline: 270 000 ms (route `maxDuration` is 300).
- Stop flag key: `chat:stop:<userId>:<turnId>`, expiry 900 s. The client waits at most 1 500 ms for the stop call before aborting.
- Row ids are derived from the turnId: name-based uuid, RFC 4122 v5 layout, sha-1 of `turnId + ":" + part`, built with `node:crypto`. No new dependency. Parts: `run:<n>`, `blocks`, `text`, `status`, `resumed`.
- Tests fake only I/O: the Qwen client, Supabase (use `src/lib/threads/__tests__/fake-messages-db.ts`), Upstash, the billing ledger, a skill runner's engine. Never mock the unit under test.
- Node 25: run vitest as `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <paths>`.
- Design system: new-look code lives in `src/components/thread-next/` and `src/lib/thread-next/`. Status lines carry **no accent colour** (CLAUDE.md "Accent dosage"); text is the muted cream token, borders 6 %. Do not restyle legacy screens.
- Before pushing: `node node_modules/typescript/bin/tsc --noEmit -p .`, `next build`, and the affected suites. Merging deploys to production; do not merge.

## Refinement over the spec (agreed in planning)

The spec (§4.5) rewrites the cut-off turn's status row to `resumed`. This plan **appends** a `turn-status` row `{ status: "resumed", turnId: <cut-off turnId> }` instead, with the id `deriveRowId(cutOffTurnId, "resumed")`, written with `insertMessageOnce`. A second resume of the same turn hits the duplicate id and gets 409. This is atomic, needs no update helper, and the renderer hides Retry when a later `resumed` marker names the same turnId. Task 9 updates the spec's §4.5 to say so.

## File map

| File | Status | Responsibility |
|---|---|---|
| `src/lib/tools/blocks.ts` | modify | `TurnStatusBlockSchema` |
| `src/lib/tools/block-registry.ts` | modify | register `turn-status` |
| `src/lib/tools/on-screen.ts` | modify | `NON_RECORD_BLOCKS["turn-status"]` |
| `src/components/thread/turn-status-block.tsx` | create | legacy renderer (two muted lines, Retry button) |
| `src/components/thread/message-blocks.tsx` | modify | map `turn-status` |
| `src/lib/threads/turn-ids.ts` | create | `parseTurnId`, `deriveRowId` |
| `src/lib/threads/__tests__/fake-messages-db.ts` | modify | duplicate id → `23505` |
| `src/lib/threads/stop-flags.ts` | create | `setStopFlag`, `readStopFlag` (Upstash, dev map, "unknown") |
| `src/app/api/tools/chat/stop/route.ts` | create | `POST` sets the flag |
| `src/lib/tools/chat-agent-loop.ts` | modify | `signal`, `checkpoint`, `persistRun`; write → bill → deliver; discard after Stop; stream gets the signal |
| `src/lib/tools/turn-record.ts` | create | `TurnRecord`: what the route streamed; rows for each exit |
| `src/lib/tools/turn-control.ts` | create | `TurnControl`: abort reason (`stop` / `deadline` / `unknown`), disconnect handling, deadline timer |
| `src/app/api/tools/chat/route.ts` | modify | turnId, control, record, exits, keepAlive, error copy, resume |
| `src/lib/tools/chat-model.ts` | create | the chat's model, seed and Qwen stream as ESM exports the route passes in (vitest cannot resolve the loop's lazy `require`) |
| `src/app/api/tools/chat/__tests__/turn-harness.ts` | create | fakes for the durability route tests |
| `src/app/api/tools/chat/__tests__/route-turn-durability.test.ts` | create | exit-path tests |
| `src/app/api/tools/chat/__tests__/route-resume.test.ts` | create | resume tests |
| `src/hooks/queries/use-chat-stream.ts` | modify | turnId, stop call, `resumeOf`, error copy |
| `src/lib/followup-context.ts` | modify | `opts.resumeOf` |
| `src/components/app/home/composer.tsx` | modify | resume send path (no new user bubble) |
| `src/lib/thread-next/answer-parts.ts` | modify | `status` part, resumed hiding |
| `src/components/thread-next/turn-status-line.tsx` | create | new-look status line + Retry |
| `src/components/thread-next/thread-turn-next.tsx` | modify | render the `status` part |
| `docs/superpowers/specs/2026-12-07-chat-turn-durability-design.md` | modify | §4.5 refinement |

---

### Task 1: The `turn-status` block

**Files:**
- Modify: `src/lib/tools/blocks.ts` (after `RunHeaderBlockSchema`, ~line 1077)
- Modify: `src/lib/tools/block-registry.ts:44-75`
- Modify: `src/lib/tools/on-screen.ts:252-269`
- Create: `src/components/thread/turn-status-block.tsx`
- Modify: `src/components/thread/message-blocks.tsx:45-74`
- Test: `src/lib/tools/__tests__/turn-status-block.test.ts`

**Interfaces:**
- Produces: `TurnStatusBlockSchema`, `type TurnStatusBlock = { type: "turn-status"; props: { status: "stopped" | "cut-off" | "resumed"; turnId: string; deliveredSkills?: string[] } }`, and `turnStatusBlock(status, turnId, deliveredSkills?)` (in `blocks.ts`).

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/tools/__tests__/turn-status-block.test.ts
import { describe, expect, it } from "vitest";
import { validateBlock } from "@/lib/tools/block-registry";
import { turnStatusBlock } from "@/lib/tools/blocks";
import { NON_RECORD_BLOCKS } from "@/lib/tools/on-screen";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";

describe("turn-status block", () => {
  it("validates each status, and carries the delivered skills on a cut-off turn", () => {
    expect(validateBlock(turnStatusBlock("stopped", TURN)).ok).toBe(true);
    expect(validateBlock(turnStatusBlock("resumed", TURN)).ok).toBe(true);
    const cut = validateBlock(turnStatusBlock("cut-off", TURN, ["hooks"]));
    expect(cut.ok).toBe(true);
    if (cut.ok) expect(cut.block.props).toEqual({ status: "cut-off", turnId: TURN, deliveredSkills: ["hooks"] });
  });

  it("refuses an unknown status or a turnId that is not a uuid", () => {
    expect(validateBlock({ type: "turn-status", props: { status: "paused", turnId: TURN } }).ok).toBe(false);
    expect(validateBlock({ type: "turn-status", props: { status: "stopped", turnId: "t1" } }).ok).toBe(false);
  });

  it("is never replayed to the model as a result", () => {
    expect(NON_RECORD_BLOCKS["turn-status"]).toMatch(/not a result/);
  });
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/turn-status-block.test.ts`
Expected: FAIL, `turnStatusBlock` is not exported.

- [ ] **Step 3: Implement**

In `src/lib/tools/blocks.ts`, after `export type RunHeaderBlock …`:

```ts
/**
 * How a chat turn ended, when it did not simply finish (spec 2026-12-07-chat-turn-durability §4.3).
 * `stopped`: the creator pressed Stop; `cut-off`: an error or the soft deadline ended it, and
 * `deliveredSkills` lists the skills whose cards were saved, so "Retry the rest" binds none of them;
 * `resumed`: a marker appended when "Retry the rest" starts, naming the cut-off turn it continues.
 */
export const TurnStatusBlockSchema = z.object({
  type: z.literal("turn-status"),
  props: z.object({
    status: z.enum(["stopped", "cut-off", "resumed"]),
    turnId: z.string().uuid(),
    deliveredSkills: z.array(z.string().max(32)).max(8).optional(),
  }),
});

export type TurnStatusBlock = z.infer<typeof TurnStatusBlockSchema>;

export function turnStatusBlock(
  status: TurnStatusBlock["props"]["status"],
  turnId: string,
  deliveredSkills?: string[],
): TurnStatusBlock {
  return {
    type: "turn-status",
    props: { status, turnId, ...(deliveredSkills ? { deliveredSkills } : {}) },
  };
}
```

In `src/lib/tools/block-registry.ts`, import `TurnStatusBlockSchema` from `./blocks` beside `RunHeaderBlockSchema`, and add after `"run-header"`:

```ts
  // How a turn ended when it did not simply finish: stopped, cut off, or resumed (turn durability).
  "turn-status": { schema: TurnStatusBlockSchema as z.ZodType },
```

In `src/lib/tools/on-screen.ts`, add to `NON_RECORD_BLOCKS`:

```ts
  "turn-status": "how a turn ended (stopped, cut off, resumed), not a result; a resume tells the model itself",
```

Create `src/components/thread/turn-status-block.tsx` (legacy look; muted text, no accent):

```tsx
'use client';

import type { TurnStatusBlock } from '@/lib/tools/blocks';

/** Legacy look: one quiet line. Retry the rest lives only in the new look (the legacy thread is frozen). */
export function TurnStatusBlockRenderer({ block }: { block: TurnStatusBlock }) {
  const { status } = block.props;
  if (status === 'resumed') return null;
  return (
    <p className="text-[13px] text-foreground-muted">
      {status === 'stopped' ? 'Stopped' : 'The answer was cut off.'}
    </p>
  );
}
```

In `src/components/thread/message-blocks.tsx`, import it and add `"turn-status": TurnStatusBlockRenderer,` to `BLOCK_COMPONENTS` (TypeScript requires every registry key).

- [ ] **Step 4: Run the tests and the registry guards**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/turn-status-block.test.ts src/lib/tools/__tests__/chat-reachability.test.ts src/lib/tools/__tests__/block-registry.test.ts`
Expected: PASS (chat-reachability requires the `NON_RECORD_BLOCKS` entry).

- [ ] **Step 5: Commit**

```bash
git add src/lib/tools/blocks.ts src/lib/tools/block-registry.ts src/lib/tools/on-screen.ts src/components/thread/turn-status-block.tsx src/components/thread/message-blocks.tsx src/lib/tools/__tests__/turn-status-block.test.ts
git commit -m "feat(chat): turn-status block — how a turn ended when it did not simply finish"
```

---

### Task 2: Turn ids and insert-once in the fake store

**Files:**
- Create: `src/lib/threads/turn-ids.ts`
- Modify: `src/lib/threads/__tests__/fake-messages-db.ts` (the `insert` branch of `run`)
- Test: `src/lib/threads/__tests__/turn-ids.test.ts`

**Interfaces:**
- Produces: `parseTurnId(raw: unknown): string | null` (lower-cased uuid or null), `deriveRowId(turnId: string, part: string): string` (a uuid), `TURN_PARTS` doc comment listing `run:<n>`, `blocks`, `text`, `status`, `resumed`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/threads/__tests__/turn-ids.test.ts
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "./fake-messages-db";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
import { createServiceClient } from "@/lib/supabase/service";
import { insertMessageOnce } from "../messages";
import { deriveRowId, parseTurnId } from "../turn-ids";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let db: FakeMessagesDb;
beforeEach(() => {
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
});

describe("parseTurnId", () => {
  it("accepts a uuid (any case) and refuses anything else", () => {
    expect(parseTurnId(TURN.toUpperCase())).toBe(TURN);
    for (const bad of ["", "t1", 42, null, undefined, `${TURN}x`]) expect(parseTurnId(bad)).toBeNull();
  });
});

describe("deriveRowId", () => {
  it("is a v5-layout uuid, the same for the same turn and part, different across parts and turns", () => {
    const a = deriveRowId(TURN, "text");
    expect(a).toMatch(UUID);
    expect(deriveRowId(TURN, "text")).toBe(a);
    expect(deriveRowId(TURN, "status")).not.toBe(a);
    expect(deriveRowId("2b8c6d1e-0000-4000-8000-000000000000", "text")).not.toBe(a);
  });
});

describe("insertMessageOnce with a derived id", () => {
  it("writes a part once, whatever the number of attempts", async () => {
    const id = deriveRowId(TURN, "text");
    const block = { type: "markdown", props: { text: "Part of an answer." } };
    expect((await insertMessageOnce(id, "thread-1", "assistant", [block])).inserted).toBe(true);
    expect((await insertMessageOnce(id, "thread-1", "assistant", [block])).inserted).toBe(false);
    expect(db.tables.messages!.filter((r) => r.id === id)).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/threads/__tests__/turn-ids.test.ts`
Expected: FAIL, module `../turn-ids` not found.

- [ ] **Step 3: Implement**

```ts
// src/lib/threads/turn-ids.ts
/**
 * turn-ids.ts — a chat turn's id, and the ids of the rows it writes (turn durability spec §4.1).
 *
 * The client mints a turnId per send. Every assistant row of the turn gets an id DERIVED from it, so
 * a row written twice (a double exit, a retried write) is the same id and `insertMessageOnce` keeps
 * one. Parts: `run:<n>` (the n-th skill run's cards), `blocks`, `text`, `status`, and `resumed` (the
 * marker a "Retry the rest" appends, which is also what makes a second resume of one turn a 409).
 *
 * Name-based uuid in the RFC 4122 v5 layout: sha-1 of `turnId:part`, version and variant bits set.
 * Built here so no dependency is added.
 */
import { createHash } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseTurnId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const id = raw.trim().toLowerCase();
  return UUID.test(id) ? id : null;
}

export function deriveRowId(turnId: string, part: string): string {
  const b = createHash("sha1").update(`${turnId}:${part}`).digest().subarray(0, 16);
  b[6] = (b[6]! & 0x0f) | 0x50; // version 5
  b[8] = (b[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
```

In `fake-messages-db.ts`, make a duplicate id fail the way Postgres does, so `insertMessageOnce` sees `23505`. Change the error type in `run` to `{ message: string; code?: string } | null` and the insert branch to:

```ts
      if (op === "insert") {
        if (payload && typeof payload.id === "string" && rows.some((r) => r.id === payload!.id)) {
          return { data: null, error: { message: "duplicate key value violates unique constraint", code: "23505" } };
        }
        seq += 1;
        const row = { id: `${table}-${seq}`, created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, seq)).toISOString(), ...payload };
        rows.push(row);
        return { data: [row], error: null };
      }
```

- [ ] **Step 4: Run the tests and the existing store tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/threads`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/threads/turn-ids.ts src/lib/threads/__tests__/turn-ids.test.ts src/lib/threads/__tests__/fake-messages-db.ts
git commit -m "feat(threads): turn ids, and row ids derived from them so a part is written once"
```

---

### Task 3: The stop flag and the stop route

**Files:**
- Create: `src/lib/threads/stop-flags.ts`
- Create: `src/app/api/tools/chat/stop/route.ts`
- Test: `src/lib/threads/__tests__/stop-flags.test.ts`, `src/app/api/tools/chat/stop/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `parseTurnId` (Task 2).
- Produces: `setStopFlag(userId: string, turnId: string): Promise<boolean>` (true when stored), `readStopFlag(userId: string, turnId: string): Promise<"set" | "unset" | "unknown">`, `STOP_FLAG_TTL_S = 900`, and the test seam `__resetStopFlagsForTests()`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/threads/__tests__/stop-flags.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const redis = vi.hoisted(() => ({ store: new Map<string, string>(), fail: false }));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async set(key: string, value: string) {
      if (redis.fail) throw new Error("upstash down");
      redis.store.set(key, value);
      return "OK";
    }
    async get(key: string) {
      if (redis.fail) throw new Error("upstash down");
      return redis.store.get(key) ?? null;
    }
  },
}));

import { __resetStopFlagsForTests, readStopFlag, setStopFlag } from "../stop-flags";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";

beforeEach(() => {
  redis.store.clear();
  redis.fail = false;
  __resetStopFlagsForTests();
});
afterEach(() => vi.unstubAllEnvs());

describe("stop flags on Upstash", () => {
  beforeEach(() => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t");
  });

  it("reads back a flag only for the same user and turn", async () => {
    expect(await setStopFlag("u1", TURN)).toBe(true);
    expect(await readStopFlag("u1", TURN)).toBe("set");
    expect(await readStopFlag("u2", TURN)).toBe("unset");
  });

  it("says it cannot tell when Upstash fails", async () => {
    redis.fail = true;
    expect(await setStopFlag("u1", TURN)).toBe(false);
    expect(await readStopFlag("u1", TURN)).toBe("unknown");
  });
});

describe("stop flags without Upstash", () => {
  it("uses the in-process map outside production", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await setStopFlag("u1", TURN);
    expect(await readStopFlag("u1", TURN)).toBe("set");
  });

  it("cannot tell in production (one process's map is not the fleet's)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(await setStopFlag("u1", TURN)).toBe(false);
    expect(await readStopFlag("u1", TURN)).toBe("unknown");
  });
});
```

```ts
// src/app/api/tools/chat/stop/__tests__/route.test.ts
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
import { createClient } from "@/lib/supabase/server";
import { __resetStopFlagsForTests, readStopFlag } from "@/lib/threads/stop-flags";
import { POST } from "../route";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const req = (body: unknown) =>
  new Request("http://localhost/api/tools/chat/stop", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
const signedIn = (id: string | null) =>
  (createClient as Mock).mockResolvedValue({ auth: { getUser: async () => ({ data: { user: id ? { id } : null } }) } });

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  __resetStopFlagsForTests();
});

describe("POST /api/tools/chat/stop", () => {
  it("sets the flag for the signed-in user's turn", async () => {
    signedIn("u1");
    expect((await POST(req({ turnId: TURN }))).status).toBe(204);
    expect(await readStopFlag("u1", TURN)).toBe("set");
  });

  it("refuses a visitor and a malformed turnId", async () => {
    signedIn(null);
    expect((await POST(req({ turnId: TURN }))).status).toBe(401);
    signedIn("u1");
    expect((await POST(req({ turnId: "t1" }))).status).toBe(400);
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/threads/__tests__/stop-flags.test.ts src/app/api/tools/chat/stop`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement**

```ts
// src/lib/threads/stop-flags.ts
/**
 * stop-flags.ts — "the creator pressed Stop on this turn", told from one serverless instance to
 * another (turn durability spec §4.2).
 *
 * The stop route and the streaming chat route usually run on different instances, so the flag lives
 * in Upstash Redis (`UPSTASH_REDIS_REST_URL` / `_TOKEN`, set in production). Local dev has no Upstash:
 * one dev server is one process, so a map stands in. In production without Upstash the map would be
 * one instance's, so the honest answer there is "unknown", which the route turns into a cut-off turn.
 */
import { Redis } from "@upstash/redis";

export const STOP_FLAG_TTL_S = 900;
const devFlags = new Map<string, number>();
let redis: Redis | null | undefined;

function client(): Redis | null {
  if (redis !== undefined) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  redis = url && token ? new Redis({ url, token }) : null;
  return redis;
}

const keyOf = (userId: string, turnId: string) => `chat:stop:${userId}:${turnId}`;

export async function setStopFlag(userId: string, turnId: string): Promise<boolean> {
  const r = client();
  if (!r) {
    if (process.env.NODE_ENV === "production") return false;
    devFlags.set(keyOf(userId, turnId), Date.now() + STOP_FLAG_TTL_S * 1000);
    return true;
  }
  try {
    await r.set(keyOf(userId, turnId), "1", { ex: STOP_FLAG_TTL_S });
    return true;
  } catch {
    return false;
  }
}

export async function readStopFlag(userId: string, turnId: string): Promise<"set" | "unset" | "unknown"> {
  const r = client();
  if (!r) {
    if (process.env.NODE_ENV === "production") return "unknown";
    const until = devFlags.get(keyOf(userId, turnId));
    return until !== undefined && until > Date.now() ? "set" : "unset";
  }
  try {
    return (await r.get(keyOf(userId, turnId))) ? "set" : "unset";
  } catch {
    return "unknown";
  }
}

/** Tests only: forget the client (env may change between tests) and the dev map. */
export function __resetStopFlagsForTests(): void {
  redis = undefined;
  devFlags.clear();
}
```

```ts
// src/app/api/tools/chat/stop/route.ts
/**
 * POST /api/tools/chat/stop — the creator pressed Stop on a chat turn (turn durability spec §4.2).
 * Sets the flag the streaming route reads when the browser disconnects and at each round. The
 * client calls this BEFORE it aborts its fetch, so the flag exists when the disconnect arrives.
 */
import { createClient } from "@/lib/supabase/server";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { parseTurnId } from "@/lib/threads/turn-ids";
import { setStopFlag } from "@/lib/threads/stop-flags";

export async function POST(request: Request): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const guard = csrfGuard(request);
  if (guard) return guard;

  const body = (await request.json().catch(() => ({}))) as { turnId?: unknown };
  const turnId = parseTurnId(body.turnId);
  if (!turnId) return Response.json({ error: "turnId is required" }, { status: 400 });

  // Stored or not, the answer is the same: the client aborts next, and a flag the server cannot read
  // ends the turn as cut off (never as a full answer the creator did not watch).
  await setStopFlag(user.id, turnId);
  return new Response(null, { status: 204 });
}
```

If `csrfGuard` refuses the test request (it checks `Content-Type` and origin), mirror how `src/app/api/tools/chat/__tests__/route.test.ts` builds a request it accepts.

- [ ] **Step 4: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/threads/__tests__/stop-flags.test.ts src/app/api/tools/chat/stop`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/threads/stop-flags.ts src/lib/threads/__tests__/stop-flags.test.ts src/app/api/tools/chat/stop
git commit -m "feat(chat): the stop flag, and POST /api/tools/chat/stop to set it"
```

---

### Task 4: The loop honours a stop and saves a run before billing it

**Files:**
- Modify: `src/lib/tools/chat-agent-loop.ts` — `StreamingChatComplete` (:158), `defaultStreamComplete` (:160-164), `ChatAgentStreamDeps` (:420-470), the round loop head (:1210), the `streamComplete` call (:1234), the skill-run branch (:1735-1790)
- Test: `src/lib/tools/__tests__/chat-agent-loop-stop.test.ts`

**Interfaces:**
- Produces on `ChatAgentStreamDeps`:
  - `signal?: AbortSignal` — the turn's stop. Checked before admitting a run, after a run returns, at every round; passed to the stream.
  - `checkpoint?: () => Promise<void>` — called at the start of every round (the route reads the stop flag here and aborts `signal` if set).
  - `persistRun?: (run: { name: string; skillKey?: string; blocks: unknown[] }, index: number) => Promise<void>` — called after a run returns and before it is billed or streamed. A throw means no bill and no frame.
- `StreamingChatComplete` becomes `(params: Record<string, unknown>, opts?: { signal?: AbortSignal }) => Promise<AsyncIterable<StreamChunk>>`.

- [ ] **Step 1: Write the failing tests**

Reuse the helpers in `src/lib/tools/__tests__/chat-agent-loop.test.ts` (`mockStream`, `textChunk`, `toolName`, `toolArgs`, `mkSkill`, `baseInput`, `DEPS`). Copy the ones you need into the new file; do not import from a test file.

```ts
// src/lib/tools/__tests__/chat-agent-loop-stop.test.ts
import { describe, expect, it, vi } from "vitest";
import { runChatAgentStream, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import type { SkillTool } from "@/lib/tools/skill-dispatch";

const CTX = { platform: "tiktok" as const, profileRow: null, audience: null };
const textChunk = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const callChunks = (name: string, args: object): StreamChunk[] => [
  { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name } }] } }] },
  { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args) } }] } }] },
];
function scripted(rounds: StreamChunk[][]) {
  let i = 0;
  return vi.fn(async (_params: Record<string, unknown>, _opts?: { signal?: AbortSignal }) => {
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const c of chunks) yield c;
    })();
  }) as unknown as StreamingChatComplete & ReturnType<typeof vi.fn>;
}
const HOOK_CARD = { type: "hook-card", props: { hookLine: "The cafeteria locks at 2am." } };
function hooksSkill(run: () => Promise<{ blocks: unknown[]; warnings: string[] }>): SkillTool {
  return {
    name: "generate_hooks",
    skillKey: "hooks",
    billable: "hooks",
    schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: { topic: { type: "string" } } } } },
    run,
  } as unknown as SkillTool;
}
const input = () => ({ ask: "hooks for night-shift meal prep", context: CTX, systemPrompt: "sys", onToken: vi.fn(), onBlock: vi.fn() });

describe("runChatAgentStream — Stop and the order of a run", () => {
  it("writes a run's cards, then bills, then streams them", async () => {
    const order: string[] = [];
    const stream = scripted([callChunks("generate_hooks", { topic: "meal prep" }), [textChunk("Five hooks are up.")]]);
    const inp = input();
    inp.onBlock.mockImplementation(() => order.push("stream"));
    await runChatAgentStream(inp, {
      streamComplete: stream,
      model: "m",
      seed: 1,
      skills: [hooksSkill(async () => ({ blocks: [HOOK_CARD], warnings: [] }))],
      billing: { gate: async () => ({ allowed: true }), bill: async () => void order.push("bill") },
      persistRun: async (_run, n) => void order.push(`write:${n}`),
    });
    expect(order).toEqual(["write:0", "bill", "stream"]);
  });

  it("bills nothing and streams nothing when the write fails", async () => {
    const bill = vi.fn();
    const inp = input();
    await expect(
      runChatAgentStream(inp, {
        streamComplete: scripted([callChunks("generate_hooks", { topic: "x" })]),
        model: "m",
        seed: 1,
        skills: [hooksSkill(async () => ({ blocks: [HOOK_CARD], warnings: [] }))],
        billing: { gate: async () => ({ allowed: true }), bill },
        persistRun: async () => {
          throw new Error("db down");
        },
      }),
    ).rejects.toThrow("db down");
    expect(bill).not.toHaveBeenCalled();
    expect(inp.onBlock).not.toHaveBeenCalled();
  });

  it("discards a run that returns after Stop: no write, no bill, no frame", async () => {
    const stop = new AbortController();
    const persistRun = vi.fn();
    const bill = vi.fn();
    const inp = input();
    const res = await runChatAgentStream(inp, {
      streamComplete: scripted([callChunks("generate_hooks", { topic: "x" }), [textChunk("never")]]),
      model: "m",
      seed: 1,
      signal: stop.signal,
      skills: [
        hooksSkill(async () => {
          stop.abort("stop");
          return { blocks: [HOOK_CARD], warnings: [] };
        }),
      ],
      billing: { gate: async () => ({ allowed: true }), bill },
      persistRun,
    });
    expect(persistRun).not.toHaveBeenCalled();
    expect(bill).not.toHaveBeenCalled();
    expect(inp.onBlock).not.toHaveBeenCalled();
    expect(res.skillRuns).toHaveLength(0);
  });

  it("starts no round once stopped, and gives the stream the signal", async () => {
    const stop = new AbortController();
    const stream = scripted([[textChunk("Part one.")]]);
    const checkpoint = vi.fn(async () => stop.abort("stop"));
    await runChatAgentStream(input(), { streamComplete: stream, model: "m", seed: 1, skills: [], signal: stop.signal, checkpoint });
    expect(checkpoint).toHaveBeenCalledTimes(1);
    expect(stream).not.toHaveBeenCalled();

    const live = new AbortController();
    const stream2 = scripted([[textChunk("ok")]]);
    await runChatAgentStream(input(), { streamComplete: stream2, model: "m", seed: 1, skills: [], signal: live.signal });
    expect(stream2.mock.calls[0]![1]).toEqual({ signal: live.signal });
  });
});
```

If `SkillTool` requires more fields for `splitSkills`, copy `mkSkill` from `chat-agent-loop.test.ts` and set `billable: "hooks"` on it.

- [ ] **Step 2: Run them and see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/chat-agent-loop-stop.test.ts`
Expected: FAIL (`persistRun` never called, the order is `["bill", "stream"]`, the stream is called once stopped).

- [ ] **Step 3: Implement**

1. The stream type and default:

```ts
export type StreamingChatComplete = (
  params: Record<string, unknown>,
  opts?: { signal?: AbortSignal },
) => Promise<AsyncIterable<StreamChunk>>;

const defaultStreamComplete: StreamingChatComplete = async (params, opts) => {
  /* eslint-disable-next-line @typescript-eslint/no-require-imports */
  const { getQwenClient } = require("@/lib/engine/qwen/client");
  return getQwenClient().chat.completions.create({ ...params, stream: true }, opts?.signal ? { signal: opts.signal } : undefined);
};
```

2. Add the three fields to `ChatAgentStreamDeps` (with doc comments that cite the spec §4.3 and §4.4).

3. At the top of the round loop (`for (let round = 1; round <= maxRounds; round++) {`):

```ts
    // Turn durability (§4.2, §4.4): the route reads the Stop flag here, and a stopped turn starts no
    // further round. Whatever streamed so far is the route's to save.
    await deps.checkpoint?.();
    if (deps.signal?.aborted) break;
```

4. Pass the signal to the round's stream: `const stream = await streamComplete({ … }, deps.signal ? { signal: deps.signal } : undefined);`

5. In the run branch, before `admission = await deps.billing.gate(…)`, add `if (deps.signal?.aborted) break;` (a stopped turn admits no run). Replace the block from `const { blocks, warnings } = await skill.run(args, skillContextFor());` through `for (const block of blocks) input.onBlock(block);` with:

```ts
        const { blocks, warnings } = await skill.run(args, skillContextFor());
        // Stop arrived while the run worked (rule 2): it is cancelled, so nothing of it is written,
        // billed or shown. Its own model calls already finished; that cost is ours (spec §4.4, v1).
        if (deps.signal?.aborted) {
          toolCalls.push({ name: skill.name, ran: false, note: "stopped" });
          break;
        }
        // WRITE → BILL → DELIVER (spec §4.3), the order the skill routes use. A failed write throws
        // here, before the bill, so a run the thread does not hold is never charged.
        if (blocks.length > 0) {
          await deps.persistRun?.({ name: skill.name, skillKey: skill.skillKey, blocks }, skillRuns.length);
        }
        if (skill.billable) {
          paidRuns++;
          await deps.billing!.bill(skill.billable, admission?.tier);
        }
        for (const block of blocks) input.onBlock(block);
```

The `break` statements leave the tool-call loop. If the run branch sits inside an inner `for … of` over the round's tool calls, also break the round loop: set a local `let stoppedMidRound = true` before `break`, and after the inner loop add `if (stoppedMidRound) break;`. Read the surrounding loop structure before editing and keep the existing comments.

- [ ] **Step 4: Run the new tests and all loop suites**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/chat-agent-loop-stop.test.ts src/lib/tools/__tests__/chat-agent-loop.test.ts src/lib/tools/__tests__/chat-agent-loop-web.test.ts src/lib/tools/__tests__/chat-agent-loop-reasoning-leak.test.ts`
Expected: PASS. A test that asserted `streamComplete` was called with exactly one argument needs `expect.anything()` or `undefined` as the second; change only that assertion.

- [ ] **Step 5: Commit**

```bash
git add src/lib/tools/chat-agent-loop.ts src/lib/tools/__tests__/chat-agent-loop-stop.test.ts src/lib/tools/__tests__/chat-agent-loop*.test.ts
git commit -m "feat(chat): the loop stops on a signal and writes a run's cards before billing them"
```

---

### Task 5: TurnRecord and TurnControl

**Files:**
- Create: `src/lib/tools/turn-record.ts`, `src/lib/tools/turn-control.ts`
- Test: `src/lib/tools/__tests__/turn-record.test.ts`, `src/lib/tools/__tests__/turn-control.test.ts`

**Interfaces:**
- Consumes: `turnStatusBlock` (Task 1), `deriveRowId` (Task 2), `readStopFlag` (Task 3), `stripLeakedReasoning` and `capRunawayProse` (`src/lib/tools/reasoning-leak.ts:96,140`).
- Produces:
  - `class TurnRecord` with `text(delta: string)`, `block(b: unknown)`, `runPersisted(blocks: unknown[], skillKey?: string)`, and `rowsFor(exit: "stopped" | "cut-off", turnId: string): Array<{ id: string; blocks: unknown[] }>`.
  - `class TurnControl` with `constructor(opts: { userId: string; turnId: string; deadlineMs?: number })`, `readonly signal: AbortSignal`, `reason(): "stop" | "deadline" | "unknown" | null`, `onDisconnect(): Promise<void>`, `checkpoint(): Promise<void>`, `startDeadline(): void`, `dispose(): void`, `SOFT_DEADLINE_MS = 270_000`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/tools/__tests__/turn-record.test.ts
import { describe, expect, it } from "vitest";
import { TurnRecord } from "@/lib/tools/turn-record";
import { deriveRowId } from "@/lib/threads/turn-ids";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const card = { type: "hook-card", props: { hookLine: "x" } };
const sources = { type: "corpus-references", props: { sources: [] } };

describe("TurnRecord", () => {
  it("writes what streamed, minus the runs already saved, then the prose, then the status", () => {
    const r = new TurnRecord();
    r.text("Checking the library. ");
    r.block(sources);
    r.runPersisted([card], "hooks");
    r.block(card); // the loop streams the run's cards after saving them
    r.text("Five hooks are up.");
    const rows = r.rowsFor("cut-off", TURN);
    expect(rows.map((x) => x.id)).toEqual([deriveRowId(TURN, "blocks"), deriveRowId(TURN, "text"), deriveRowId(TURN, "status")]);
    expect(rows[0]!.blocks).toEqual([sources]);
    expect(rows[1]!.blocks).toEqual([{ type: "markdown", props: { text: "Checking the library. Five hooks are up.", origin: "chat-agent" } }]);
    expect(rows[2]!.blocks).toEqual([{ type: "turn-status", props: { status: "cut-off", turnId: TURN, deliveredSkills: ["hooks"] } }]);
  });

  it("a Stop before any word writes only the status, and a stopped turn lists no skills", () => {
    const rows = new TurnRecord().rowsFor("stopped", TURN);
    expect(rows).toEqual([{ id: deriveRowId(TURN, "status"), blocks: [{ type: "turn-status", props: { status: "stopped", turnId: TURN } }] }]);
  });

  it("drops leaked reasoning from what it writes", () => {
    const r = new TurnRecord();
    r.text("The user wants hooks. Let me think.</think>Here is the answer.");
    expect(JSON.stringify(r.rowsFor("stopped", TURN))).not.toContain("</think>");
  });
});
```

```ts
// src/lib/tools/__tests__/turn-control.test.ts
import { afterEach, describe, expect, it, vi } from "vitest";

const flag = vi.hoisted(() => ({ value: "unset" as "set" | "unset" | "unknown" }));
vi.mock("@/lib/threads/stop-flags", () => ({ readStopFlag: vi.fn(async () => flag.value) }));
import { TurnControl } from "@/lib/tools/turn-control";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
afterEach(() => vi.useRealTimers());

describe("TurnControl", () => {
  it("a disconnect with the flag set is a Stop", async () => {
    flag.value = "set";
    const c = new TurnControl({ userId: "u1", turnId: TURN });
    await c.onDisconnect();
    expect(c.signal.aborted).toBe(true);
    expect(c.reason()).toBe("stop");
  });

  it("a disconnect without the flag is the creator leaving: nothing stops", async () => {
    flag.value = "unset";
    const c = new TurnControl({ userId: "u1", turnId: TURN });
    await c.onDisconnect();
    expect(c.signal.aborted).toBe(false);
    expect(c.reason()).toBeNull();
  });

  it("an unreadable flag at disconnect ends the turn as unknown; at a checkpoint it changes nothing", async () => {
    flag.value = "unknown";
    const atRound = new TurnControl({ userId: "u1", turnId: TURN });
    await atRound.checkpoint();
    expect(atRound.signal.aborted).toBe(false);
    const atDisconnect = new TurnControl({ userId: "u1", turnId: TURN });
    await atDisconnect.onDisconnect();
    expect(atDisconnect.reason()).toBe("unknown");
  });

  it("the soft deadline aborts with reason deadline, and dispose clears it", () => {
    vi.useFakeTimers();
    const c = new TurnControl({ userId: "u1", turnId: TURN, deadlineMs: 1000 });
    c.startDeadline();
    vi.advanceTimersByTime(1000);
    expect(c.reason()).toBe("deadline");
    const d = new TurnControl({ userId: "u1", turnId: TURN, deadlineMs: 1000 });
    d.startDeadline();
    d.dispose();
    vi.advanceTimersByTime(2000);
    expect(d.signal.aborted).toBe(false);
  });
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/turn-record.test.ts src/lib/tools/__tests__/turn-control.test.ts`
Expected: FAIL, modules not found.

- [ ] **Step 3: Implement**

```ts
// src/lib/tools/turn-record.ts
/**
 * turn-record.ts — what the chat route actually streamed in one turn, so any exit can save exactly
 * that (turn durability spec §4.3). Done turns keep today's assembly; this serves Stop, errors and
 * the soft deadline, where the loop may never return.
 *
 * Fed from the route's own frame callbacks: `onToken` fires after the artefact and dash guards, so
 * the prose here is what reached the creator's screen. Skill-run cards are saved by the loop at
 * delivery (`persistRun`); `runPersisted` marks them so they are not written twice.
 */
import { turnStatusBlock } from "@/lib/tools/blocks";
import { capRunawayProse, stripLeakedReasoning } from "@/lib/tools/reasoning-leak";
import { deriveRowId } from "@/lib/threads/turn-ids";

export class TurnRecord {
  private prose = "";
  private blocks: unknown[] = [];
  private persisted = new Set<unknown>();
  private skills: string[] = [];

  text(delta: string): void {
    this.prose += delta;
  }

  block(b: unknown): void {
    if (!this.persisted.has(b)) this.blocks.push(b);
  }

  runPersisted(blocks: unknown[], skillKey?: string): void {
    for (const b of blocks) this.persisted.add(b);
    if (skillKey && !this.skills.includes(skillKey)) this.skills.push(skillKey);
  }

  /** Rows for a turn that did not simply finish, in reload order: blocks, prose, status. */
  rowsFor(exit: "stopped" | "cut-off", turnId: string): Array<{ id: string; blocks: unknown[] }> {
    const rows: Array<{ id: string; blocks: unknown[] }> = [];
    if (this.blocks.length > 0) rows.push({ id: deriveRowId(turnId, "blocks"), blocks: this.blocks });
    const text = capRunawayProse(stripLeakedReasoning(this.prose)).trim();
    if (text.length > 0) {
      const producedBlocks = this.blocks.length > 0 || this.skills.length > 0;
      rows.push({
        id: deriveRowId(turnId, "text"),
        blocks: [{ type: "markdown", props: producedBlocks ? { text, origin: "chat-agent" } : { text } }],
      });
    }
    rows.push({
      id: deriveRowId(turnId, "status"),
      blocks: [exit === "cut-off" ? turnStatusBlock("cut-off", turnId, this.skills) : turnStatusBlock("stopped", turnId)],
    });
    return rows;
  }
}
```

```ts
// src/lib/tools/turn-control.ts
/**
 * turn-control.ts — why a chat turn is ending early, if it is (turn durability spec §4.2).
 *
 * - The browser disconnected and the Stop flag is set → "stop".
 * - The browser disconnected and the flag is NOT set → the creator left; nothing stops (rule 3).
 * - The browser disconnected and the flag cannot be read → "unknown" (saved as cut off).
 * - The soft deadline passed → "deadline" (saved as cut off).
 * - At a round boundary the flag is read too; only "set" acts there, since the creator is still
 *   connected and an unreadable flag says nothing about them.
 */
import { readStopFlag } from "@/lib/threads/stop-flags";

export const SOFT_DEADLINE_MS = 270_000;
type Reason = "stop" | "deadline" | "unknown";

export class TurnControl {
  private readonly controller = new AbortController();
  private why: Reason | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly opts: { userId: string; turnId: string; deadlineMs?: number }) {}

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  reason(): Reason | null {
    return this.why;
  }

  private end(why: Reason): void {
    if (this.why) return;
    this.why = why;
    this.controller.abort(why);
  }

  async onDisconnect(): Promise<void> {
    const flag = await readStopFlag(this.opts.userId, this.opts.turnId);
    if (flag === "set") this.end("stop");
    else if (flag === "unknown") this.end("unknown");
  }

  async checkpoint(): Promise<void> {
    if (this.why) return;
    if ((await readStopFlag(this.opts.userId, this.opts.turnId)) === "set") this.end("stop");
  }

  startDeadline(): void {
    this.timer = setTimeout(() => this.end("deadline"), this.opts.deadlineMs ?? SOFT_DEADLINE_MS);
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
```

- [ ] **Step 4: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/turn-record.test.ts src/lib/tools/__tests__/turn-control.test.ts`
Expected: PASS. If `stripLeakedReasoning` keeps the monologue before `</think>` in some shape, assert on what it actually returns for that input (read `reasoning-leak.ts:96`); the requirement is only that no `</think>` is saved.

- [ ] **Step 5: Commit**

```bash
git add src/lib/tools/turn-record.ts src/lib/tools/turn-control.ts src/lib/tools/__tests__/turn-record.test.ts src/lib/tools/__tests__/turn-control.test.ts
git commit -m "feat(chat): TurnRecord (what streamed) and TurnControl (why a turn ends early)"
```

---

### Task 6: The route saves every exit

**Files:**
- Modify: `src/app/api/tools/chat/route.ts` — body parse (:330-345), user turn (:453-461), stream body (:466-790)
- Create: `src/lib/tools/chat-model.ts`
- Create: `src/app/api/tools/chat/__tests__/turn-harness.ts`
- Test: `src/app/api/tools/chat/__tests__/route-turn-durability.test.ts`

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces: request body field `turnId` (uuid; minted server-side with `crypto.randomUUID()` when absent); `meta` frame `{ coldStart, turnId }`; `error` frame `{ message: "The answer was cut off." }`; rows written with `insertMessageOnce` and derived ids.

- [ ] **Step 1: Give the route the model, seed and stream as ESM imports, and build the harness**

The loop resolves its model, seed and default stream with a lazy `require("@/lib/engine/qwen/client")`
(`chat-agent-loop.ts:160-164`, `:1054-1063`), which vitest cannot resolve (see the note in
`chat-agent-loop-web.test.ts` above its `[production defaults]` block). The route passes all three
explicitly, from one ESM module, so a test can fake the Qwen client at the boundary. Behaviour is
unchanged: same model rule, same seed, same request.

```ts
// src/lib/tools/chat-model.ts
/**
 * chat-model.ts — the chat's model, seed and streaming completion, as ESM exports the chat route passes
 * to the agent loop. The loop's own fallback resolves the same three through a lazy `require`, which
 * vitest cannot resolve; passing them in lets the route-level tests fake the Qwen client at the I/O
 * boundary (turn durability plan, Task 6). Same rule as the loop's fallback (`chat-agent-loop.ts`):
 * a turn that can only refuse keeps its own cheap model; otherwise the big model when `chat` is on.
 */
import { getQwenClient, QWEN_REASONING_MODEL, QWEN_SEED, QWEN_UNBOUND_CHAT_MODEL } from "@/lib/engine/qwen/client";
import { QWEN_CREATIVE_MODEL, creativeOn } from "@/lib/engine/qwen/creative";
import type { StreamingChatComplete } from "@/lib/tools/chat-agent-loop";

export function chatModel(unbound: boolean): string {
  return unbound ? QWEN_UNBOUND_CHAT_MODEL : creativeOn("chat") ? QWEN_CREATIVE_MODEL : QWEN_REASONING_MODEL;
}

export const CHAT_SEED = QWEN_SEED;

export const qwenStreamComplete: StreamingChatComplete = async (params, opts) =>
  getQwenClient().chat.completions.create(
    { ...params, stream: true } as never,
    opts?.signal ? { signal: opts.signal } : undefined,
  ) as unknown as AsyncIterable<import("@/lib/tools/chat-agent-loop").StreamChunk>;
```

In the route's deps object for `runChatAgentStream`, add `model: chatModel(isSealedVisitor(user))`, `seed: CHAT_SEED`, `streamComplete: qwenStreamComplete`. (A sealed visitor binds no generator, which is exactly the loop's `unbound`.)

Then the harness. It fakes only I/O and runs the route, the loop, the block registry, the message helpers, the stop flags (dev map) and the turn control for real. Import it FIRST in a test file.

```ts
// src/app/api/tools/chat/__tests__/turn-harness.ts
import { beforeEach, afterEach, vi, type Mock } from "vitest";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { turnStatusBlock } from "@/lib/tools/blocks";
import type { StreamChunk } from "@/lib/tools/chat-agent-loop";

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
}));
vi.mock("@/lib/engine/qwen/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
  getQwenClient: () => ({
    chat: {
      completions: {
        create: async (params: Record<string, unknown>, opts?: { signal?: AbortSignal }) => {
          qwen.calls.push(params);
          const n = qwen.calls.length;
          const failure = qwen.failAt.get(n);
          if (failure) throw failure;
          const round = qwen.rounds[n - 1] ?? (async function* () {})();
          const source = typeof round === "function" ? round() : round;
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

export const ledger: Array<{ action: string }> = [];
vi.mock("@/lib/billing/credit-gate", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/credit-gate")>()),
  creditGate: vi.fn(async () => ({ refusal: null, verdict: { tier: "pro" } })),
  billUsage: vi.fn(async ({ action }: { action: string }) => void ledger.push({ action })),
}));

export const HOOK_CARD = {
  type: "hook-card",
  props: { hookLine: "The cafeteria locks at 2am. My shift ends at 7." },
};
vi.mock("@/lib/tools/skill-dispatch", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/tools/skill-dispatch")>();
  const hooks = real.SKILL_TOOLS.find((s) => s.skillKey === "hooks")!;
  // The runner's engine is the I/O here: the skill keeps its real name, schema and price.
  const fakeHooks = { ...hooks, run: async () => ({ blocks: [HOOK_CARD], warnings: [] }) };
  return { ...real, SKILL_TOOLS: [fakeHooks], FREE_SKILL_TOOLS: [] };
});

export const kept: Promise<unknown>[] = [];
vi.mock("@/lib/server/keep-alive", () => ({ keepAlive: (work: Promise<unknown>) => void kept.push(work) }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { createOpenThreadLazy, getOpenThread } from "@/lib/threads/threads";
import { insertMessageOnce } from "@/lib/threads/messages";
import { __resetStopFlagsForTests } from "@/lib/threads/stop-flags";
import { POST } from "@/app/api/tools/chat/route";

export const THREAD = "thread-1";
let store: FakeMessagesDb;
export const db = () => store;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("CHAT_AGENT_DISPATCH", "true");
  vi.stubEnv("COMPOSED_CARDS", "false");
  ledger.length = 0;
  kept.length = 0;
  qwen.rounds = [];
  qwen.failAt.clear();
  qwen.calls = [];
  __resetStopFlagsForTests();
  store = fakeMessagesDb();
  store.tables.threads!.push({ id: THREAD, user_id: "u1", title: null, active_audience_id: null });
  (createClient as Mock).mockResolvedValue({
    ...store.client,
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "u1", is_anonymous: false } } }) },
  });
  (createServiceClient as Mock).mockReturnValue(store.client);
  const thread = { id: THREAD, user_id: "u1", active_audience_id: null };
  (createOpenThreadLazy as Mock).mockResolvedValue(thread);
  (getOpenThread as Mock).mockResolvedValue(thread);
});
afterEach(() => vi.unstubAllEnvs());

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
/** Round `n` (1-based) throws instead of streaming. */
export function failRound(n: number, error: Error): void {
  qwen.failAt.set(n, error);
}
/** Round `n` streams `first`, then waits for `release()` before streaming `rest`. */
export function hold(n: number, first: Array<{ text: string }>, ...rest: Array<Array<{ text: string }>>): () => void {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const toChunk = (t: { text: string }): StreamChunk => ({ choices: [{ delta: { content: t.text } }] });
  qwen.rounds[n - 1] = () =>
    (async function* () {
      for (const t of first) yield toChunk(t);
      await gate;
      for (const group of rest) for (const t of group) yield toChunk(t);
    })();
  return release;
}
/** The params of the most recent model call. */
export const lastRequest = () => qwen.calls.at(-1)!;

export function post(body: Record<string, unknown>, opts: { signal?: AbortSignal } = {}) {
  return POST(
    new Request("http://localhost/api/tools/chat", {
      method: "POST",
      body: JSON.stringify({ platform: "tiktok", ...body }),
      headers: { "Content-Type": "application/json" },
      signal: opts.signal,
    }),
  );
}

export async function readAll(res: Response): Promise<string> {
  return res.text();
}

/** A cut-off turn already in the thread, as Task 6 writes one. */
export function seedCutOffTurn(turnId: string, t: { ask: string; delivered: string[]; prose: string }): void {
  const rows = store.tables.messages!;
  const at = (i: number) => new Date(Date.UTC(2025, 11, 31, 0, 0, i)).toISOString();
  rows.push({ id: `seed-user-${turnId}`, thread_id: THREAD, role: "user", created_at: at(1), body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "markdown", props: { text: t.ask } }] } });
  t.delivered.forEach((skill, n) =>
    rows.push({ id: deriveRowId(turnId, `run:${n}`), thread_id: THREAD, role: "assistant", created_at: at(2 + n), body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "run-header", props: { skill } }, HOOK_CARD] } }),
  );
  rows.push({ id: deriveRowId(turnId, "text"), thread_id: THREAD, role: "assistant", created_at: at(10), body: { kcGenVersion: "gen.1.0.0", blocks: [{ type: "markdown", props: { text: t.prose } }] } });
  rows.push({ id: deriveRowId(turnId, "status"), thread_id: THREAD, role: "assistant", created_at: at(11), body: { kcGenVersion: "gen.1.0.0", blocks: [turnStatusBlock("cut-off", turnId, t.delivered)] } });
}

export { insertMessageOnce };
```

If the route reaches a table or a query-builder method the fake store does not answer (for example the audience resolver or the creator profile read), add that method to `fake-messages-db.ts` so it returns an empty result; never mock the route's own modules to get past it. In the abort tests, `Request` with a `signal` aborts `request.signal`; if your Node build does not propagate it, construct the request and dispatch the abort on `request.signal` through `AbortSignal.any` the same way.

- [ ] **Step 2: Write the failing tests**

```ts
// src/app/api/tools/chat/__tests__/route-turn-durability.test.ts
import { describe, expect, it } from "vitest";
import { db, failRound, hold, kept, ledger, post, readAll, script, HOOK_CARD, callRound, textRound } from "./turn-harness";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { setStopFlag } from "@/lib/threads/stop-flags";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const rowsOf = () => db().tables.messages!.filter((r) => r.role === "assistant");
const blocksOf = (r: Record<string, unknown>) => ((r.body as { blocks?: unknown[] }).blocks ?? (r.body as unknown[]));

describe("chat turn durability", () => {
  it("done: the run row is written before its bill, then the prose, and the meta frame carries the turnId", async () => {
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const sse = await readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));
    expect(sse).toContain(`"turnId":"${TURN}"`);
    const rows = rowsOf();
    expect(rows[0]!.id).toBe(deriveRowId(TURN, "run:0"));
    expect(blocksOf(rows[0]!)).toContainEqual(HOOK_CARD);
    expect(ledger).toEqual([{ action: "hooks" }]);
    expect(rows.at(-1)!.id).toBe(deriveRowId(TURN, "text"));
    expect(rows.some((r) => blocksOf(r).some((b) => (b as { type: string }).type === "turn-status"))).toBe(false);
  });

  it("an error after a paid run keeps the run and the prose, ends cut off, and never shows the raw error", async () => {
    script([callRound("generate_hooks", { topic: "x" }), textRound("Five hooks are")]);
    failRound(2, new Error("DashScope 500: InternalError.Algo"));
    const sse = await readAll(await post({ ask: "hooks", turnId: TURN }));
    expect(sse).toContain("The answer was cut off.");
    expect(sse).not.toContain("InternalError");
    const ids = rowsOf().map((r) => r.id);
    expect(ids).toContain(deriveRowId(TURN, "run:0"));
    const status = blocksOf(rowsOf().find((r) => r.id === deriveRowId(TURN, "status"))!)[0] as { props: { status: string; deliveredSkills: string[] } };
    expect(status.props).toMatchObject({ status: "cut-off", deliveredSkills: ["hooks"] });
    expect(ledger).toEqual([{ action: "hooks" }]);
  });

  it("Stop mid-prose keeps what streamed, marked stopped", async () => {
    const release = hold(1, [{ text: "Post three times a week " }]); // streams one chunk, then waits
    const stop = new AbortController();
    const res = await post({ ask: "how often should I post?", turnId: TURN }, { signal: stop.signal });
    const reading = readAll(res).catch(() => "");
    await setStopFlag("u1", TURN);
    stop.abort();
    release();
    await reading;
    await Promise.all(kept);
    const text = blocksOf(rowsOf().find((r) => r.id === deriveRowId(TURN, "text"))!)[0] as { props: { text: string } };
    expect(text.props.text).toBe("Post three times a week");
    const status = blocksOf(rowsOf().find((r) => r.id === deriveRowId(TURN, "status"))!)[0] as { props: { status: string } };
    expect(status.props.status).toBe("stopped");
  });

  it("leaving without Stop finishes the turn in the background and saves all of it", async () => {
    const release = hold(1, [{ text: "Post three times a week " }], [{ text: "and keep one day for a long one." }]);
    const leave = new AbortController();
    const res = await post({ ask: "how often should I post?", turnId: TURN }, { signal: leave.signal });
    const reading = readAll(res).catch(() => "");
    leave.abort(); // no flag: the creator closed the tab
    release();
    await reading;
    await Promise.all(kept);
    const text = blocksOf(rowsOf().find((r) => r.id === deriveRowId(TURN, "text"))!)[0] as { props: { text: string } };
    expect(text.props.text).toBe("Post three times a week and keep one day for a long one.");
    expect(rowsOf().some((r) => r.id === deriveRowId(TURN, "status"))).toBe(false);
  });

  it("a request with no turnId still works (an old client), under a server-minted id", async () => {
    script([textRound("Lead with the answer.")]);
    const sse = await readAll(await post({ ask: "help" }));
    expect(sse).toMatch(/"turnId":"[0-9a-f-]{36}"/);
    expect(rowsOf()).toHaveLength(1);
  });
});
```

The harness owns the exact signatures of `script`, `callRound`, `textRound`, `failRound`, `hold`. Write them so these tests read as above. `hold(n, …chunkGroups)` streams the first group in round `n`, then waits until `release()` before it streams the rest.

- [ ] **Step 3: Run them and see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/chat/__tests__/route-turn-durability.test.ts`
Expected: FAIL (no turnId in meta, no derived ids, the raw error leaks, nothing saved on Stop).

- [ ] **Step 4: Implement in the route**

1. Body: add `turnId?: unknown` and `resumeOf?: unknown` (Task 7 uses the second) to the body type. After the platform is normalised:

```ts
  // Turn durability (spec §4.1): the client mints the turnId; an old client gets one minted here.
  const turnId = parseTurnId(body.turnId) ?? crypto.randomUUID();
```

2. In the stream's `start`, create the control and the record before `send("meta", …)`, include the turnId in meta, and hook the disconnect:

```ts
      const control = new TurnControl({ userId: user.id, turnId });
      const record = new TurnRecord();
      request.signal.addEventListener("abort", () => void control.onDisconnect(), { once: true });
      control.startDeadline();
      send("meta", { coldStart, turnId });
```

3. Wrap the loop's callbacks so the record sees every frame: `onToken: (delta) => { record.text(delta); send("token", { delta }); }` and `onBlock: (block) => { record.block(block); send("block", { block }); }`.

4. Pass the new deps to `runChatAgentStream`:

```ts
              signal: control.signal,
              checkpoint: () => control.checkpoint(),
              persistRun: async (run, n) => {
                if (!openThread) return;
                const stamped = run.skillKey
                  ? [runHeaderBlock({ skill: run.skillKey, audienceLabel: activeAudience?.name, platform }), ...run.blocks]
                  : run.blocks;
                await insertMessageOnce(deriveRowId(turnId, `run:${n}`), openThread.id, "assistant", stamped, kcStamp().kcGenVersion);
                record.runPersisted(run.blocks, run.skillKey);
              },
```

5. Done path (the loop returned and `control.reason()` is null): delete the `for (const run of agentResult.skillRuns)` write (the loop wrote them), and write the blocks row and the text row with `insertMessageOnce(deriveRowId(turnId, "blocks"), …)` and `insertMessageOnce(deriveRowId(turnId, "text"), …)`, keeping today's `producedBlocks` / origin rule.

6. Every other exit goes through one function:

```ts
      const saveEarlyEnd = async (exit: "stopped" | "cut-off") => {
        if (!openThread) return;
        for (const row of record.rowsFor(exit, turnId)) {
          await insertMessageOnce(row.id, openThread.id, "assistant", row.blocks, kcStamp().kcGenVersion);
        }
      };
```

- After the loop returns: if `control.reason() === "stop"`, `await saveEarlyEnd("stopped")`; if `"deadline"` or `"unknown"`, `await saveEarlyEnd("cut-off")` and `send("error", { message: "The answer was cut off." })`; otherwise run the done path, then `send("done", {})`.
- In the `catch`: `control.reason() === "stop"` → `saveEarlyEnd("stopped")`; otherwise log `{ turnId, error: String(err) }` with `createLogger({ module: "tools.chat" })` and `saveEarlyEnd("cut-off")`, then `send("error", { message: "The answer was cut off." })`. Wrap `saveEarlyEnd` in its own try/catch that logs: a failed save must not throw out of `start`.
- `finally`: `control.dispose()`.

7. Pass the model, seed and stream from `chat-model.ts` (Step 1).

8. Keep the function alive after a disconnect (rule 3): move the body of `start` into `const work = (async () => { … })();`, then `keepAlive(work); await work;` inside `start`. Import `keepAlive` from `@/lib/server/keep-alive`.

9. Leave the persona / `runChatPipeline` path (8b) as it is except: its `catch` also sends the plain error copy.

- [ ] **Step 5: Run the new tests and the existing chat route suites**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/chat src/lib/tools`
Expected: PASS. The existing `route.test.ts` mocks `@/lib/threads/messages` without `insertMessageOnce`: add it to that mock, delegating to its `insertMessage` spy as `insertUserTurnUnlessRepeat` does, and update any assertion that expected run rows written after the loop.

- [ ] **Step 6: Commit**

```bash
git add src/app/api/tools/chat/route.ts src/app/api/tools/chat/__tests__ src/lib/tools/chat-model.ts src/lib/threads/__tests__/fake-messages-db.ts
git commit -m "feat(chat): every turn is saved as it ended — done, Stop, error or the soft deadline"
```

---

### Task 7: Retry the rest (server)

**Files:**
- Modify: `src/app/api/tools/chat/route.ts`
- Test: `src/app/api/tools/chat/__tests__/route-resume.test.ts`

**Interfaces:**
- Consumes: `turnStatusBlock`, `deriveRowId`, `parseTurnId`, `insertMessageOnce`, `loadMessages`, `SKILL_TOOLS`, `FREE_SKILL_TOOLS`.
- Produces: request body `resumeOf: <turnId>`; 409 `{ error: "nothing to resume" }` when the turn is not this thread's latest unresumed cut-off turn; the `resumed` marker row.

- [ ] **Step 1: Write the failing tests**

```ts
// src/app/api/tools/chat/__tests__/route-resume.test.ts
import { describe, expect, it } from "vitest";
import { db, ledger, post, readAll, script, seedCutOffTurn, textRound, callRound, lastRequest } from "./turn-harness";
import { deriveRowId } from "@/lib/threads/turn-ids";

const CUT = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const NEXT = "7d1f2e3a-1111-4222-8333-944455566677";

describe("Retry the rest", () => {
  it("continues after the cut-off turn: no user row, the delivered skill unbound, a resumed marker", async () => {
    seedCutOffTurn(CUT, { ask: "hooks for meal prep", delivered: ["hooks"], prose: "Five hooks are" });
    const usersBefore = db().userRows("thread-1").length;
    script([textRound("up. I'd open with the cafeteria one.")]);
    await readAll(await post({ ask: "hooks for meal prep", turnId: NEXT, resumeOf: CUT }));
    expect(db().userRows("thread-1")).toHaveLength(usersBefore);
    const tools = (lastRequest().tools as Array<{ function: { name: string } }>).map((t) => t.function.name);
    expect(tools).not.toContain("generate_hooks");
    expect(JSON.stringify(lastRequest().messages)).toContain("Your previous answer was cut off.");
    expect(db().tables.messages!.some((r) => r.id === deriveRowId(CUT, "resumed"))).toBe(true);
    expect(ledger).toEqual([]);
  });

  it("refuses a second resume of the same turn, an older cut-off turn, and a turn that was not cut off", async () => {
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    script([textRound("rest")]);
    await readAll(await post({ ask: "hooks", turnId: NEXT, resumeOf: CUT }));
    expect((await post({ ask: "hooks", turnId: "8e2a3b4c-2222-4333-8444-a55566677788", resumeOf: CUT })).status).toBe(409);
    expect((await post({ ask: "x", turnId: NEXT, resumeOf: "9f3b4c5d-3333-4444-8555-b66677788899" })).status).toBe(409);
  });

  it("a resume that breaks is cut off again, under its own turn, and can itself be resumed", async () => {
    seedCutOffTurn(CUT, { ask: "hooks", delivered: [], prose: "Part" });
    script([callRound("generate_hooks", { topic: "x" })]);
    // the harness's failRound makes round 2 throw
    const { failRound } = await import("./turn-harness");
    failRound(2, new Error("boom"));
    await readAll(await post({ ask: "hooks", turnId: NEXT, resumeOf: CUT }));
    expect(db().tables.messages!.some((r) => r.id === deriveRowId(NEXT, "status"))).toBe(true);
  });
});
```

Add `seedCutOffTurn(turnId, { ask, delivered, prose })` to the harness: it inserts the user row, a run row per delivered skill (with a `HOOK_CARD`), the prose row and the `cut-off` status row, with the derived ids, into the fake store. Add `lastRequest()`, the params of the most recent `chat.completions.create` call.

- [ ] **Step 2: Run them and see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/chat/__tests__/route-resume.test.ts`
Expected: FAIL (a user row is written, `generate_hooks` is bound, no marker).

- [ ] **Step 3: Implement**

1. Parse: `const resumeOf = parseTurnId(body.resumeOf);` (persona and meet requests ignore it).

2. After the thread's messages are loaded (`hydratedMessages`, ~:425) and before the user turn is written, when `resumeOf` is set:

```ts
  // ── Retry the rest (spec §4.5) ──
  let deliveredSkills: string[] = [];
  if (resumeOf) {
    const statuses = hydratedMessages.flatMap((m) =>
      (m.blocks as unknown[]).filter((b): b is TurnStatusBlock => (b as { type?: string }).type === "turn-status"),
    );
    const resumedIds = new Set(statuses.filter((s) => s.props.status === "resumed").map((s) => s.props.turnId));
    const latestCut = [...statuses].reverse().find((s) => s.props.status === "cut-off" && !resumedIds.has(s.props.turnId));
    if (!openThread || latestCut?.props.turnId !== resumeOf) {
      return Response.json({ error: "nothing to resume" }, { status: 409 });
    }
    // The marker is the guard: a second resume of this turn hits the same id.
    const { inserted } = await insertMessageOnce(
      deriveRowId(resumeOf, "resumed"),
      openThread.id,
      "assistant",
      [turnStatusBlock("resumed", resumeOf)],
      kcStamp().kcGenVersion,
    );
    if (!inserted) return Response.json({ error: "nothing to resume" }, { status: 409 });
    deliveredSkills = latestCut.props.deliveredSkills ?? [];
  }
```

Use the field name `loadMessages` actually returns for a message's blocks (read `src/lib/threads/messages.ts:283-290`).

3. Skip the user turn and the title when `resumeOf` is set: wrap the `insertUserTurnUnlessRepeat` / `setThreadTitleIfEmpty` block in `if (openThread && !resumeOf)`.

4. Bind no delivered skill. Replace `...(isSealedVisitor(user) ? { skills: FREE_SKILL_TOOLS } : {}),` with:

```ts
              ...(isSealedVisitor(user) || deliveredSkills.length > 0
                ? {
                    skills: (isSealedVisitor(user) ? FREE_SKILL_TOOLS : SKILL_TOOLS).filter(
                      (s) => !deliveredSkills.includes(s.skillKey),
                    ),
                  }
                : {}),
```

Import `SKILL_TOOLS` beside `FREE_SKILL_TOOLS`.

5. Tell the model. Append to the assembled bundle the loop receives as `ask` (not to `currentAsk`, which stays the creator's words):

```ts
const RESUME_NOTE =
  "\n\n[App note] Your previous answer was cut off. Continue it from where it stopped. The cards on screen are already delivered; do not make them again.";
```

`ask: resumeOf ? `${bundle}${RESUME_NOTE}` : bundle`, where `bundle` is the variable the route already passes as `ask`.

6. Do not apply the repeat-ask, guess and prose-call pins on a resume: set `repeatAskSkill`, `guessPinSkill` and `proseCallPinSkill` to undefined when `resumeOf` is set, so no pin forces a skill the resume is meant to skip.

- [ ] **Step 4: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/chat src/lib/tools`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/tools/chat/route.ts src/app/api/tools/chat/__tests__
git commit -m "feat(chat): Retry the rest — continue a cut-off turn without re-running what it delivered"
```

---

### Task 8: The client: turnId, Stop that stops, Retry the rest

**Files:**
- Modify: `src/hooks/queries/use-chat-stream.ts` — `stop` (:237-245), `start` (:250-300), the `meta` and `error` frame handling
- Modify: `src/lib/followup-context.ts:32-36`
- Modify: `src/components/app/home/composer.tsx` — `sendChatFollowup` (:2446-2472)
- Modify: `src/lib/thread-next/answer-parts.ts`
- Create: `src/components/thread-next/turn-status-line.tsx`
- Modify: `src/components/thread-next/thread-turn-next.tsx` — `PartView` (:379-440)
- Test: `src/hooks/queries/__tests__/use-chat-stream.stop.test.ts`, `src/lib/thread-next/__tests__/answer-parts.status.test.ts`, `src/components/thread-next/__tests__/turn-status-line.flag-on.test.tsx`

**Interfaces:**
- Consumes: `POST /api/tools/chat/stop`, request fields `turnId` and `resumeOf`, the `meta` frame's `turnId`, the `turn-status` block.
- Produces:
  - `FollowupHandler` opts gain `resumeOf?: string`.
  - `AnswerPart` gains `{ kind: "status"; index: number; status: "stopped" | "cut-off"; turnId: string; resumable: boolean }`.
  - `TurnStatusLine({ status, turnId, resumable, ask })`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/thread-next/__tests__/answer-parts.status.test.ts
import { describe, expect, it } from "vitest";
import { partsOf } from "@/lib/thread-next/answer-parts";

const A = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
const B = "7d1f2e3a-1111-4222-8333-944455566677";
const status = (s: string, turnId: string) => ({ type: "turn-status", props: { status: s, turnId } });
const md = (text: string) => ({ type: "markdown", props: { text } });

describe("partsOf — turn-status", () => {
  it("a stopped turn shows its prose and a Stopped line", () => {
    expect(partsOf([md("Post three times"), status("stopped", A)])).toEqual([
      { kind: "text", index: 0, text: "Post three times" },
      { kind: "status", index: 1, status: "stopped", turnId: A, resumable: false },
    ]);
  });

  it("a cut-off turn is resumable until a later resumed marker names it", () => {
    const open = partsOf([md("Part"), status("cut-off", A)]);
    expect(open.at(-1)).toMatchObject({ kind: "status", status: "cut-off", resumable: true });
    const done = partsOf([md("Part"), status("cut-off", A), status("resumed", A), md("the rest")]);
    expect(done.filter((p) => p.kind === "status")).toEqual([{ kind: "status", index: 1, status: "cut-off", turnId: A, resumable: false }]);
  });

  it("only the last open cut-off in the turn is resumable", () => {
    const parts = partsOf([status("cut-off", A), status("resumed", A), md("more"), status("cut-off", B)]);
    expect(parts.filter((p) => p.kind === "status").map((p) => (p as { resumable: boolean }).resumable)).toEqual([false, true]);
  });
});
```

```tsx
// src/components/thread-next/__tests__/turn-status-line.flag-on.test.tsx
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { FollowupContext } from "@/lib/followup-context";
import { TurnStatusLine } from "@/components/thread-next/turn-status-line";

const A = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";

describe("TurnStatusLine", () => {
  it("says Stopped, with no button", () => {
    render(<TurnStatusLine status="stopped" turnId={A} resumable={false} ask="x" />);
    expect(screen.getByText("Stopped")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers Retry the rest on a resumable cut-off turn, and sends the ask with resumeOf", () => {
    const send = vi.fn();
    render(
      <FollowupContext.Provider value={send}>
        <TurnStatusLine status="cut-off" turnId={A} resumable ask="hooks for meal prep" />
      </FollowupContext.Provider>,
    );
    expect(screen.getByText("The answer was cut off.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry the rest" }));
    expect(send).toHaveBeenCalledWith("hooks for meal prep", undefined, { resumeOf: A });
  });

  it("drops the button once resumed", () => {
    render(<TurnStatusLine status="cut-off" turnId={A} resumable={false} ask="x" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
```

```ts
// src/hooks/queries/__tests__/use-chat-stream.stop.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useChatStream } from "@/hooks/queries/use-chat-stream";
import { encodeSSE } from "@/test/fixtures/stage-events";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A chat response that sends `meta` and one token, then stays open until its request aborts. */
function openStream(signal: AbortSignal): Response {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(enc.encode(encodeSSE("meta", { coldStart: false })));
        c.enqueue(enc.encode(encodeSSE("token", { delta: "Post three times " })));
        signal.addEventListener("abort", () => c.error(Object.assign(new Error("aborted"), { name: "AbortError" })));
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );
}

beforeEach(() => vi.restoreAllMocks());

describe("useChatStream — turn id, Stop and the cut-off copy", () => {
  it("sends a fresh uuid turnId, and resumeOf when asked", async () => {
    const bodies: Record<string, unknown>[] = [];
    global.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(encodeSSE("done", {}), { status: 200, headers: { "Content-Type": "text/event-stream" } });
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hooks", "tiktok")));
    await act(async () => void (await result.current.start("hooks", "tiktok", undefined, { resumeOf: "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11" })));
    expect(bodies[0]!.turnId).toMatch(UUID);
    expect(bodies[1]!.turnId).not.toBe(bodies[0]!.turnId);
    expect(bodies[1]!.resumeOf).toBe("0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11");
  });

  it("Stop marks stopped at once, tells the server, THEN aborts the request", async () => {
    const events: string[] = [];
    let turnId = "";
    global.fetch = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (String(url).endsWith("/api/tools/chat/stop")) {
        events.push(`stop:${JSON.parse(String(init?.body)).turnId}`);
        return new Response(null, { status: 204 });
      }
      turnId = JSON.parse(String(init?.body)).turnId;
      init!.signal!.addEventListener("abort", () => events.push("abort"));
      return openStream(init!.signal!);
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    act(() => void result.current.start("how often should I post?", "tiktok"));
    await waitFor(() => expect(result.current.streamingText).toBe("Post three times "));
    act(() => result.current.stop());
    expect(result.current.isStopped).toBe(true);
    await waitFor(() => expect(events).toEqual([`stop:${turnId}`, "abort"]));
  });

  it("shows the plain cut-off line, never the server's error text", async () => {
    global.fetch = vi.fn(async () =>
      new Response(encodeSSE("error", { message: "DashScope 500: InternalError.Algo" }), {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      }),
    ) as unknown as typeof fetch;
    const { result } = renderHook(() => useChatStream());
    await act(async () => void (await result.current.start("hooks", "tiktok")));
    await waitFor(() => expect(result.current.error).toBe("The answer was cut off."));
  });
});
```

If `error` in the hook's state is an object rather than a string, assert on the field the turn renders (read how `use-chat-stream.ts` stores it).

- [ ] **Step 2: Run them and see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/thread-next/__tests__/answer-parts.status.test.ts src/components/thread-next/__tests__/turn-status-line.flag-on.test.tsx src/hooks/queries/__tests__/use-chat-stream.stop.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

1. `followup-context.ts`: `opts?: { cards?: string[]; anchor?: string; resumeOf?: string }`.

2. `use-chat-stream.ts`:
   - Add `const turnIdRef = useRef<string | null>(null);`.
   - In `start`, extend `opts` with `resumeOf?: string`; `const turnId = crypto.randomUUID(); turnIdRef.current = turnId;`; add `turnId` and `...(opts?.resumeOf ? { resumeOf: opts.resumeOf } : {})` to the body.
   - `stop`:

```ts
  const stop = useCallback(() => {
    const inFlight = abortRef.current;
    const turnId = turnIdRef.current;
    abortRef.current = null;
    if (isMountedRef.current) {
      setIsStreaming(false);
      if (inFlight) setIsStopped(true);
    }
    if (!inFlight) return;
    // Rule 1: the server must learn it was a Stop before it sees the disconnect, or it treats the
    // disconnect as the creator leaving and finishes the turn (rule 3). Bounded: a slow stop call
    // never holds the abort for more than 1.5 s.
    const told = turnId
      ? fetch('/api/tools/chat/stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ turnId }),
          signal: AbortSignal.timeout(1500),
        }).catch(() => undefined)
      : Promise.resolve();
    void told.then(() => inFlight.abort());
  }, []);
```

   - The `error` frame: set the hook's error to `'The answer was cut off.'` regardless of `data.message`.

3. `composer.tsx` `sendChatFollowup`: accept `opts?.resumeOf`. For a resume, do not call `setLastUserTurn(t)` (the cut-off turn's ask is already in the thread; a resume writes no user row, and a second bubble would be wrong); still call `showSentTurn()`, `chat.reset()` and `chat.start(t, platform, undefined, { resumeOf: opts.resumeOf })`. Read the "stopped tail" handling at `composer.tsx:2332-2352` and the live-turn rendering at `:4195` before editing. A resume must not trip `stoppedTailReset`: if it keys off `lastUserTurn`, set the resume's live turn to draw with no user bubble and leave `lastUserTurn` untouched.

4. `answer-parts.ts`: add the `status` variant to `AnswerPart`. In `partsOf`, before the `forEach`, compute the resumed set and the last open cut-off:

```ts
  const statusProps = (raw: unknown) => {
    const v = validateBlock(raw);
    return v.ok && v.block.type === "turn-status" ? (v.block.props as { status: string; turnId: string }) : null;
  };
  const resumed = new Set(blocks.map(statusProps).filter((p) => p?.status === "resumed").map((p) => p!.turnId));
  const lastOpenCut = [...blocks].reverse().map(statusProps).find((p) => p?.status === "cut-off" && !resumed.has(p.turnId))?.turnId ?? null;
```

   Then add a case (after `run-header`):

```ts
      case "turn-status": {
        const p = block.props as { status: "stopped" | "cut-off" | "resumed"; turnId: string };
        if (p.status === "resumed") return;
        parts.push({ kind: "status", index, status: p.status, turnId: p.turnId, resumable: p.status === "cut-off" && p.turnId === lastOpenCut });
        return;
      }
```

   `turn-status` is not in `RESULT_TYPES`, so a plain prose turn that was stopped keeps showing its prose.

5. `turn-status-line.tsx` (new look; muted text, no accent; the button uses the same quiet text-button style as the turn's Copy action in `streamed-text.tsx`):

```tsx
'use client';

import { useFollowupHandler } from '@/lib/followup-context';
import { useOncePerBurst } from './use-once-per-burst';

export function TurnStatusLine({
  status,
  turnId,
  resumable,
  ask,
}: {
  status: 'stopped' | 'cut-off';
  turnId: string;
  resumable: boolean;
  ask: string;
}) {
  const send = useOncePerBurst(useFollowupHandler());
  if (status === 'stopped') return <p className="text-[13px] text-foreground-muted">Stopped</p>;
  return (
    <div className="flex items-center gap-3 text-[13px] text-foreground-muted">
      <span>The answer was cut off.</span>
      {resumable && send ? (
        <button
          type="button"
          className="rounded-lg px-2 py-1 text-foreground-muted hover:bg-white/[0.06] hover:text-foreground"
          onClick={() => send(ask, undefined, { resumeOf: turnId })}
        >
          Retry the rest
        </button>
      ) : null}
    </div>
  );
}
```

   `text-foreground-muted` is the token `streamed-text.tsx:114` uses for its quiet action; the hover tint is the design system's 6 % border/hover step. If `useOncePerBurst` returns a wrapper with a different signature, call it the way `thread-turn-next.tsx:149` does.

6. `thread-turn-next.tsx` `PartView`: add

```tsx
    case "status":
      return <TurnStatusLine status={part.status} turnId={part.turnId} resumable={part.resumable} ask={userAsk} />;
```

   where `userAsk` is the turn's user text. Thread it into `PartView` from `ThreadTurnNext`'s props, which already carry the user turn for the turn header (read the component's props). Add `"status"` to `originalIndexOf`'s `default` branch (it already returns `part.index`).

- [ ] **Step 4: Run the tests and the thread suites**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/thread-next src/components/thread-next src/hooks/queries src/components/app/home`
Expected: PASS. The composer suite flakes under full-suite load (memory `suite-flakes-scraping-omni`): re-run a failing composer file alone before treating it as broken.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/queries src/lib/followup-context.ts src/components/app/home/composer.tsx src/lib/thread-next src/components/thread-next
git commit -m "feat(chat): Stop tells the server, cut-off turns offer Retry the rest"
```

---

### Task 9: Dev fault switch, live verification, docs, PR

**Files:**
- Modify: `src/lib/tools/chat-agent-loop.ts` (round head)
- Modify: `docs/superpowers/specs/2026-12-07-chat-turn-durability-design.md` (§4.5)
- Modify: `docs/MODEL-POLICY.md` is NOT touched.

**Interfaces:**
- Produces: env `CHAT_FAULT_AFTER_ROUND=<n>`, read only when `NODE_ENV !== "production"`: round `n + 1` throws `new Error("injected fault")`.

- [ ] **Step 1: Add the fault switch with a test**

In `chat-agent-loop-stop.test.ts`:

```ts
  it("the dev fault switch throws after round n, and never in production", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("CHAT_FAULT_AFTER_ROUND", "1");
    const stream = scripted([callChunks("generate_hooks", { topic: "x" }), [textChunk("later")]]);
    await expect(
      runChatAgentStream(input(), {
        streamComplete: stream,
        model: "m",
        seed: 1,
        skills: [hooksSkill(async () => ({ blocks: [HOOK_CARD], warnings: [] }))],
        billing: { gate: async () => ({ allowed: true }), bill: async () => {} },
      }),
    ).rejects.toThrow("injected fault");
    vi.stubEnv("NODE_ENV", "production");
    await expect(runChatAgentStream(input(), { streamComplete: scripted([[textChunk("ok")]]), model: "m", seed: 1, skills: [] })).resolves.toBeTruthy();
    vi.unstubAllEnvs();
  });
```

At the round head, after the checkpoint:

```ts
    // Dev only (turn durability §5): makes the error exit reachable in a live check.
    const faultAfter = process.env.NODE_ENV !== "production" ? Number(process.env.CHAT_FAULT_AFTER_ROUND) : NaN;
    if (Number.isInteger(faultAfter) && round > faultAfter) throw new Error("injected fault");
```

Run the loop suites; commit `test(chat): dev-only fault switch for the cut-off path`.

- [ ] **Step 2: Update the spec's §4.5**

Replace "appends the new rows (a new turnId) and rewrites the cut-off turn's status row to `resumed`, which hides Retry." with "appends a `resumed` marker row (id derived from the cut-off turnId, written insert-once, so a second resume of the same turn is a 409), then the new rows under a new turnId. The renderer hides Retry when a later marker names the turn." Commit `docs(spec): the resume appends a marker instead of rewriting a row`.

- [ ] **Step 3: Full checks**

Run, in order, and read each result:
- `node node_modules/typescript/bin/tsc --noEmit -p .` → exit 0
- `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools src/lib/threads src/app/api/tools src/lib/thread-next src/components/thread-next src/hooks/queries src/components/thread` → all pass
- Stop the dev server if one runs, then `next build` with the trunk env sourced → exit 0

- [ ] **Step 4: Live check (local dev, e2e user, no Apify)**

Start dev with `LIVE_SCRAPE_DEFAULT=false ENGINE_GUESS_PIN=false`, `APIFY_TOKEN` unset, `NEXT_PUBLIC_NEW_LOOK=true` (the `.claude/launch.json` entry `dev-thinking-off` in the engine-review worktree does this). Mint a session with `.scratch/engine-review-2/mint-session.ts` (magic link, no password). Then, through `/api/tools/chat`, fresh threads (`maven_active_thread=__new__`):
1. Stop mid-prose: POST, read until the first token, POST `/api/tools/chat/stop`, abort. Query the thread's messages: the prose row equals what was read, the status is `stopped`, and no later row appears within 30 s.
2. Stop mid-hooks run: ask "write me hooks for meal prep for night-shift nurses", stop during the run (after the `dispatch` frame). Check the credit ledger for the e2e user: no new hooks row for this turn. No hook cards in the thread.
3. Leave: POST and abort without the stop call. Within ~90 s the full turn is saved (prose and, for a hooks ask, the cards), with no status row.
4. Cut off: restart dev with `CHAT_FAULT_AFTER_ROUND=1`, ask for hooks: the cards are saved and billed once, the status is `cut-off` with `deliveredSkills: ["hooks"]`. Restart without the switch, Retry the rest from the browser: no second hooks run, no second charge, the continuation lands under the cut-off turn, and the Retry button is gone.
5. Browser: open the thread in the new look and screenshot the "Stopped" line and the "The answer was cut off." line with its button (raw Playwright with `animations: 'disabled'`; the ambient animations never settle).

Record what you saw, with the numbers, for the PR body. Stop the dev server when done.

- [ ] **Step 5: Push and open the PR**

Re-check `git rev-list --count HEAD..origin/main`; rebase if behind and re-run Step 3. Push the branch and open a PR to `main` titled `feat(chat): every turn is saved as it ended, and Stop stops the server`. The body states the four rules, what was verified live and what was not, and ends with the generated-with line. Do not merge.

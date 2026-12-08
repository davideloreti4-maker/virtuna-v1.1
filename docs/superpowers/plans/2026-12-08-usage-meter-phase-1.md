# Usage meter, phase 1 (shadow cost log) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record the real dollar cost of every Qwen call and every Apify run, attributed to the user and
action that caused it, in a new `usage_costs` table — with no change to what users see or pay.

**Architecture:** A per-request `AsyncLocalStorage` scope (`metered()` around each billing route) says
who and what a call is for. Every DashScope client gets a metering `fetch` (the OpenAI SDK's `fetch`
option) that reads token usage, including from streams; Apify's run helper reads each run's
`usageTotalUsd`. Each call writes one row; `recordUsage()` flips a request's rows to `delivered` when the
action is delivered. Credits stay the meter until phase 2.

**Tech Stack:** Next.js 16 route handlers, TypeScript, OpenAI SDK 6.22 (DashScope compatible mode),
apify-client 2.22, Supabase (service-role writes), Vitest 4 (node environment).

**Spec:** `docs/superpowers/specs/2026-12-08-usage-meter-design.md` (§3 rules, §4.1–4.4, §6 phase 1).

## Global Constraints

- Users see no change in this phase: no copy, UI, price, gate or 402 changes. `CREDIT_COSTS` and the credit quota math stay exactly as they are.
- Never show or ship a dollar budget to the client. (Budgets are phase 2; nothing here adds one.)
- Every ledger write is best-effort: it never throws into, delays, or fails a delivered result.
- Undelivered work is never counted against a user: its rows stay `delivered = false`.
- Calls outside any metered request are written with `user_id = null`, `action = 'unattributed'`.
- Never `supabase db push` (ledger drift). Dev and prod share ONE database: apply the migration through the SQL editor or the Supabase MCP `apply_migration`, only after the owner says yes.
- Tests exercise real behaviour; fakes only at I/O boundaries (DashScope HTTP, the Apify API, the database writer).
- Run Vitest as `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <paths>` (npx swallows output; Node 25 breaks jsdom storage). Never `pkill -f vitest`.
- Paid live runs (Apify, Qwen): one per case, and ask the owner before each Apify run.
- Stop the dev server the moment live checks are done.
- Merging to `main` deploys production: run `tsc`, the full suite and `next build` before pushing.
- Commit format `type(scope): description`, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File Structure

| File | Status | Responsibility |
|---|---|---|
| `src/lib/engine/qwen/cost.ts` | modify | Rates. Adds `usageToUsd()` (USD + per-modality audio rate); `calculateCost` unchanged in behaviour |
| `src/lib/billing/usage-context.ts` | create | The request scope: `metered`, `noteUsageUser`, `withUsageAction`, `currentUsageTag`, `trackUsageWrite`, `noteDelivered` |
| `src/lib/billing/cost-ledger.ts` | create | Rows and writes: `buildCostRow`, `recordCost`, `recordQwenUsage`, `markDelivered`, the Supabase writer |
| `supabase/migrations/20261208120000_usage_costs.sql` | create | The `usage_costs` table, indexes, RLS |
| `src/lib/engine/qwen/metered-fetch.ts` | create | `meteredFetch()` + `meterSseStream()`: reads usage off DashScope responses, strips the injected usage chunk |
| `src/lib/engine/qwen/client.ts`, `src/lib/ai/deepseek.ts`, `src/lib/ai/gemini.ts` | modify | Pass `fetch: meteredFetch(...)` to every DashScope client |
| `src/lib/billing/quota.ts` | modify | `getCreditQuotaVerdict` names the request's user + action |
| `src/lib/billing/record-usage.ts` | modify | A delivered action marks its cost rows delivered |
| 17 route files (listed in Task 5) | modify | `export const POST = metered(handlePost)` |
| `src/app/api/tools/chat/route.ts` | modify | Names the user for plain chat; marks the turn delivered |
| `src/lib/tools/chat-agent-loop.ts` | modify | Tags a dispatched skill's calls with the skill |
| `src/app/api/audiences/calibrate/route.ts` | modify | Names the user for the free audience build |
| `src/lib/scraping/apify-run.ts`, `src/lib/scraping/apify-provider.ts` | modify | `recordRunCost()` after every run (needs PR #685) |
| Tests | create | `cost-usd`, `usage-context`, `cost-ledger`, `metered-fetch`, `run-cost`, `metered-wiring` |

---

### Task 0: Workspace

**Files:** none.

- [ ] **Step 1: Confirm PR #685 has merged** (Task 6 hooks the run helper it adds).

Run: `gh pr view 685 --json state,mergeCommit -q '.state+" "+(.mergeCommit.oid // "")'`
Expected: `MERGED <sha>`. **Owner ruling 2026-12-08: while #685 is `OPEN`, do Tasks 1–5 and 7 now and
leave Task 6 (Apify metering, including its guard case) until #685 has merged.**

- [ ] **Step 2: Bring this branch up to `main`**

```bash
git fetch origin
git merge --no-edit origin/main
git rev-parse HEAD origin/main
git rev-list --count HEAD..origin/main
```
Expected: the count is `0`.

- [ ] **Step 3: Install dependencies** (a worktree shares no `node_modules`)

Run: `npm install`
Expected: exits 0; `node_modules/vitest/vitest.mjs` exists.

- [ ] **Step 4: Get an env file for the live checks in Task 7**

Run: `cp ../../../.env.local .env.local` (the trunk's copy). If the copy is refused, ask the owner to place `.env.local` in this worktree. Never print its values.

- [ ] **Step 5: Baseline the suite**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/billing src/lib/engine/qwen`
Expected: PASS. Note any failure here as pre-existing before changing code.

---

### Task 1: Dollar rates for the ledger

**Files:**
- Modify: `src/lib/engine/qwen/cost.ts`
- Test: `src/lib/engine/qwen/__tests__/cost-usd.test.ts`

**Interfaces:**
- Produces: `interface QwenUsage { prompt_tokens?: number | null; completion_tokens?: number | null; prompt_tokens_details?: { audio_tokens?: number | null } | null }`
- Produces: `interface UsageCost { usd: number; inputTokens: number; outputTokens: number; audioInputTokens: number; estimated: boolean }`
- Produces: `function usageToUsd(model: string, usage: QwenUsage | null | undefined): UsageCost`

- [ ] **Step 1: Write the failing test**

Create `src/lib/engine/qwen/__tests__/cost-usd.test.ts`:

```ts
/**
 * usageToUsd — the dollars the usage ledger stores per call. Rates are the provider's list prices
 * already held in cost.ts; these tests pin the arithmetic and the "estimated" flag, which the
 * phase-1 report uses to say how much of the spend was guessed rather than reported.
 */
import { describe, expect, it } from "vitest";
import { usageToUsd } from "../cost";

const M = 1_000_000;

describe("usageToUsd", () => {
  it("prices a reported qwen4-max call at its flat list rate", () => {
    const c = usageToUsd("qwen4-max", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    expect(c.usd).toBeCloseTo((10_000 * 1.5 + 1_000 * 4.5) / M, 12);
    expect(c).toMatchObject({ inputTokens: 10_000, outputTokens: 1_000, audioInputTokens: 0, estimated: false });
  });

  it("uses the context band for qwen3.7-flash, moving both rates", () => {
    const c = usageToUsd("qwen3.7-flash", { prompt_tokens: 40_000, completion_tokens: 1_000 });
    expect(c.usd).toBeCloseTo((40_000 * 0.1 + 1_000 * 0.4) / M, 12);
    expect(c.estimated).toBe(false);
  });

  it("bills omni-flash audio input at $3.00/M and the rest of the input at $0.40/M", () => {
    const c = usageToUsd("qwen3.5-omni-flash", {
      prompt_tokens: 10_000,
      completion_tokens: 500,
      prompt_tokens_details: { audio_tokens: 4_000 },
    });
    expect(c.usd).toBeCloseTo((6_000 * 0.4 + 4_000 * 3.0 + 500 * 2.2) / M, 12);
    expect(c.audioInputTokens).toBe(4_000);
  });

  it("never counts more audio tokens than input tokens", () => {
    const c = usageToUsd("qwen3.5-omni-flash", {
      prompt_tokens: 100,
      completion_tokens: 0,
      prompt_tokens_details: { audio_tokens: 500 },
    });
    expect(c.audioInputTokens).toBe(100);
    expect(c.usd).toBeCloseTo((100 * 3.0) / M, 12);
  });

  it("falls back to estimated tokens when the provider reported none", () => {
    const c = usageToUsd("qwen4-max", undefined);
    expect(c).toMatchObject({ inputTokens: 2_000, outputTokens: 800, estimated: true });
    expect(c.usd).toBeCloseTo((2_000 * 1.5 + 800 * 4.5) / M, 12);
  });

  it("marks an unknown model estimated and prices it like qwen3.6-flash", () => {
    const c = usageToUsd("qwen9-mystery", { prompt_tokens: 1_000, completion_tokens: 1_000 });
    expect(c.estimated).toBe(true);
    expect(c.usd).toBeCloseTo((1_000 * 0.25 + 1_000 * 1.5) / M, 12);
  });

  it("prices the free omni-plus preview at zero without calling it an estimate", () => {
    const c = usageToUsd("qwen3.5-omni-plus", { prompt_tokens: 5_000, completion_tokens: 500 });
    expect(c).toMatchObject({ usd: 0, estimated: false });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/qwen/__tests__/cost-usd.test.ts`
Expected: FAIL — `usageToUsd` is not exported.

- [ ] **Step 3: Implement**

In `src/lib/engine/qwen/cost.ts`, directly after the line `const FALLBACK_OUTPUT_TOKENS = 800;` (and
before `export function calculateCost`), add:

```ts
/**
 * Input rates that differ by MODALITY. DashScope bills qwen3.5-omni-flash's AUDIO input at $3.00/M
 * against $0.40/M for text, image and video (list, 2026-11-25) — the flat table above cannot hold that.
 * Read only by `usageToUsd` (the usage ledger); `calculateCost` keeps its one-rate behaviour.
 */
const AUDIO_INPUT_RATE: Record<string, number> = {
  "qwen3.5-omni-flash": 3.0 / 1_000_000,
};

/** The rates for one call: the band its input falls in, else the flat row; undefined when unknown. */
function ratesFor(model: string, inputTokens: number): { input: number; output: number } | undefined {
  return TIERED_PRICING[model]?.find((t) => inputTokens <= t.maxInputTokens) ?? PRICING[model];
}

/** The `usage` object DashScope returns (OpenAI shape, plus the modality split on omni calls). */
export interface QwenUsage {
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  prompt_tokens_details?: { audio_tokens?: number | null } | null;
}

export interface UsageCost {
  usd: number;
  inputTokens: number;
  outputTokens: number;
  audioInputTokens: number;
  /** True when the tokens or the model's rate were guessed rather than reported. */
  estimated: boolean;
}

/**
 * One call's cost in US DOLLARS, for the usage ledger. Never throws. Missing usage falls back to the
 * same token guesses `calculateCost` uses, and an unknown model to qwen3.6-flash's rate — both marked
 * `estimated`, so the ledger can say how much of the spend was guessed.
 */
export function usageToUsd(model: string, usage: QwenUsage | null | undefined): UsageCost {
  const reported = usage?.prompt_tokens != null && usage?.completion_tokens != null;
  const inputTokens = usage?.prompt_tokens ?? FALLBACK_INPUT_TOKENS;
  const outputTokens = usage?.completion_tokens ?? FALLBACK_OUTPUT_TOKENS;
  const audioInputTokens = Math.min(usage?.prompt_tokens_details?.audio_tokens ?? 0, inputTokens);
  const known = ratesFor(model, inputTokens);
  const rates = known ?? PRICING["qwen3.6-flash"]!;
  const audioRate = AUDIO_INPUT_RATE[model] ?? rates.input;
  const usd =
    (inputTokens - audioInputTokens) * rates.input + audioInputTokens * audioRate + outputTokens * rates.output;
  return { usd, inputTokens, outputTokens, audioInputTokens, estimated: !reported || !known };
}
```

Then make `calculateCost` use the shared lookup. Replace these two lines inside `calculateCost`:

```ts
  const band = TIERED_PRICING[model]?.find((t) => input <= t.maxInputTokens);
  const knownRates = band ?? PRICING[model];
```

with:

```ts
  const knownRates = ratesFor(model, input);
```

- [ ] **Step 4: Run the new and the existing cost tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/qwen/__tests__/cost-usd.test.ts src/lib/engine/qwen/__tests__/cost.test.ts`
Expected: PASS (both files).

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/qwen/cost.ts src/lib/engine/qwen/__tests__/cost-usd.test.ts
git commit -m "feat(billing): usageToUsd prices a Qwen call in dollars, audio input at its own rate

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The request usage scope

**Files:**
- Create: `src/lib/billing/usage-context.ts`
- Test: `src/lib/billing/__tests__/usage-context.test.ts`

**Interfaces:**
- Produces: `const UNATTRIBUTED = "unattributed"`
- Produces: `interface UsageTag { requestId: string | null; userId: string | null; action: string; delivered: boolean }`
- Produces: `function metered<A extends unknown[], R>(handler: (...args: A) => Promise<R>): (...args: A) => Promise<R>`
- Produces: `function noteUsageUser(userId: string, action: string): void`
- Produces: `function withUsageAction<T>(action: string, fn: () => Promise<T>): Promise<T>`
- Produces: `function currentUsageTag(): UsageTag`
- Produces: `function trackUsageWrite(write: Promise<unknown>): void`
- Produces: `function noteDelivered(action: string): { requestId: string; pending: Promise<unknown>[] } | null`

- [ ] **Step 1: Write the failing test**

Create `src/lib/billing/__tests__/usage-context.test.ts`:

```ts
/**
 * The usage scope is real AsyncLocalStorage — nothing here is faked. The case that matters most is
 * the streaming one: a route returns its Response at once and the model calls run later, inside the
 * stream's start(); those calls must still know whose request they belong to.
 */
import { describe, expect, it } from "vitest";
import {
  UNATTRIBUTED,
  currentUsageTag,
  metered,
  noteDelivered,
  noteUsageUser,
  trackUsageWrite,
  withUsageAction,
} from "../usage-context";

const tick = () => new Promise((r) => setTimeout(r, 5));

describe("usage scope", () => {
  it("is unattributed outside any metered request", () => {
    expect(currentUsageTag()).toEqual({ requestId: null, userId: null, action: UNATTRIBUTED, delivered: false });
    expect(noteDelivered("hooks")).toBeNull();
  });

  it("attributes a request once the gate names the user and action; the first action wins", async () => {
    const tag = await metered(async () => {
      expect(currentUsageTag()).toMatchObject({ userId: null, action: UNATTRIBUTED });
      noteUsageUser("u1", "chat");
      noteUsageUser("u2", "hooks");
      await tick();
      return currentUsageTag();
    })();
    expect(tag).toMatchObject({ userId: "u1", action: "chat", delivered: false });
    expect(tag.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("follows work into a streaming body that runs after the handler returned", async () => {
    const handler = metered(async () => {
      noteUsageUser("u1", "score");
      return new ReadableStream<string>({
        async start(controller) {
          await tick();
          const tag = currentUsageTag();
          controller.enqueue(`${tag.action}:${tag.userId}`);
          controller.close();
        },
      });
    });
    const body = await handler();
    const { value } = await body.getReader().read();
    expect(value).toBe("score:u1");
  });

  it("tags a skill's calls with the skill inside a chat turn, sharing the request", async () => {
    await metered(async () => {
      noteUsageUser("u1", "chat");
      const outer = currentUsageTag();
      const inner = await withUsageAction("hooks", async () => {
        await tick();
        return currentUsageTag();
      });
      expect(inner).toMatchObject({ action: "hooks", userId: "u1", requestId: outer.requestId });
      expect(currentUsageTag().action).toBe("chat");
    })();
  });

  it("marks only the delivered action, and hands back the writes to wait for", async () => {
    await metered(async () => {
      noteUsageUser("u1", "chat");
      const write = Promise.resolve("row");
      trackUsageWrite(write);
      const noted = noteDelivered("hooks");
      expect(noted?.pending).toEqual([write]);
      expect(currentUsageTag().delivered).toBe(false);
      await withUsageAction("hooks", async () => {
        expect(currentUsageTag().delivered).toBe(true);
      });
    })();
  });

  it("keeps concurrent requests apart", async () => {
    const run = (user: string) =>
      metered(async () => {
        noteUsageUser(user, "read");
        await tick();
        return currentUsageTag();
      })();
    const [a, b] = await Promise.all([run("a"), run("b")]);
    expect(a.userId).toBe("a");
    expect(b.userId).toBe("b");
    expect(a.requestId).not.toBe(b.requestId);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/billing/__tests__/usage-context.test.ts`
Expected: FAIL — cannot resolve `../usage-context`.

- [ ] **Step 3: Implement**

Create `src/lib/billing/usage-context.ts`:

```ts
/**
 * THE USAGE SCOPE — who and what a model call or scrape is for, without threading ids through
 * 38 call sites.
 *
 * A billing route exports its handler through `metered()`, which opens a scope for the request. The
 * gate (`getCreditQuotaVerdict`) then names the user and action with `noteUsageUser`. Every metered
 * client reads the scope when its call finishes (`currentUsageTag`) and writes one ledger row
 * (cost-ledger.ts). Work started inside the handler — a streaming body's start(), a kept-alive
 * promise — inherits the scope, because AsyncLocalStorage follows async continuations.
 *
 * A chat turn can run a skill: `withUsageAction` opens a CHILD scope for it that shares the request
 * (its id, user, delivered set and write list) but tags calls with the skill.
 *
 * Outside any scope (crons, scripts, a route not yet wrapped) a call is `unattributed`.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

export const UNATTRIBUTED = "unattributed";

interface RequestUsage {
  requestId: string;
  userId: string | null;
  /** The request's own action. The first one named wins. */
  action: string | null;
  /** Actions delivered in this request. */
  delivered: Set<string>;
  /** Ledger writes started in this request, so a delivery can wait for them. */
  writes: Promise<unknown>[];
}

interface UsageScope {
  request: RequestUsage;
  /** Set only in a child scope (`withUsageAction`). */
  action: string | null;
}

const store = new AsyncLocalStorage<UsageScope>();

/** What a call made right now is for. */
export interface UsageTag {
  requestId: string | null;
  userId: string | null;
  action: string;
  /** Whether that action was already delivered in this request. */
  delivered: boolean;
}

/** Wrap a route handler: `export const POST = metered(handlePost)`. */
export function metered<A extends unknown[], R>(handler: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return (...args: A) =>
    store.run(
      {
        request: { requestId: randomUUID(), userId: null, action: null, delivered: new Set(), writes: [] },
        action: null,
      },
      () => handler(...args),
    );
}

/** Name the request's user and action. Later calls never overwrite what is already set. */
export function noteUsageUser(userId: string, action: string): void {
  const scope = store.getStore();
  if (!scope) return;
  scope.request.userId ??= userId;
  scope.request.action ??= action;
}

/** Run `fn` with its calls tagged as `action`, inside the same request. */
export function withUsageAction<T>(action: string, fn: () => Promise<T>): Promise<T> {
  const scope = store.getStore();
  if (!scope) return fn();
  return store.run({ request: scope.request, action }, fn);
}

export function currentUsageTag(): UsageTag {
  const scope = store.getStore();
  if (!scope) return { requestId: null, userId: null, action: UNATTRIBUTED, delivered: false };
  const action = scope.action ?? scope.request.action ?? UNATTRIBUTED;
  return {
    requestId: scope.request.requestId,
    userId: scope.request.userId,
    action,
    delivered: scope.request.delivered.has(action),
  };
}

/** Remember a ledger write so a later delivery waits for it. No-op outside a scope. */
export function trackUsageWrite(write: Promise<unknown>): void {
  store.getStore()?.request.writes.push(write);
}

/**
 * Mark `action` delivered in this request. Returns the request id and the writes to wait for before
 * flipping stored rows, or null outside a scope. Synchronous on purpose: rows written after this call
 * are stored delivered at once.
 */
export function noteDelivered(action: string): { requestId: string; pending: Promise<unknown>[] } | null {
  const scope = store.getStore();
  if (!scope) return null;
  scope.request.delivered.add(action);
  return { requestId: scope.request.requestId, pending: [...scope.request.writes] };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/billing/__tests__/usage-context.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/billing/usage-context.ts src/lib/billing/__tests__/usage-context.test.ts
git commit -m "feat(billing): request usage scope says who and what each model call is for

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The cost ledger and its table

**Files:**
- Create: `src/lib/billing/cost-ledger.ts`
- Create: `supabase/migrations/20261208120000_usage_costs.sql`
- Test: `src/lib/billing/__tests__/cost-ledger.test.ts`

**Interfaces:**
- Consumes (Task 1): `usageToUsd(model, usage): UsageCost`, `type QwenUsage`
- Consumes (Task 2): `currentUsageTag()`, `trackUsageWrite()`, `noteDelivered()`, `type UsageTag`, `UNATTRIBUTED`
- Produces: `interface CostEntry { provider: "qwen" | "apify"; model: string; providerRef?: string | null; inputTokens?: number | null; outputTokens?: number | null; audioInputTokens?: number | null; usd: number; estimated: boolean }`
- Produces: `interface CostRow` (the `usage_costs` insert shape, snake_case)
- Produces: `interface CostLedgerWriter { insert(row: CostRow): Promise<void>; markDelivered(requestId: string, action: string): Promise<void> }`
- Produces: `buildCostRow(entry: CostEntry, tag: UsageTag): CostRow`
- Produces: `recordCost(entry: CostEntry): void`
- Produces: `recordQwenUsage(model: string, usage: QwenUsage | null | undefined): void`
- Produces: `markDelivered(action: string): Promise<void>`
- Produces: `supabaseCostWriter(getClient?: () => SupabaseClient): CostLedgerWriter`
- Produces: `_setCostWriterForTest(writer: CostLedgerWriter | null): void`

- [ ] **Step 1: Write the migration**

Create `supabase/migrations/20261208120000_usage_costs.sql`:

```sql
-- usage_costs — what every model call and scrape really cost us, per user and action.
-- Spec: docs/superpowers/specs/2026-12-08-usage-meter-design.md §4.4.
-- Phase 1 (shadow): written, never read by any gate. Phase 2's weekly meter sums `usd` over
-- `delivered` rows. Service-role writes only: no user policy, so a user can neither read nor mint rows.
-- Apply through the SQL editor (or MCP apply_migration) — never `supabase db push` (ledger drift).

create table if not exists public.usage_costs (
  id                 bigint generated always as identity primary key,
  user_id            uuid references auth.users(id) on delete set null,
  action             text not null,
  request_id         uuid,
  provider           text not null check (provider in ('qwen', 'apify')),
  model              text not null,
  provider_ref       text,
  input_tokens       integer,
  output_tokens      integer,
  audio_input_tokens integer,
  usd                numeric(12, 6) not null check (usd >= 0),
  estimated          boolean not null default false,
  delivered          boolean not null default false,
  created_at         timestamptz not null default now()
);

create index if not exists usage_costs_user_time
  on public.usage_costs (user_id, created_at) where delivered;
create index if not exists usage_costs_request
  on public.usage_costs (request_id, action);

alter table public.usage_costs enable row level security;
```

- [ ] **Step 2: Write the failing test**

Create `src/lib/billing/__tests__/cost-ledger.test.ts`:

```ts
/**
 * The ledger's database is the one I/O boundary here, so it is the only thing replaced: an in-memory
 * writer records inserts and deliveries in order. The scope, the row building and the delivery
 * ordering all run for real.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  _setCostWriterForTest,
  buildCostRow,
  markDelivered,
  recordCost,
  recordQwenUsage,
  supabaseCostWriter,
  type CostLedgerWriter,
  type CostRow,
} from "../cost-ledger";
import { UNATTRIBUTED, metered, noteUsageUser, withUsageAction } from "../usage-context";

function memoryWriter(insertDelayMs = 0) {
  const rows: CostRow[] = [];
  const events: string[] = [];
  const writer: CostLedgerWriter = {
    async insert(row) {
      await new Promise((r) => setTimeout(r, insertDelayMs));
      rows.push(row);
      events.push(`insert:${row.action}`);
    },
    async markDelivered(requestId, action) {
      events.push(`deliver:${action}`);
      for (const r of rows) if (r.request_id === requestId && r.action === action) r.delivered = true;
    },
  };
  return { writer, rows, events };
}

const settle = () => new Promise((r) => setTimeout(r, 40));
const OUTSIDE = { requestId: null, userId: null, action: UNATTRIBUTED, delivered: false };
const call = {
  provider: "qwen" as const,
  model: "qwen4-max",
  inputTokens: 100,
  outputTokens: 10,
  usd: 0.000195,
  estimated: false,
};

afterEach(() => _setCostWriterForTest(null));

describe("cost ledger", () => {
  it("builds an unattributed row outside any request", () => {
    expect(buildCostRow(call, OUTSIDE)).toEqual({
      user_id: null,
      action: "unattributed",
      request_id: null,
      provider: "qwen",
      model: "qwen4-max",
      provider_ref: null,
      input_tokens: 100,
      output_tokens: 10,
      audio_input_tokens: null,
      usd: 0.000195,
      estimated: false,
      delivered: false,
    });
  });

  it("writes a call's row under the request's user and action", async () => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    await metered(async () => {
      noteUsageUser("u1", "hooks");
      recordCost(call);
    })();
    await settle();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: "u1", action: "hooks", delivered: false });
    expect(rows[0].request_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("a delivery waits for pending writes, then marks only that action's rows", async () => {
    const { writer, rows, events } = memoryWriter(15);
    _setCostWriterForTest(writer);
    await metered(async () => {
      noteUsageUser("u1", "chat");
      recordCost(call); // chat
      await withUsageAction("hooks", async () => recordCost(call));
      await markDelivered("hooks");
      recordCost(call); // chat, after the hooks delivery
      await withUsageAction("hooks", async () => recordCost(call)); // hooks, after its delivery
    })();
    await settle();
    expect(events.slice(0, 3)).toEqual(["insert:chat", "insert:hooks", "deliver:hooks"]);
    expect(rows.filter((r) => r.action === "hooks").map((r) => r.delivered)).toEqual([true, true]);
    expect(rows.filter((r) => r.action === "chat").map((r) => r.delivered)).toEqual([false, false]);
  });

  it("never throws when the database refuses a write or a delivery", async () => {
    _setCostWriterForTest({
      insert: async () => {
        throw new Error("db down");
      },
      markDelivered: async () => {
        throw new Error("db down");
      },
    });
    await expect(
      metered(async () => {
        noteUsageUser("u1", "read");
        recordCost(call);
        await markDelivered("read");
      })(),
    ).resolves.toBeUndefined();
  });

  it("prices a Qwen call from its reported usage", async () => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    recordQwenUsage("qwen4-max", { prompt_tokens: 10_000, completion_tokens: 1_000 });
    await settle();
    expect(rows[0]).toMatchObject({ action: "unattributed", input_tokens: 10_000, output_tokens: 1_000, estimated: false });
    expect(rows[0].usd).toBeCloseTo(0.0195, 6);
  });

  it("writes nothing and throws nothing when there is no service key", async () => {
    const writer = supabaseCostWriter(() => {
      throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
    });
    await expect(writer.insert(buildCostRow(call, OUTSIDE))).resolves.toBeUndefined();
    await expect(writer.markDelivered("r", "read")).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/billing/__tests__/cost-ledger.test.ts`
Expected: FAIL — cannot resolve `../cost-ledger`.

- [ ] **Step 4: Implement**

Create `src/lib/billing/cost-ledger.ts`:

```ts
/**
 * THE COST LEDGER — one `usage_costs` row per model call or scrape, in dollars, attributed through
 * the usage scope (usage-context.ts).
 *
 * Phase 1 of the usage meter (spec 2026-12-08): written, never read by a gate. Best-effort all the
 * way down, like `recordUsage`: a write that fails is logged and dropped, and nothing here can throw
 * into, delay, or fail the call or the result it is metering. Each write is kept alive past the
 * response (`keepAlive`), so a call that finishes while a stream is still open is not lost when the
 * function would otherwise freeze.
 *
 * Delivery: a row is written `delivered = false` unless its action was already delivered in this
 * request. `markDelivered(action)` (called from `recordUsage`) waits for the request's pending writes
 * and flips that action's rows. Undelivered work never counts against the user (spec rule 3).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { usageToUsd, type QwenUsage } from "@/lib/engine/qwen/cost";
import { createLogger } from "@/lib/logger";
import { keepAlive } from "@/lib/server/keep-alive";
import { createServiceClient } from "@/lib/supabase/service";

import { currentUsageTag, noteDelivered, trackUsageWrite, type UsageTag } from "./usage-context";

const log = createLogger({ module: "billing.cost-ledger" });

export interface CostEntry {
  provider: "qwen" | "apify";
  /** The model id, or the Apify actor id. */
  model: string;
  /** The Apify run id. */
  providerRef?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  audioInputTokens?: number | null;
  usd: number;
  estimated: boolean;
}

/** The `usage_costs` insert shape. */
export interface CostRow {
  user_id: string | null;
  action: string;
  request_id: string | null;
  provider: "qwen" | "apify";
  model: string;
  provider_ref: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  audio_input_tokens: number | null;
  usd: number;
  estimated: boolean;
  delivered: boolean;
}

export interface CostLedgerWriter {
  insert(row: CostRow): Promise<void>;
  markDelivered(requestId: string, action: string): Promise<void>;
}

export function buildCostRow(entry: CostEntry, tag: UsageTag): CostRow {
  return {
    user_id: tag.userId,
    action: tag.action,
    request_id: tag.requestId,
    provider: entry.provider,
    model: entry.model,
    provider_ref: entry.providerRef ?? null,
    input_tokens: entry.inputTokens ?? null,
    output_tokens: entry.outputTokens ?? null,
    audio_input_tokens: entry.audioInputTokens ?? null,
    // numeric(12,6): round here so the stored value is the value we computed with.
    usd: Math.max(0, Math.round(entry.usd * 1_000_000) / 1_000_000),
    estimated: entry.estimated,
    delivered: tag.delivered,
  };
}

/**
 * The real writer. The service client is built on first use; without the service key (local dev)
 * it logs once and writes nothing. supabase-js RETURNS errors rather than throwing them, so each
 * error is thrown here on purpose, for `recordCost` to log.
 */
export function supabaseCostWriter(
  getClient: () => SupabaseClient = () => createServiceClient() as unknown as SupabaseClient,
): CostLedgerWriter {
  let client: SupabaseClient | null | undefined;
  const get = (): SupabaseClient | null => {
    if (client === undefined) {
      try {
        client = getClient();
      } catch (err) {
        client = null;
        log.warn("usage_cost_writer_disabled", { error: err instanceof Error ? err.message : String(err) });
      }
    }
    return client;
  };
  return {
    async insert(row) {
      const c = get();
      if (!c) return;
      const { error } = await c.from("usage_costs").insert(row);
      if (error) throw new Error(error.message);
    },
    async markDelivered(requestId, action) {
      const c = get();
      if (!c) return;
      const { error } = await c
        .from("usage_costs")
        .update({ delivered: true })
        .eq("request_id", requestId)
        .eq("action", action);
      if (error) throw new Error(error.message);
    },
  };
}

let writer: CostLedgerWriter | null = null;
const activeWriter = (): CostLedgerWriter => (writer ??= supabaseCostWriter());

/** The database is the I/O boundary: tests swap it for an in-memory writer. `null` restores the real one. */
export function _setCostWriterForTest(next: CostLedgerWriter | null): void {
  writer = next;
}

/** Write one call's cost. Never throws, never awaited by the caller. */
export function recordCost(entry: CostEntry): void {
  const row = buildCostRow(entry, currentUsageTag());
  const write = activeWriter()
    .insert(row)
    .catch((err: unknown) => {
      log.warn("usage_cost_write_failed", {
        provider: row.provider,
        model: row.model,
        action: row.action,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  trackUsageWrite(write);
  keepAlive(write);
}

/** The metering fetch's sink for DashScope calls (metered-fetch.ts). */
export function recordQwenUsage(model: string, usage: QwenUsage | null | undefined): void {
  const cost = usageToUsd(model, usage);
  recordCost({
    provider: "qwen",
    model,
    inputTokens: cost.inputTokens,
    outputTokens: cost.outputTokens,
    audioInputTokens: cost.audioInputTokens,
    usd: cost.usd,
    estimated: cost.estimated,
  });
}

/** `action` was delivered in this request: its cost rows count. Never throws. */
export async function markDelivered(action: string): Promise<void> {
  const noted = noteDelivered(action);
  if (!noted) return;
  await Promise.allSettled(noted.pending);
  try {
    await activeWriter().markDelivered(noted.requestId, action);
  } catch (err) {
    log.warn("usage_cost_deliver_failed", { action, error: err instanceof Error ? err.message : String(err) });
  }
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/billing/__tests__/cost-ledger.test.ts src/lib/billing/__tests__/usage-context.test.ts`
Expected: PASS.

- [ ] **Step 6: Type-check**

Run: `node node_modules/typescript/bin/tsc --noEmit`
Expected: no errors. (`usage_costs` is not in `database.types.ts`; the writer uses an untyped `SupabaseClient` exactly as `record-usage.ts` does, so this compiles.)

- [ ] **Step 7: Commit**

```bash
git add src/lib/billing/cost-ledger.ts src/lib/billing/__tests__/cost-ledger.test.ts supabase/migrations/20261208120000_usage_costs.sql
git commit -m "feat(billing): usage_costs ledger, one row per call, delivered on delivery

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Meter every DashScope call

**Files:**
- Create: `src/lib/engine/qwen/metered-fetch.ts`
- Modify: `src/lib/engine/qwen/client.ts:15` (the `new OpenAI(...)` line in `getQwenClient`)
- Modify: `src/lib/ai/deepseek.ts:32`, `src/lib/ai/gemini.ts:32` (their `new OpenAI(...)` lines)
- Test: `src/lib/engine/qwen/__tests__/metered-fetch.test.ts`

**Interfaces:**
- Consumes (Task 1): `type QwenUsage`
- Consumes (Task 3): `recordQwenUsage(model, usage)` (the production sink)
- Produces: `type UsageSink = (model: string, usage: QwenUsage | undefined) => void`
- Produces: `function meteredFetch(opts: { base?: typeof fetch; onUsage: UsageSink }): typeof fetch`
- Produces: `function meterSseStream(source: ReadableStream<Uint8Array>, opts: { strip: boolean; onDone: (usage: QwenUsage | undefined) => void }): ReadableStream<Uint8Array>`

- [ ] **Step 1: Write the failing test**

Create `src/lib/engine/qwen/__tests__/metered-fetch.test.ts`:

```ts
/**
 * The metering fetch, driven by the REAL OpenAI SDK against a local HTTP server that answers like
 * DashScope's compatible mode. The server is the only stand-in (the provider is the I/O boundary);
 * the SDK's own request building, SSE parsing and stream iteration all run for real — which is the
 * point, because the risk here is breaking what the SDK hands the caller.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import OpenAI from "openai";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { QwenUsage } from "../cost";
import { meteredFetch } from "../metered-fetch";

let server: Server;
let baseURL: string;
let lastBody: Record<string, unknown> = {};

const sse = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const chunk = (model: unknown, content: string, finish: string | null) => ({
  id: "c1",
  object: "chat.completion.chunk",
  created: 0,
  model,
  choices: [{ index: 0, delta: { content }, finish_reason: finish }],
});

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      lastBody = JSON.parse(raw);
      if (lastBody.model === "refused") {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "bad request" } }));
        return;
      }
      if (lastBody.stream) {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(sse(chunk(lastBody.model, "Hel", null)));
        res.write(sse(chunk(lastBody.model, "lo", "stop")));
        const options = lastBody.stream_options as { include_usage?: boolean } | undefined;
        if (options?.include_usage) {
          res.write(sse({ id: "c1", object: "chat.completion.chunk", created: 0, model: lastBody.model, choices: [], usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 } }));
        }
        res.end("data: [DONE]\n\n");
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id: "c1",
          object: "chat.completion",
          created: 0,
          model: lastBody.model,
          choices: [{ index: 0, message: { role: "assistant", content: "Hello" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

type Seen = Array<{ model: string; usage: QwenUsage | undefined }>;
const clientFor = (seen: Seen) =>
  new OpenAI({
    apiKey: "test",
    baseURL,
    maxRetries: 0,
    fetch: meteredFetch({ onUsage: (model, usage) => seen.push({ model, usage }) }),
  });
const settle = () => new Promise((r) => setTimeout(r, 30));

describe("meteredFetch", () => {
  it("reads usage off a plain JSON completion and leaves the answer alone", async () => {
    const seen: Seen = [];
    const res = await clientFor(seen).chat.completions.create({ model: "qwen4-max", messages: [{ role: "user", content: "hi" }] });
    await settle();
    expect(res.choices[0]?.message.content).toBe("Hello");
    expect(seen).toEqual([{ model: "qwen4-max", usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 } }]);
  });

  it("asks a stream for usage, records it once, and hides the usage-only chunk from the caller", async () => {
    const seen: Seen = [];
    const stream = await clientFor(seen).chat.completions.create({
      model: "qwen4-max",
      messages: [{ role: "user", content: "hi" }],
      stream: true,
    });
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    await settle();
    expect((lastBody.stream_options as { include_usage?: boolean }).include_usage).toBe(true);
    expect(chunks).toHaveLength(2);
    expect(chunks.every((c) => c.choices.length === 1)).toBe(true);
    expect(chunks.map((c) => c.choices[0]?.delta.content).join("")).toBe("Hello");
    expect(seen).toEqual([{ model: "qwen4-max", usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 } }]);
  });

  it("passes the usage chunk through when the caller asked for it", async () => {
    const seen: Seen = [];
    const stream = await clientFor(seen).chat.completions.create({
      model: "qwen4-max",
      messages: [{ role: "user", content: "hi" }],
      stream: true,
      stream_options: { include_usage: true },
    });
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    await settle();
    expect(chunks).toHaveLength(3);
    expect(chunks[2]?.choices).toEqual([]);
    expect(seen).toHaveLength(1);
  });

  it("records exactly once when the caller stops reading early", async () => {
    const seen: Seen = [];
    const stream = await clientFor(seen).chat.completions.create({
      model: "qwen4-max",
      messages: [{ role: "user", content: "hi" }],
      stream: true,
    });
    for await (const _c of stream) break;
    await settle();
    expect(seen).toHaveLength(1);
    expect(seen[0]?.model).toBe("qwen4-max");
  });

  it("records nothing for a call the provider refused", async () => {
    const seen: Seen = [];
    await expect(
      clientFor(seen).chat.completions.create({ model: "refused", messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toThrow();
    await settle();
    expect(seen).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/qwen/__tests__/metered-fetch.test.ts`
Expected: FAIL — cannot resolve `../metered-fetch`.

- [ ] **Step 3: Implement**

Create `src/lib/engine/qwen/metered-fetch.ts`:

```ts
/**
 * THE METERING FETCH — handed to every DashScope client as the OpenAI SDK's `fetch` option, so every
 * chat-completions call is metered however its caller uses the SDK.
 *
 * JSON response: `usage` is read off a clone; the caller's response is untouched.
 * Streamed response: until 2026-12-08 no call in the repo asked a stream for usage, so ten streaming
 * call sites reported nothing. This adds `stream_options.include_usage` and reads the LAST usage seen
 * in the SSE events. The extra usage-only chunk it causes (`choices: []`) is REMOVED from what the
 * caller sees when we added the flag, so code reading `chunk.choices[0]` never meets an empty chunk.
 * A stream that ends, fails or is cancelled without a usage event still reports once, with no usage
 * (the ledger writes it `estimated`).
 *
 * A refused call (non-2xx) is not billed by the provider and reports nothing.
 */
import type { QwenUsage } from "./cost";

export type UsageSink = (model: string, usage: QwenUsage | undefined) => void;

export interface MeteredFetchOptions {
  base?: typeof fetch;
  onUsage: UsageSink;
}

const EVENT_END = /\r?\n\r?\n/;

function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

/** A sink must never break the call it meters. */
function safely(onUsage: UsageSink): UsageSink {
  return (model, usage) => {
    try {
      onUsage(model, usage);
    } catch {
      /* metering is best-effort */
    }
  };
}

export function meterSseStream(
  source: ReadableStream<Uint8Array>,
  { strip, onDone }: { strip: boolean; onDone: (usage: QwenUsage | undefined) => void },
): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  let usage: QwenUsage | undefined;
  let finished = false;

  const finish = () => {
    if (finished) return;
    finished = true;
    onDone(usage);
  };

  /** The event to pass on, or null to drop it. Reads usage off any event that carries it. */
  const pass = (event: string): string | null => {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data || data === "[DONE]") return event;
    let parsed: { usage?: QwenUsage | null; choices?: unknown[] };
    try {
      parsed = JSON.parse(data) as { usage?: QwenUsage | null; choices?: unknown[] };
    } catch {
      return event;
    }
    if (parsed.usage) usage = parsed.usage;
    if (strip && parsed.usage && Array.isArray(parsed.choices) && parsed.choices.length === 0) return null;
    return event;
  };

  return new ReadableStream<Uint8Array>({
    // Loops until it has something to hand on: a pull that enqueues nothing is not called again.
    async pull(controller) {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) {
            buffer += decoder.decode();
            const rest = buffer ? pass(buffer) : null;
            buffer = "";
            if (rest) controller.enqueue(encoder.encode(rest));
            finish();
            controller.close();
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          let out = "";
          for (let m = EVENT_END.exec(buffer); m; m = EVENT_END.exec(buffer)) {
            const event = buffer.slice(0, m.index);
            buffer = buffer.slice(m.index + m[0].length);
            const kept = pass(event);
            if (kept !== null) out += `${kept}\n\n`;
          }
          if (out) {
            controller.enqueue(encoder.encode(out));
            return;
          }
        }
      } catch (err) {
        finish();
        throw err;
      }
    },
    async cancel(reason) {
      finish();
      await reader.cancel(reason);
    },
  });
}

export function meteredFetch({ base = fetch, onUsage }: MeteredFetchOptions): typeof fetch {
  const sink = safely(onUsage);
  return async (input, init) => {
    if (!urlOf(input).endsWith("/chat/completions") || typeof init?.body !== "string") return base(input, init);

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(init.body) as Record<string, unknown>;
    } catch {
      return base(input, init);
    }
    const model = typeof body.model === "string" ? body.model : "unknown";
    const streaming = body.stream === true;
    const options = (body.stream_options ?? {}) as Record<string, unknown>;
    const injected = streaming && options.include_usage !== true;
    const sent = injected
      ? { ...init, body: JSON.stringify({ ...body, stream_options: { ...options, include_usage: true } }) }
      : init;

    const res = await base(input, sent);
    if (!res.ok) return res;

    if (!streaming) {
      res
        .clone()
        .json()
        .then(
          (json: { model?: unknown; usage?: QwenUsage }) =>
            sink(typeof json?.model === "string" ? json.model : model, json?.usage ?? undefined),
          () => sink(model, undefined),
        );
      return res;
    }

    if (!res.body) {
      sink(model, undefined);
      return res;
    }
    const headers = new Headers(res.headers);
    headers.delete("content-length"); // the body may shrink by the stripped chunk
    return new Response(meterSseStream(res.body, { strip: injected, onDone: (usage) => sink(model, usage) }), {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/qwen/__tests__/metered-fetch.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Wire the three DashScope clients**

In `src/lib/engine/qwen/client.ts`, add to the imports at the top:

```ts
import { recordQwenUsage } from "@/lib/billing/cost-ledger";

import { meteredFetch } from "./metered-fetch";
```

and replace:

```ts
    client = new OpenAI({ apiKey, baseURL: DASHSCOPE_ENDPOINT, maxRetries: 0 });
```

with:

```ts
    // fetch: every call through this client lands in the usage ledger (metered-fetch.ts).
    client = new OpenAI({
      apiKey,
      baseURL: DASHSCOPE_ENDPOINT,
      maxRetries: 0,
      fetch: meteredFetch({ onUsage: recordQwenUsage }),
    });
```

In BOTH `src/lib/ai/deepseek.ts` and `src/lib/ai/gemini.ts` (despite the names, both call DashScope),
add to the imports:

```ts
import { recordQwenUsage } from "../billing/cost-ledger";
import { meteredFetch } from "../engine/qwen/metered-fetch";
```

and replace:

```ts
    client = new OpenAI({ apiKey, baseURL: DASHSCOPE_ENDPOINT });
```

with:

```ts
    client = new OpenAI({ apiKey, baseURL: DASHSCOPE_ENDPOINT, fetch: meteredFetch({ onUsage: recordQwenUsage }) });
```

- [ ] **Step 6: Run the engine and billing suites, then type-check**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine src/lib/ai src/lib/billing`
Expected: PASS, same failures (if any) as the Task 0 baseline.

Run: `node node_modules/typescript/bin/tsc --noEmit`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/qwen/metered-fetch.ts src/lib/engine/qwen/__tests__/metered-fetch.test.ts src/lib/engine/qwen/client.ts src/lib/ai/deepseek.ts src/lib/ai/gemini.ts
git commit -m "feat(billing): meter every DashScope call, streams included, through the SDK fetch

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4b: Meter the three DashScope calls that bypass the metered client (owner-approved 2026-12-08)

Three DashScope calls do not go through `meteredFetch`'s chat-completions path, so phase 1 would not log
them. This task makes each one write its cost to the usage ledger, and extends the guard so a new raw
DashScope caller cannot slip past. Everything stays best-effort: metering never throws into, delays, or
changes what the caller gets.

**Files:**
- Modify: `src/lib/engine/qwen/transcribe.ts` (speech-to-text, raw `fetch` to `/chat/completions` with `QWEN_ASR_MODEL`)
- Modify: `src/lib/tools/web-tool.ts` (web search, raw `fetch` to `RESPONSES_URL`, model `QWEN_CREATIVE_MODEL`)
- Modify: `src/lib/engine/qwen/metered-fetch.ts` (record `/embeddings` responses; `src/lib/grounding/embedder.ts` already uses the metered client)
- Modify: `src/lib/billing/__tests__/metered-wiring.test.ts` (new guard case)
- Tests: `src/lib/engine/qwen/__tests__/transcribe.test.ts`, `src/lib/tools/__tests__/web-tool.test.ts`, `src/lib/engine/qwen/__tests__/metered-fetch.test.ts` (add cases; keep every existing case passing)

**Interfaces (already on the branch):**
- `recordCost(entry: CostEntry): void` and `recordQwenUsage(model: string, usage: QwenUsage | null | undefined): void` from `@/lib/billing/cost-ledger` (never throw).
- `CostEntry = { provider: "qwen" | "apify"; model: string; providerRef?; inputTokens?; outputTokens?; audioInputTokens?; usd: number; estimated: boolean }`.
- `_setCostWriterForTest(writer)` swaps the ledger's database writer. The shared setup (`src/test/setup.ts`) installs a no-op writer per file. In tests that install a memory writer, restore the no-op afterwards exactly as `src/lib/billing/__tests__/usage-attribution.test.ts:48` does: `afterEach(() => _setCostWriterForTest({ insert: async () => {}, markDelivered: async () => {} }))`.

**Requirements**

1. **Speech-to-text (`transcribe.ts`).** On a successful response (the same success path that logs `"asr ok"`), call
   `recordCost({ provider: "qwen", model: QWEN_ASR_MODEL, usd: seconds === null ? 0 : seconds * USD_PER_SECOND, estimated: seconds === null })`,
   using the file's existing `seconds` and `USD_PER_SECOND` (0.000035). No tokens. A refused or failed call records nothing.
2. **Web search (`web-tool.ts`).** After `res.ok` and the JSON is read, record the call whether or not an answer was extracted
   (the provider billed it): map the Responses API usage `{ input_tokens, output_tokens }` to
   `{ prompt_tokens: input_tokens, completion_tokens: output_tokens }` and call `recordQwenUsage(QWEN_CREATIVE_MODEL, mapped)`;
   when the reply has no usage object, call `recordQwenUsage(QWEN_CREATIVE_MODEL, undefined)` (written `estimated`).
   Read the usage defensively (`reply` is `unknown`; non-number fields → treat as missing). A non-OK response or a thrown
   fetch records nothing. Add a one-line comment that DashScope's per-search fee, if any, is not modelled.
3. **Embeddings (`metered-fetch.ts`).** For a request whose URL ends with `/embeddings` and whose body is a JSON string,
   on an OK response read the JSON `usage` from a clone (as the non-stream chat path does) and call the sink with
   `(model, { prompt_tokens: usage.prompt_tokens, completion_tokens: 0 })`; missing usage → `(model, undefined)`.
   `model` is the request body's `model`. Non-OK → nothing. Do not change the chat-completions behaviour at all.
   (The embedding model has no rate in `cost.ts`, so its rows come out `estimated` at the fallback rate — accepted; do not add a rate.)
4. **Guard (`metered-wiring.test.ts`).** Add one case inside `describe("metering guard", ...)`:
   every non-test source file under `src/` that contains `process.env.DASHSCOPE_API_KEY` must also contain
   `fetch: meteredFetch(` or `recordCost(` or `recordQwenUsage(`. (Today that set is `lib/engine/qwen/client.ts`,
   `lib/ai/deepseek.ts`, `lib/ai/gemini.ts`, `lib/engine/qwen/transcribe.ts`, `lib/tools/web-tool.ts`.)
   Confirm it fails before your changes to transcribe/web-tool and passes after.

**Tests (TDD: write each failing case first, see it fail, then implement)**
- `transcribe.test.ts`: follow the file's existing way of faking the network (the provider is the I/O boundary). With a memory
  cost writer installed: a success with `usage.seconds: 12` → one row `{ provider: "qwen", model: <QWEN_ASR_MODEL>, usd: 12 * 0.000035, estimated: false }`;
  a success with no `seconds` → one row `{ usd: 0, estimated: true }`; an HTTP error → no row.
- `web-tool.test.ts`: use its existing `deps.fetch` injection. A Responses reply with `usage: { input_tokens: 1000, output_tokens: 200 }`
  → one row for `QWEN_CREATIVE_MODEL` with `input_tokens: 1000, output_tokens: 200, estimated: false`; a reply without usage → one row
  `estimated: true`; a 500 → no row; the returned `WebResult` is unchanged in every case.
- `metered-fetch.test.ts`: extend the local server to answer `POST /v1/embeddings` with
  `{ object: "list", data: [{ object: "embedding", index: 0, embedding: [0.1, 0.2] }], model, usage: { prompt_tokens: 40, total_tokens: 40 } }`;
  calling `client.embeddings.create({ model: "text-embedding-v4", input: ["hi"] })` through the metered SDK client returns the
  vectors unchanged and the sink sees `{ model: "text-embedding-v4", usage: { prompt_tokens: 40, completion_tokens: 0 } }`.
- Wait for the ledger write the way the existing ledger tests do (a short `settle()` or `vi.waitFor`), never a long sleep.

**Commands**
- Tests: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/qwen src/lib/tools src/lib/billing src/lib/grounding`
  (compare against the branch: the only known pre-existing failure anywhere is `src/app/api/edit/__tests__/agent-route.test.ts` "400s a change with no edit").
- Types: `node node_modules/typescript/bin/tsc --noEmit`
- Commit: `feat(billing): meter speech-to-text, web search and embeddings in the usage ledger` + blank line + `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

---

### Task 5: Attribute calls to users and actions, and guard it

**Files:**
- Modify: `src/lib/billing/quota.ts` (`getCreditQuotaVerdict`)
- Modify: `src/lib/billing/record-usage.ts` (`recordUsage`)
- Modify (wrap POST): `src/app/api/account-read/route.ts`, `src/app/api/analyze/route.ts`, `src/app/api/audiences/calibrate/route.ts`, `src/app/api/discover/route.ts`, `src/app/api/tools/chat/route.ts`, `src/app/api/tools/explore/route.ts`, `src/app/api/tools/hooks/route.ts`, `src/app/api/tools/ideas/route.ts`, `src/app/api/tools/ideas/develop/route.ts`, `src/app/api/tools/predict/route.ts`, `src/app/api/tools/profile/route.ts`, `src/app/api/tools/react/route.ts`, `src/app/api/tools/read/route.ts`, `src/app/api/tools/refine/route.ts`, `src/app/api/tools/remix/run/route.ts`, `src/app/api/tools/script/route.ts`, `src/app/api/tools/simulate/route.ts`
- Modify: `src/app/api/tools/chat/route.ts` (user + turn delivery), `src/lib/tools/chat-agent-loop.ts` (skill tagging), `src/app/api/audiences/calibrate/route.ts` (user)
- Test: `src/lib/billing/__tests__/metered-wiring.test.ts`

**Interfaces:**
- Consumes (Task 2): `metered`, `noteUsageUser`, `withUsageAction`
- Consumes (Task 3): `markDelivered(action)`
- Produces: every listed route exports `export const POST = metered(handlePost);`

- [ ] **Step 1: Write the failing guard test**

Create `src/lib/billing/__tests__/metered-wiring.test.ts`:

```ts
/**
 * THE METERING GUARD — a source scan, like route-wiring.test.ts, and it says so: it proves the seams
 * are PRESENT, not that they behave (usage-context, cost-ledger and metered-fetch tests cover that).
 * Its job is the regression a green suite never notices: a new route, client or scrape that spends
 * money the usage ledger never sees.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "../../..");
const API = join(SRC, "app/api");
const read = (path: string) => readFileSync(path, "utf8");
const sourceFiles = (dir: string) =>
  (readdirSync(dir, { recursive: true }) as string[])
    .map((f) => f.split("\\").join("/"))
    .filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__") && !f.includes("__mocks__") && !f.includes("_dormant"));

/** Routes whose handler runs inside a usage scope. Relative to `src/app/api`. */
const METERED_ROUTES = [
  "account-read/route.ts",
  "analyze/route.ts",
  "audiences/calibrate/route.ts",
  "discover/route.ts",
  "tools/chat/route.ts",
  "tools/explore/route.ts",
  "tools/hooks/route.ts",
  "tools/ideas/route.ts",
  "tools/ideas/develop/route.ts",
  "tools/predict/route.ts",
  "tools/profile/route.ts",
  "tools/react/route.ts",
  "tools/read/route.ts",
  "tools/refine/route.ts",
  "tools/remix/run/route.ts",
  "tools/script/route.ts",
  "tools/simulate/route.ts",
];

/** Reads the verdict to show a balance; makes no model call or scrape. */
const VERDICT_ONLY = ["subscription/route.ts"];

const BILLING_CALL = /creditGate\(|getCreditQuotaVerdict\(|checkCreditQuota\(|freeBuildRefusal\(|recordUsage\(|billUsage\(/;

describe("metering guard", () => {
  it.each(METERED_ROUTES)("%s exports POST through metered()", (rel) => {
    const src = read(join(API, rel));
    expect(src).toContain("export const POST = metered(handlePost);");
    expect(src).not.toMatch(/export async function POST\b/);
  });

  it("every route that gates, bills or reads a verdict is on the metered list", () => {
    const billing = sourceFiles(API)
      .filter((f) => f.endsWith("route.ts"))
      .filter((f) => BILLING_CALL.test(read(join(API, f))));
    expect(billing.filter((f) => !METERED_ROUTES.includes(f) && !VERDICT_ONLY.includes(f))).toEqual([]);
  });

  it("the chat route names its user and marks its turn delivered", () => {
    const src = read(join(API, "tools/chat/route.ts"));
    expect(src).toContain('noteUsageUser(user.id, "chat")');
    expect(src).toContain('markDelivered("chat")');
  });

  it("a skill dispatched in chat is tagged with the skill", () => {
    expect(read(join(SRC, "lib/tools/chat-agent-loop.ts"))).toContain("withUsageAction(");
  });

  it("every OpenAI client in src is metered", () => {
    const clients = sourceFiles(SRC).filter((f) => read(join(SRC, f)).includes("new OpenAI("));
    expect(clients.sort()).toEqual(["lib/ai/deepseek.ts", "lib/ai/gemini.ts", "lib/engine/qwen/client.ts"]);
    for (const f of clients) expect(read(join(SRC, f))).toContain("fetch: meteredFetch(");
  });

});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/billing/__tests__/metered-wiring.test.ts`
Expected: FAIL — the 17 route cases, the chat case and the skill case fail. The OpenAI case passes (Task 4).

- [ ] **Step 3: Name the user at the gate**

In `src/lib/billing/quota.ts`, add to the imports:

```ts
import { noteUsageUser } from "./usage-context";
```

and make the first statement of `getCreditQuotaVerdict`'s body:

```ts
  // The usage ledger learns whose request this is and what it is for (usage-context.ts).
  noteUsageUser(user.id, action);
```

(so the body begins `noteUsageUser(user.id, action);` then `let tier: NumenTier = "free";`).

- [ ] **Step 4: A delivered action marks its cost rows**

In `src/lib/billing/record-usage.ts`, add to the imports:

```ts
import { keepAlive } from "@/lib/server/keep-alive";

import { markDelivered } from "./cost-ledger";
```

and insert directly above the `try {` that begins `const { error } = await service.from("reading_events").insert(row);`:

```ts
  // The usage ledger: this request's cost rows for `action` now count (cost-ledger.ts). Not awaited —
  // it waits for the request's pending cost writes, and a delivered result never waits on our
  // accounting — but kept alive past the response.
  keepAlive(markDelivered(action));

```

- [ ] **Step 5: Wrap the 17 route handlers**

Run this script once from the worktree root:

```bash
node - <<'EOF'
const fs = require("fs");
const files = [
  "src/app/api/account-read/route.ts",
  "src/app/api/analyze/route.ts",
  "src/app/api/audiences/calibrate/route.ts",
  "src/app/api/discover/route.ts",
  "src/app/api/tools/chat/route.ts",
  "src/app/api/tools/explore/route.ts",
  "src/app/api/tools/hooks/route.ts",
  "src/app/api/tools/ideas/route.ts",
  "src/app/api/tools/ideas/develop/route.ts",
  "src/app/api/tools/predict/route.ts",
  "src/app/api/tools/profile/route.ts",
  "src/app/api/tools/react/route.ts",
  "src/app/api/tools/read/route.ts",
  "src/app/api/tools/refine/route.ts",
  "src/app/api/tools/remix/run/route.ts",
  "src/app/api/tools/script/route.ts",
  "src/app/api/tools/simulate/route.ts",
];
const SIG = "export async function POST(request: Request)";
const IMPORT = 'import { metered } from "@/lib/billing/usage-context";\n';
const IMPORT_END = /^(?:import [^;]*?from "[^"]+";|import "[^"]+";|\} from "[^"]+";)$/gm;
for (const f of files) {
  let s = fs.readFileSync(f, "utf8");
  if (s.includes("metered(handlePost)")) { console.log("already", f); continue; }
  if (s.split(SIG).length !== 2) throw new Error(`${f}: expected exactly one "${SIG}"`);
  s = s.replace(SIG, "async function handlePost(request: Request)");
  let last = null;
  for (const m of s.matchAll(IMPORT_END)) last = m;
  if (!last) throw new Error(`${f}: no import block found`);
  const at = last.index + last[0].length + 1;
  s = s.slice(0, at) + IMPORT + s.slice(at);
  s = s.replace(/\n*$/, "\n") +
    "\n/** Every model call and scrape this request makes lands in the usage ledger (usage-context.ts). */\n" +
    "export const POST = metered(handlePost);\n";
  fs.writeFileSync(f, s);
  console.log("wrapped", f);
}
EOF
```

Expected: 17 lines `wrapped <file>`. Then check one result by eye:

Run: `git diff --stat && git diff src/app/api/tools/hooks/route.ts | head -40`
Expected: the import added after the last import, `async function handlePost(request: Request)`, and the `export const POST = metered(handlePost);` line at the end of the file.

- [ ] **Step 6: Chat — name the user, mark the turn, tag dispatched skills**

In `src/app/api/tools/chat/route.ts`, add to the imports:

```ts
import { markDelivered } from "@/lib/billing/cost-ledger";
import { noteUsageUser } from "@/lib/billing/usage-context";
```

Replace (inside `handlePost`):

```ts
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // ── Layer 2 mock short-circuit (dev only)
```

with:

```ts
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Plain chat passes no gate, so it names itself to the usage ledger here.
  noteUsageUser(user.id, "chat");

  // ── Layer 2 mock short-circuit (dev only)
```

Replace:

```ts
          send("done", {});
```

with:

```ts
          // The turn answered: its own model calls count (a dispatched skill marks its own, on billing).
          keepAlive(markDelivered("chat"));
          send("done", {});
```

(`keepAlive` is already imported in this file.)

In `src/lib/tools/chat-agent-loop.ts`, add to the imports:

```ts
import { withUsageAction } from "@/lib/billing/usage-context";
```

and replace:

```ts
        const { blocks, warnings } = await skill.run(args, skillContextFor());
```

with:

```ts
        // Its model calls are tagged with the skill, not with `chat` (usage-context.ts).
        const { blocks, warnings } = await withUsageAction(skill.billable ?? skill.skillKey, () =>
          skill.run(args, skillContextFor()),
        );
```

- [ ] **Step 7: Calibrate — name the user for the free audience build**

In `src/app/api/audiences/calibrate/route.ts`, add to the imports:

```ts
import { noteUsageUser } from "@/lib/billing/usage-context";
```

and replace:

```ts
  if (!user) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  // ── (2) Parse + validate body
```

with:

```ts
  if (!user) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  // The free audience build is outside the meter but still logged against the user (spec rule 8).
  noteUsageUser(user.id, "calibrate");

  // ── (2) Parse + validate body
```

- [ ] **Step 8: Run the guard and the suites the change reaches**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/billing src/app/api src/lib/tools`
Expected: PASS, same failures (if any) as the Task 0 baseline, and every metered-wiring case passes.

Run: `node node_modules/typescript/bin/tsc --noEmit`
Expected: no errors.

- [ ] **Step 9: Commit**

```bash
git add src/lib/billing/quota.ts src/lib/billing/record-usage.ts src/lib/billing/__tests__/metered-wiring.test.ts src/app/api src/lib/tools/chat-agent-loop.ts
git commit -m "feat(billing): attribute every billing route's model calls to its user and action

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Meter Apify runs (needs PR #685 merged)

**Files:**
- Modify: `src/lib/scraping/apify-run.ts` (add `recordRunCost`; call it in `runActor`)
- Modify: `src/lib/scraping/apify-provider.ts` (`runWithPartials`)
- Modify: `src/lib/billing/__tests__/metered-wiring.test.ts` (adds the Apify guard case)
- Test: `src/lib/scraping/__tests__/run-cost.test.ts`

**Interfaces:**
- Consumes (Task 2): `trackUsageWrite`, `metered`, `noteUsageUser`
- Consumes (Task 3): `recordCost`, `_setCostWriterForTest`, `type CostRow`, `type CostLedgerWriter`
- Produces: `function recordRunCost(client: ApifyClient, runId: string, actorId: string): void`

- [ ] **Step 1: Confirm the helper exists**

Run: `grep -n "export async function runActor\|export async function startRun" src/lib/scraping/apify-run.ts`
Expected: both lines. If the file does not exist, #685 is not merged: stop and tell the owner.

- [ ] **Step 2: Write the failing test**

Create `src/lib/scraping/__tests__/run-cost.test.ts`:

```ts
/**
 * recordRunCost reads a run's own cost from Apify and writes it to the usage ledger. The Apify API
 * and the database are the I/O boundaries, so a stub run client and an in-memory writer stand in for
 * them; the scope and row building are real.
 */
import type { ApifyClient } from "apify-client";
import { afterEach, describe, expect, it } from "vitest";

import { _setCostWriterForTest, type CostLedgerWriter, type CostRow } from "@/lib/billing/cost-ledger";
import { metered, noteUsageUser } from "@/lib/billing/usage-context";

import { recordRunCost } from "../apify-run";

function memoryWriter() {
  const rows: CostRow[] = [];
  const writer: CostLedgerWriter = {
    async insert(row) {
      rows.push(row);
    },
    async markDelivered() {},
  };
  return { writer, rows };
}

const clientWith = (get: () => Promise<unknown>) => ({ run: () => ({ get }) }) as unknown as ApifyClient;
const settle = () => new Promise((r) => setTimeout(r, 30));

afterEach(() => _setCostWriterForTest(null));

describe("recordRunCost", () => {
  it("writes the run's usageTotalUsd under the request's user and action", async () => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    await metered(async () => {
      noteUsageUser("u1", "account");
      recordRunCost(clientWith(async () => ({ id: "run1", status: "SUCCEEDED", usageTotalUsd: 0.0123 })), "run1", "apify/x");
    })();
    await settle();
    expect(rows).toEqual([
      expect.objectContaining({
        user_id: "u1",
        action: "account",
        provider: "apify",
        model: "apify/x",
        provider_ref: "run1",
        usd: 0.0123,
        estimated: false,
      }),
    ]);
  });

  it("writes $0, estimated, when the run reports no cost", async () => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    recordRunCost(clientWith(async () => ({ id: "run2", status: "ABORTED" })), "run2", "apify/x");
    await settle();
    expect(rows[0]).toMatchObject({ usd: 0, estimated: true, action: "unattributed" });
  });

  it("writes $0, estimated, and throws nothing when the read fails", async () => {
    const { writer, rows } = memoryWriter();
    _setCostWriterForTest(writer);
    expect(() =>
      recordRunCost(
        clientWith(async () => {
          throw new Error("apify down");
        }),
        "run3",
        "apify/x",
      ),
    ).not.toThrow();
    await settle();
    expect(rows[0]).toMatchObject({ usd: 0, estimated: true, provider_ref: "run3" });
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping/__tests__/run-cost.test.ts`
Expected: FAIL — `recordRunCost` is not exported.

- [ ] **Step 4: Implement `recordRunCost` and call it from `runActor`**

In `src/lib/scraping/apify-run.ts`, add to the imports:

```ts
import { recordCost } from "@/lib/billing/cost-ledger";
import { trackUsageWrite } from "@/lib/billing/usage-context";
import { keepAlive } from "@/lib/server/keep-alive";
```

Add this function directly above `runActor`:

```ts
/**
 * Write a finished (or aborted) run's cost to the usage ledger. Apify keeps its own total per run
 * (`usageTotalUsd`); a run that reports none, or whose read fails, is written at $0 marked
 * `estimated`, so the report can say how often that happens. Best effort: never throws, never delays
 * the caller (kept alive past the response), and tracked so a delivery waits for it.
 */
export function recordRunCost(client: ApifyClient, runId: string, actorId: string): void {
  const write = (async () => {
    let usd: number | undefined;
    try {
      usd = (await client.run(runId).get())?.usageTotalUsd;
    } catch {
      usd = undefined;
    }
    recordCost({
      provider: "apify",
      model: actorId,
      providerRef: runId,
      usd: typeof usd === "number" ? usd : 0,
      estimated: typeof usd !== "number",
    });
  })();
  trackUsageWrite(write);
  keepAlive(write);
}
```

In `runActor`, replace:

```ts
  } finally {
    if (!isRunOver(last.status)) await abortRun(client, started.id, { ctx, reason });
```

with:

```ts
  } finally {
    if (!isRunOver(last.status)) await abortRun(client, started.id, { ctx, reason });
    recordRunCost(client, started.id, actorId);
```

- [ ] **Step 5: Record from `runWithPartials` too**

In `src/lib/scraping/apify-provider.ts`, add to the imports from `./apify-run` the name `recordRunCost`
(the file already imports `startRun`, `abortRun`, `isRunOver`, `RUN_TIMEOUT_MARGIN_SECS` from there).

In `runWithPartials`, wrap the polling loop so the cost is recorded however the method exits. Change:

```ts
    let seen = 0;
    for (;;) {
```

to:

```ts
    let seen = 0;
    try {
    for (;;) {
```

and change the end of the method from:

```ts
        return now;
      }
    }
  }

  private async listRunItems(
```

to:

```ts
        return now;
      }
    }
    } finally {
      recordRunCost(this.client, started.id, actorId);
    }
  }

  private async listRunItems(
```

Then select the loop between `try {` and `} finally {` and indent it two more spaces, so the block
reads as `try { for (;;) { … } } finally { recordRunCost(…); }` with nothing inside the loop changed.

- [ ] **Step 6: Guard the Apify run sites**

In `src/lib/billing/__tests__/metered-wiring.test.ts`, add this case as the last one inside
`describe("metering guard", ...)`:

```ts
  it("Apify runs start only in the metered run helper or allowlisted offline paths", () => {
    // scrape-trending: an unscheduled cron, kept off on purpose (cost control). corpus: offline jobs.
    const ALLOWED = ["lib/scraping/apify-run.ts", "app/api/cron/scrape-trending/route.ts"];
    const starters = sourceFiles(SRC).filter((f) => /\.actor\([^)]*\)\s*\.(start|call)\(/.test(read(join(SRC, f))));
    expect(starters.filter((f) => !ALLOWED.includes(f) && !f.startsWith("lib/engine/corpus/"))).toEqual([]);
  });
```

- [ ] **Step 7: Run the scraping and billing suites**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping src/lib/billing`
Expected: PASS, including `run-cost.test.ts` (3 tests), #685's `abandoned-runs.test.ts`, and the new metered-wiring Apify case.

Run: `node node_modules/typescript/bin/tsc --noEmit`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add src/lib/scraping/apify-run.ts src/lib/scraping/apify-provider.ts src/lib/scraping/__tests__/run-cost.test.ts src/lib/billing/__tests__/metered-wiring.test.ts
git commit -m "feat(billing): write every Apify run's usageTotalUsd to the usage ledger

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Apply the table, run the gates, prove it live

**Files:** none (database + verification).

- [ ] **Step 1: Ask the owner to approve the migration**

Dev and prod share one database. Show the owner `supabase/migrations/20261208120000_usage_costs.sql`
and ask: "Apply the usage_costs table to the shared Supabase project?" Wait for a yes.

- [ ] **Step 2: Apply it** (only after the yes)

Through the Supabase MCP `apply_migration` (name `usage_costs`, the file's SQL) or the SQL editor.
Never `supabase db push`.

Then verify with `execute_sql`:

```sql
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'usage_costs') as columns,
  (select relrowsecurity from pg_class where oid = 'public.usage_costs'::regclass) as rls_on,
  (select count(*) from pg_indexes where tablename = 'usage_costs') as indexes;
```

Expected: `columns = 15`, `rls_on = true`, `indexes = 3` (primary key + 2).

- [ ] **Step 3: Gates**

Run: `node node_modules/typescript/bin/tsc --noEmit`
Expected: no errors.

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run`
Expected: PASS apart from the known 0–7 load flakes; for any failure, check whether the test can reach this diff, and rerun that file alone.

Run: `rm -rf .next && node node_modules/next/dist/bin/next build`
Expected: build succeeds.

- [ ] **Step 4: Start the dev server on a free port**

```bash
lsof -ti:3007 -sTCP:LISTEN || echo free
```

Add (or reuse) a `.claude/launch.json` entry named `usage-meter` running `npm run dev -- --port 3007`
and start it with the preview tool. Sign in as the e2e test user with the signed-in verification
recipe (memory: `signed-in-verification-recipe.md`).

- [ ] **Step 5: One streamed call per model id prod streams** (Qwen only, no Apify)

The check is per MODEL ID, not per screen: `stream_options.include_usage` is honoured or ignored by
the model, so every id that is streamed in prod needs one live row. The ids below are the code's
defaults; **prod env vars may override them** (Vercel env vars are write-only, so read the id off
each row's `model` and say which id was checked). Run each once:

1. **The agent loop** on `QWEN_CREATIVE_MODEL` (default `qwen4-max`, with tools): one chat turn in
   the open chat that answers with a tool bound.
2. **Plain chat** via `runChatPipeline` on `QWEN_REASONING_MODEL` (default `qwen3.7-flash`, the same
   id `analyze/[id]/chat` and the anonymous `/go` chat stream): one turn that takes that path.
3. **Skill follow-ups** on the utility model (`QWEN_UTILITY_MODEL`, default `qwen3.8-flash`): one
   dedicated skill run (Hooks), whose closing line streams on it.

After each, run:

```sql
select action, provider, model, input_tokens, output_tokens, audio_input_tokens, usd, estimated,
       delivered, env, request_id
from public.usage_costs
where user_id = (select id from auth.users where email = 'e2e-test@virtuna.local')
order by id desc limit 10;
```

Record for each check: the `model`, the token counts and `estimated`. Expected: real token counts,
`estimated = false`, `delivered = true`, the run's rows sharing one `request_id`, and `env` not
`production` (the dev server writes `development` or `local`).
**If a streamed row is `estimated = true` with 2000/800 tokens, that model ignored `include_usage`:
stop, and report the model id to the owner before going on** (spec §9). (A model that REFUSES the
option is retried once without it and also writes an `estimated` row: the same stop applies.)

- [ ] **Step 6: One video Test** (omni, non-stream)

Run one video Test, then re-run the query. Record its omni row's `model`, tokens and `estimated`.
Expected: `estimated = false` and `audio_input_tokens` > 0 and not above `input_tokens` (the audio
part of the input, priced at the omni audio rate where the model has one).

- [ ] **Step 7: One Apify-backed action — only with the owner's OK, and only once Task 6 is in**

Ask the owner: "Run one account read (~$0.05–0.15 of Apify) to check run costs?" On yes, run it,
then re-run the query.
Expected: one row per run with `provider = 'apify'`, `provider_ref` = the run id, `usd` equal to the
run's `usageTotalUsd` on the Apify console, `action = 'account'`, `delivered = true`.

- [ ] **Step 8: Stop the dev server**

Stop it with the preview tool's stop, then confirm: `lsof -ti:3007 -sTCP:LISTEN || echo stopped`
Expected: `stopped`.

- [ ] **Step 9: Report**

Tell the owner what each step showed (the rows, verbatim counts), what was not run, and that the
probe rows belong to the e2e user (excluded from every report). Do not delete them without asking.

---

### Task 8: The phase-1 report (run after about a week in production)

**Files:** none. This is the query the owner's budget re-check (spec §6) is based on. Run it through
the Supabase MCP `execute_sql` once the branch has been live for about a week.

- [ ] **Step 1: Cost per action**

```sql
with costs as (
  select c.*
  from public.usage_costs c
  left join auth.users u on u.id = c.user_id
  where c.created_at > now() - interval '7 days'
    and c.env = 'production'
    and coalesce(u.email, '') <> 'e2e-test@virtuna.local'
), per_request as (
  select action, request_id, sum(usd) as usd, bool_or(estimated) as any_estimated
  from costs where request_id is not null and delivered
  group by action, request_id
)
select action,
       count(*)                                                    as requests,
       round(avg(usd)::numeric, 4)                                 as avg_usd,
       round(percentile_cont(0.9) within group (order by usd)::numeric, 4) as p90_usd,
       round(max(usd)::numeric, 4)                                 as max_usd,
       round(100.0 * avg(any_estimated::int), 1)                   as pct_with_estimates
from per_request
group by action
order by avg_usd desc;
```

- [ ] **Step 2: Spend per user-week, and what is not attributed**

```sql
select
  (select round(sum(usd)::numeric, 2) from public.usage_costs
     where created_at > now() - interval '7 days' and env = 'production')            as total_usd,
  (select round(sum(usd)::numeric, 2) from public.usage_costs
     where created_at > now() - interval '7 days' and env = 'production'
       and action = 'unattributed')                                                   as unattributed_usd,
  (select json_agg(t) from (
     select user_id, round(sum(usd)::numeric, 2) as week_usd
     from public.usage_costs
     where created_at > now() - interval '7 days' and env = 'production'
       and delivered and user_id is not null
     group by user_id order by week_usd desc limit 10) t)                              as top_users;
```

- [ ] **Step 3: Hand the numbers to the owner**

Compare `week_usd` for the top users with the locked budgets (Creator $2.50, Pro $7, Studio $35 a
week). If `unattributed_usd` is more than ~10% of `total_usd`, list the routes still outside
`metered()` before phase 2.

---

## Self-review notes (for the executor)

- Spec §4.1 (rates, audio, estimated, ASR as estimated): Task 1. §4.2 (scope, `metered`, `noteUsageUser`, `withUsageAction`, per-call writes, `markDelivered`): Tasks 2, 3, 5. §4.3 Qwen + guard: Tasks 4, 5; Apify: Task 6. §4.4 table: Task 3 + Task 7. §6 phase 1 (chat `markDelivered`, report): Tasks 5, 8. §9 checks: Task 7 Steps 5–7.
- Not in phase 1 by design: `meter.ts`, `budgets.ts`, any gate change, any UI (phases 2–4).

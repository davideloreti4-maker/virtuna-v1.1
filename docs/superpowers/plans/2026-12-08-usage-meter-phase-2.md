# Usage meter phase 2: the weekly dollar meter, behind `BILLING_METER=usd`

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Every subagent runs on `model: "opus"` (owner rule 2026-12-07).

**Goal:** Build the hidden weekly dollar budget that replaces credits as the admission meter, switched on by `BILLING_METER=usd` (default `credits`), so production behaves exactly as today until the owner flips it.

**Architecture:** Two new server-only modules: `budgets.ts` (the owner-locked dollar figures) and `meter.ts` (the week window, the budget, a one-query spend read, the verdict). `quota.ts` keeps its entry points and branches to the meter under `usd`. The demo and activation entitlements still run first and still count runs. The gate's 402 keeps its slug and gains `percentUsed` / `resetsAt` and never dollars. Plain chat turns get their own gate, which does nothing under `credits`. `/api/subscription` returns a percentage block under `usd`. One SQL function sums a user's delivered spend in Postgres, with the service role only.

**Tech Stack:** Next.js route handlers, TypeScript, Supabase (supabase-js RPC, Postgres SQL function), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-usage-meter-design.md`, sections §1, §3, §4.5, §6 step 2 and §7. Phase 1 (shadow cost log) is merged and live (#702, `271d7a622`).

## Owner decisions for this phase (2026-12-08, this session)

| # | Question | Ruling |
|---|---|---|
| D1 | Shape of `/api/subscription` under `usd` | Only `{ percentUsed, resetsAt, enforced, inTrial }`. The flag is flipped in prod **in the same window phase 3's UI lands**. Today's credit UI never sees the `usd` shape. |
| D2 | Which `usage_costs` rows the meter sums | **The running deployment's own `env`.** Production sums production rows only, exactly as the spec says. Local and preview sum their own rows, so tests and the live check never touch prod data. `USAGE_METER_ENV` (ignored in production) lets a local server read production rows for the pre-flip probe. |
| D3 | How spend is summed | **A SQL function `usage_usd_since`**, executable by `service_role` only, applied via MCP `apply_migration`. A row fetch would truncate at PostgREST's 1,000-row page and under-count a heavy week. |
| D4 | Rounding of `percentUsed` | **Floor, capped at 99 while allowed.** `100` appears exactly when `spent >= budget`, i.e. exactly when the next action is refused. (This deviates from the spec's "round", by owner choice.) |

## Global Constraints

- Budgets, owner-locked: trial **$0.75** for the whole 3-day trial (no weekly reset) · Creator (`starter`) **$2.50/week** · Pro **$7/week** · Studio **$35/week** (no longer unlimited, no fair-use ceiling under `usd`) · `free` **$0**.
- Window: **Monday 00:00 UTC → next Monday 00:00 UTC**, the same for everyone. Trial: spend counts from `trial_started_at`. After conversion the paid week counts from `max(week start, trial_ends_at)`.
- `allowed = spent < budget`. The check is cost-blind: an action may **start** below 100%.
- Only rows with `delivered = true` and the meter's env count.
- **Dollars never reach the client**: not in a 402 body, not in `/api/subscription`, not in a client-importable module. `src/lib/pricing.ts` is imported by client code. Budgets live in `src/lib/billing/budgets.ts` with `import "server-only"`.
- **Anonymous visitors are excluded from the meter.** The demo (one Test, `DEMO_ACTION`) and the activation card (`ACTIVATION_ACTION` for a calibrated free user) run before the meter in both modes and still count runs. An anonymous **chat** turn is never gated. An anonymous session that bought a trial is a customer and is metered on the trial pool. It is always enforced, as today.
- Fail **open** on any meter read error (spec rule 10). The anonymous demo keeps failing **closed**, as today.
- `BILLING_ENFORCE_QUOTA` keeps its meaning: when not `"true"`, nothing is blocked, but verdicts are computed honestly.
- The 402 keeps `error: "credit_quota_exceeded"`, so the client wall keeps working.
- **Flag off = byte-identical behaviour.** Under `credits` no new DB read happens on any path.
- No change to `src/lib/pricing.ts`, the UI copy in components, or the credit paths. Those belong to phases 3 and 4.
- Never `supabase db push`. The migration goes through MCP `apply_migration` with the owner's OK.
- Tests use the real meter math. Only the database (supabase clients / the spend reader) and HTTP (`fetch`) are faked.
- Vitest: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <files>`. tsc: `node node_modules/typescript/bin/tsc --noEmit -p .`. (The npx wrapper swallows output.)
- Commit format `type(scope): description`. Each commit ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File structure

| File | Change | Responsibility |
|---|---|---|
| `supabase/migrations/20261208160000_usage_usd_since.sql` | create | `usage_usd_since(user, since, env)`: Σ usd over delivered rows; service_role only |
| `src/lib/billing/budgets.ts` | create | The dollar budgets (server-only) |
| `src/lib/billing/meter.ts` | create | `billingMeter`, `meterEnv`, `weekWindow`, `budgetFor`, `meterWindow`, `percentUsed`, `spentUsd`, `usageVerdict` |
| `src/lib/billing/cost-ledger.ts` | modify | export `deploymentEnv()`, used by the row writer and the meter |
| `src/lib/billing/quota.ts` | modify | `QuotaVerdict` becomes a union on `meter`; the `usd` branch; `GatedAction` adds `"chat"` |
| `src/lib/billing/credit-gate.ts` | modify | `usd` refusal copy and body; `chatGate` |
| `src/lib/billing/quota-error.ts` | modify | the client type admits the `usd` body (`percentUsed`, `resetsAt`; credit fields optional) |
| `src/app/api/analyze/route.ts` | modify | narrow the refusal log on `meter` |
| `src/app/api/tools/chat/route.ts` | modify | call `chatGate` before anything is written |
| `src/hooks/queries/use-chat-stream.ts` | modify | a pre-stream 402 raises the wall, with no error line |
| `src/components/audience-lens/PersonaChatDrawer.tsx` | modify | same, and the refused ask goes back to the composer |
| `src/app/api/subscription/route.ts` | modify | the `usd` usage block |
| tests | create/modify | `meter.test.ts`, `quota-usd.test.ts`, `credit-gate-usd.test.ts`, `chat/__tests__/route-meter-gate.test.ts`, `subscription/__tests__/route.test.ts`, `route-wiring.test.ts`, `use-chat-stream.test.ts` |
| `docs/superpowers/specs/2026-12-08-usage-meter-design.md` | modify | §10: the phase-2 decisions D1–D4 |

---

### Task 1: The spend function (migration), probed and applied

Done by the controller, not a subagent: it needs MCP and the owner's OK, which is given with this plan's approval.

**Files:**
- Create: `supabase/migrations/20261208160000_usage_usd_since.sql`

**Interfaces:**
- Produces: `public.usage_usd_since(p_user_id uuid, p_since timestamptz, p_env text) returns numeric`. It is executable by `service_role` only. Task 3's `spentUsd` calls it.

- [ ] **Step 1: Write the migration**

```sql
-- usage_usd_since — the weekly meter's one read (spec 2026-12-08-usage-meter-design.md §4.5; phase 2 plan Task 1).
-- Σ usd over a user's DELIVERED rows written by one deployment env, since p_since. Undelivered work never
-- counts (spec rule 3). One aggregate in Postgres: a row fetch would truncate at PostgREST's page size and
-- under-count a heavy week.
-- SECURITY INVOKER and service_role only: usage_costs has no user policy, and dollars never reach a user
-- session, so anon and authenticated cannot execute it.
-- Apply through MCP apply_migration or the SQL editor — never `supabase db push` (ledger drift).

create or replace function public.usage_usd_since(p_user_id uuid, p_since timestamptz, p_env text)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(usd), 0)
  from public.usage_costs
  where user_id = p_user_id
    and delivered
    and env = p_env
    and created_at >= p_since
$$;

revoke all on function public.usage_usd_since(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.usage_usd_since(uuid, timestamptz, text) to service_role;

comment on function public.usage_usd_since(uuid, timestamptz, text) is
  'Σ usd over delivered usage_costs rows of one env since p_since — the weekly meter (lib/billing/meter.ts). service_role only.';
```

- [ ] **Step 2: Probe the body in a transaction that is rolled back (nothing persists)**

Run via MCP `execute_sql`, against the shared project. Rows are dated 2099, so no real row falls in the window:

```sql
begin;
create or replace function public.usage_usd_since(p_user_id uuid, p_since timestamptz, p_env text)
returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(usd), 0) from public.usage_costs
  where user_id = p_user_id and delivered and env = p_env and created_at >= p_since
$$;
with u as (select id from auth.users limit 1)
insert into public.usage_costs (user_id, action, provider, model, usd, delivered, env, created_at)
select u.id, 'probe', 'qwen', 'probe', v.usd, v.delivered, v.env, v.at
from u, (values
  (0.10::numeric, true,  'production', timestamptz '2099-01-02'),
  (0.20::numeric, true,  'local',      timestamptz '2099-01-02'),
  (0.40::numeric, false, 'production', timestamptz '2099-01-02'),
  (0.80::numeric, true,  'production', timestamptz '2098-12-31')
) as v(usd, delivered, env, at);
select
  public.usage_usd_since((select id from auth.users limit 1), '2099-01-01', 'production') as prod,
  public.usage_usd_since((select id from auth.users limit 1), '2099-01-01', 'local')      as local;
rollback;
```

Expected: `prod = 0.10` (the undelivered row and the 2098 row are excluded), `local = 0.20`. If the tool does not return the `select` from inside a multi-statement call, skip to Step 3 and rely on Step 4 plus the unit tests: the `where` clause is the same four filters.

- [ ] **Step 3: Apply.** Use MCP `apply_migration`, name `usage_usd_since`, with the file's SQL.

- [ ] **Step 4: Verify the grants and a real read**

```sql
select
  has_function_privilege('anon',          'public.usage_usd_since(uuid,timestamptz,text)', 'execute') as anon,
  has_function_privilege('authenticated', 'public.usage_usd_since(uuid,timestamptz,text)', 'execute') as authed,
  has_function_privilege('service_role',  'public.usage_usd_since(uuid,timestamptz,text)', 'execute') as service,
  (select count(*) from public.usage_costs where delivered and env = 'production') as prod_rows;
```

Expected: `anon = false`, `authed = false`, `service = true`.

- [ ] **Step 5: Commit the migration file**

```bash
git add supabase/migrations/20261208160000_usage_usd_since.sql
git commit -m "feat(billing): usage_usd_since — the weekly meter's spend read (service_role only)"
```

---

### Task 2: Budgets and the meter's pure math

**Files:**
- Create: `src/lib/billing/budgets.ts`
- Create: `src/lib/billing/meter.ts` (pure part)
- Modify: `src/lib/billing/cost-ledger.ts` (export `deploymentEnv`, use it in `buildCostRow`)
- Test: `src/lib/billing/__tests__/meter.test.ts`

**Interfaces:**
- Consumes: `TrialWindow` (type only) from `./quota`; `NumenTier` from `@/lib/whop/config`.
- Produces:
  - `budgets.ts`: `WEEKLY_BUDGET_USD: Readonly<Record<NumenTier, number>>`, `TRIAL_BUDGET_USD: number`
  - `cost-ledger.ts`: `deploymentEnv(): string`
  - `meter.ts`: `type BillingMeter = "credits" | "usd"`, `billingMeter(): BillingMeter`, `meterEnv(): string`, `weekWindow(now: Date): { start: Date; end: Date }`, `budgetFor(input: { tier: NumenTier; inTrial: boolean }): number`, `interface MeterWindow { budgetUsd: number; since: Date; resetsAt: Date | null; inTrial: boolean }`, `meterWindow(input: { tier: NumenTier; inTrial: boolean; trial: TrialWindow; now: Date }): MeterWindow`, `percentUsed(spentUsd: number, budgetUsd: number): number`

- [ ] **Step 1: Write the failing tests** at `src/lib/billing/__tests__/meter.test.ts`

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

import { TRIAL_BUDGET_USD, WEEKLY_BUDGET_USD } from "../budgets";
import { billingMeter, budgetFor, meterEnv, meterWindow, percentUsed, weekWindow } from "../meter";

/**
 * The weekly meter's math (spec 2026-12-08 §3, §4.5; phase 2 plan Task 2). Pure: no database, no clock but
 * the `now` each test passes.
 */

const at = (iso: string) => new Date(iso);
const NO_TRIAL = { trialStartedAt: null, trialEndsAt: null };

afterEach(() => vi.unstubAllEnvs());

describe("weekWindow — Monday 00:00 UTC to the next Monday", () => {
  it("a Tuesday afternoon belongs to the week that began on Monday", () => {
    expect(weekWindow(at("2026-12-08T16:19:00Z"))).toEqual({
      start: at("2026-12-07T00:00:00Z"),
      end: at("2026-12-14T00:00:00Z"),
    });
  });
  it("Monday 00:00:00.000 starts a new week", () => {
    expect(weekWindow(at("2026-12-14T00:00:00.000Z")).start).toEqual(at("2026-12-14T00:00:00Z"));
  });
  it("Sunday 23:59:59.999 is still the old week", () => {
    expect(weekWindow(at("2026-12-13T23:59:59.999Z")).start).toEqual(at("2026-12-07T00:00:00Z"));
  });
  it("crosses a year edge", () => {
    expect(weekWindow(at("2026-01-01T12:00:00Z"))).toEqual({
      start: at("2025-12-29T00:00:00Z"),
      end: at("2026-01-05T00:00:00Z"),
    });
  });
  it("crosses a leap day", () => {
    expect(weekWindow(at("2028-02-29T08:00:00Z"))).toEqual({
      start: at("2028-02-28T00:00:00Z"),
      end: at("2028-03-06T00:00:00Z"),
    });
  });
  it("is exactly seven days across a European DST change (UTC has none)", () => {
    const w = weekWindow(at("2026-03-29T01:30:00Z"));
    expect(w.start).toEqual(at("2026-03-23T00:00:00Z"));
    expect(w.end.getTime() - w.start.getTime()).toBe(7 * 86_400_000);
  });
});

describe("budgetFor — the owner-locked budgets", () => {
  it("prices each plan per week, and free at zero", () => {
    expect(WEEKLY_BUDGET_USD).toEqual({ free: 0, starter: 2.5, pro: 7, studio: 35 });
    expect(budgetFor({ tier: "starter", inTrial: false })).toBe(2.5);
    expect(budgetFor({ tier: "pro", inTrial: false })).toBe(7);
    expect(budgetFor({ tier: "studio", inTrial: false })).toBe(35);
    expect(budgetFor({ tier: "free", inTrial: false })).toBe(0);
  });
  it("the trial is one $0.75 pool on every plan, Studio included", () => {
    expect(TRIAL_BUDGET_USD).toBe(0.75);
    expect(budgetFor({ tier: "studio", inTrial: true })).toBe(0.75);
    expect(budgetFor({ tier: "starter", inTrial: true })).toBe(0.75);
  });
  it("an unknown tier string from the database has no budget", () => {
    expect(budgetFor({ tier: "creator" as never, inTrial: false })).toBe(0);
  });
  it("USAGE_BUDGET_OVERRIDE_USD replaces every budget off production (the live check)", () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "0.01");
    expect(budgetFor({ tier: "studio", inTrial: false })).toBe(0.01);
    expect(budgetFor({ tier: "free", inTrial: false })).toBe(0.01);
    expect(budgetFor({ tier: "pro", inTrial: true })).toBe(0.01);
  });
  it("the override is ignored in production, and a malformed one is ignored anywhere", () => {
    vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "0.01");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(budgetFor({ tier: "studio", inTrial: false })).toBe(35);
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "lots");
    expect(budgetFor({ tier: "studio", inTrial: false })).toBe(35);
  });
});

describe("meterWindow — where spend counts from, and when it resets", () => {
  const NOW = at("2026-12-09T15:00:00Z"); // a Wednesday

  it("a paid week counts from Monday and resets next Monday", () => {
    expect(meterWindow({ tier: "starter", inTrial: false, trial: NO_TRIAL, now: NOW })).toEqual({
      budgetUsd: 2.5,
      since: at("2026-12-07T00:00:00Z"),
      resetsAt: at("2026-12-14T00:00:00Z"),
      inTrial: false,
    });
  });
  it("the trial counts from its start and 'resets' when it converts", () => {
    const trial = { trialStartedAt: at("2026-12-08T09:00:00Z"), trialEndsAt: at("2026-12-11T09:00:00Z") };
    expect(meterWindow({ tier: "pro", inTrial: true, trial, now: NOW })).toEqual({
      budgetUsd: 0.75,
      since: trial.trialStartedAt,
      resetsAt: trial.trialEndsAt,
      inTrial: true,
    });
  });
  it("the first paid week counts from the trial's end, so trial spend never eats it", () => {
    const trial = { trialStartedAt: at("2026-12-05T10:00:00Z"), trialEndsAt: at("2026-12-08T10:00:00Z") };
    const w = meterWindow({ tier: "starter", inTrial: false, trial, now: NOW });
    expect(w.since).toEqual(trial.trialEndsAt);
    expect(w.resetsAt).toEqual(at("2026-12-14T00:00:00Z"));
  });
  it("a trial that ended before this week leaves the week start alone", () => {
    const trial = { trialStartedAt: at("2026-11-20T10:00:00Z"), trialEndsAt: at("2026-11-23T10:00:00Z") };
    expect(meterWindow({ tier: "starter", inTrial: false, trial, now: NOW }).since).toEqual(at("2026-12-07T00:00:00Z"));
  });
  it("a trial end still in the future (not running: no start) never moves the window forward", () => {
    const trial = { trialStartedAt: null, trialEndsAt: at("2026-12-20T00:00:00Z") };
    expect(meterWindow({ tier: "starter", inTrial: false, trial, now: NOW }).since).toEqual(at("2026-12-07T00:00:00Z"));
  });
  it("no plan: no budget and nothing to reset", () => {
    expect(meterWindow({ tier: "free", inTrial: false, trial: NO_TRIAL, now: NOW })).toMatchObject({ budgetUsd: 0, resetsAt: null });
  });
});

describe("percentUsed — floored; 100 exactly when the next action is refused", () => {
  it("floors", () => {
    expect(percentUsed(0, 2.5)).toBe(0);
    expect(percentUsed(1.85, 2.5)).toBe(74);
    expect(percentUsed(0.006, 35)).toBe(0);
  });
  it("never reads 100 while spend is below the budget", () => {
    expect(percentUsed(2.4999, 2.5)).toBe(99);
    expect(percentUsed(0.749999, 0.75)).toBe(99);
  });
  it("reads 100 at and past the budget", () => {
    expect(percentUsed(2.5, 2.5)).toBe(100);
    expect(percentUsed(3.1, 2.5)).toBe(100);
  });
  it("no budget reads 100", () => {
    expect(percentUsed(0, 0)).toBe(100);
  });
});

describe("billingMeter and meterEnv", () => {
  it("credits unless BILLING_METER is exactly 'usd'", () => {
    vi.stubEnv("BILLING_METER", "");
    expect(billingMeter()).toBe("credits");
    vi.stubEnv("BILLING_METER", "USD");
    expect(billingMeter()).toBe("credits");
    vi.stubEnv("BILLING_METER", "usd");
    expect(billingMeter()).toBe("usd");
  });
  it("production reads production rows, whatever USAGE_METER_ENV says", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("USAGE_METER_ENV", "local");
    expect(meterEnv()).toBe("production");
  });
  it("elsewhere it reads its own rows, or USAGE_METER_ENV for the pre-flip probe", () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("USAGE_METER_ENV", "");
    expect(meterEnv()).toBe("local");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(meterEnv()).toBe("preview");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("USAGE_METER_ENV", "production");
    expect(meterEnv()).toBe("production");
  });
});
```

Note: `vi.stubEnv("VERCEL_ENV", "")` sets an empty string. `deploymentEnv()` must treat an empty string as unset: `process.env.VERCEL_ENV || "local"`.

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/billing/__tests__/meter.test.ts`
Expected: FAIL, "Cannot find module '../budgets'".

- [ ] **Step 3: Write `budgets.ts`**

```ts
/**
 * THE WEEKLY BUDGETS — what each plan may cost us in model and scrape spend. Owner-locked 2026-12-08
 * (spec docs/superpowers/specs/2026-12-08-usage-meter-design.md §1); re-checked against the week-1 report.
 *
 * SERVER-ONLY. A dollar figure in the client bundle is readable by anyone who opens the JS, and users
 * never see dollars, only "% used". Never move these into src/lib/pricing.ts, which client code imports.
 */
import "server-only";

import type { NumenTier } from "@/lib/whop/config";

/** Per week (Monday 00:00 UTC → next Monday). `free` (lapsed or never paid) has none: every metered action reaches the wall. */
export const WEEKLY_BUDGET_USD: Readonly<Record<NumenTier, number>> = Object.freeze({
  free: 0,
  starter: 2.5, // Creator, $49/mo
  pro: 7, // $99/mo, 2.8× Creator
  studio: 35, // $499/mo, 14× Creator; no longer "unlimited"
});

/** The $1 trial: ONE pool for the whole 3 days, on every plan. No weekly reset inside it. */
export const TRIAL_BUDGET_USD = 0.75;
```

- [ ] **Step 4: Export `deploymentEnv` from `cost-ledger.ts`**

Add above `buildCostRow`, and replace `env: process.env.VERCEL_ENV ?? "local",` in `buildCostRow` with `env: deploymentEnv(),`:

```ts
/** The deployment writing (and, for the meter, reading) ledger rows: Vercel's `production` / `preview` / `development`, or `local`. */
export function deploymentEnv(): string {
  return process.env.VERCEL_ENV || "local";
}
```

- [ ] **Step 5: Write the pure part of `meter.ts`**

```ts
/**
 * THE WEEKLY METER — a hidden dollar budget per plan, drawn down by what each delivered action really cost
 * (spec docs/superpowers/specs/2026-12-08-usage-meter-design.md §4.5; phase 2).
 *
 * Inert until BILLING_METER=usd: under `credits` (the default) nothing here is called. Users see only a
 * percentage and a reset instant, never dollars, which is why this module is server-only.
 */
import "server-only";

import type { NumenTier } from "@/lib/whop/config";

import { TRIAL_BUDGET_USD, WEEKLY_BUDGET_USD } from "./budgets";
import { deploymentEnv } from "./cost-ledger";
import type { TrialWindow } from "./quota";

export type BillingMeter = "credits" | "usd";

/** Which meter decides admission: `credits` until the owner sets BILLING_METER=usd (with phase 3's UI). */
export function billingMeter(): BillingMeter {
  return process.env.BILLING_METER === "usd" ? "usd" : "credits";
}

const isProduction = (): boolean => process.env.VERCEL_ENV === "production";

/**
 * Whose rows count (owner, 2026-12-08). Production counts production rows, always. Any other deployment counts
 * its own, so a local or preview test never reads or moves a customer's meter. `USAGE_METER_ENV` lets a local
 * server read production rows for the pre-flip probe; production ignores it.
 */
export function meterEnv(): string {
  if (isProduction()) return "production";
  return process.env.USAGE_METER_ENV || deploymentEnv();
}

const DAY_MS = 86_400_000;

/** The week holding `now`: Monday 00:00 UTC to the next Monday, the same for everyone (spec rule 4). */
export function weekWindow(now: Date): { start: Date; end: Date } {
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysSinceMonday));
  return { start, end: new Date(start.getTime() + 7 * DAY_MS) };
}

/** Off production only: one budget for every plan, for the $0.01 live check (spec §7). */
function budgetOverride(): number | null {
  if (isProduction()) return null;
  const raw = process.env.USAGE_BUDGET_OVERRIDE_USD;
  if (!raw) return null;
  const usd = Number(raw);
  return Number.isFinite(usd) && usd >= 0 ? usd : null;
}

/** The budget that applies now: the trial's one pool, or the plan's week. */
export function budgetFor(input: { tier: NumenTier; inTrial: boolean }): number {
  const override = budgetOverride();
  if (override !== null) return override;
  if (input.inTrial) return TRIAL_BUDGET_USD;
  return WEEKLY_BUDGET_USD[input.tier] ?? 0;
}

export interface MeterWindow {
  budgetUsd: number;
  /** Spend counts from here. */
  since: Date;
  /** When the window ends: next Monday 00:00 UTC, or the trial's end. Null with no budget. */
  resetsAt: Date | null;
  inTrial: boolean;
}

/**
 * The window that applies (spec rules 4 and 5). Inside the trial: its own pool from `trial_started_at` to
 * `trial_ends_at`. Otherwise this week, counted from the trial's end when the trial ended this week, so trial
 * spend never eats the first paid week. `inTrial` is the caller's `isTrialActive`.
 */
export function meterWindow(input: { tier: NumenTier; inTrial: boolean; trial: TrialWindow; now: Date }): MeterWindow {
  const { tier, inTrial, trial, now } = input;
  if (inTrial && trial.trialStartedAt) {
    return {
      budgetUsd: budgetFor({ tier, inTrial: true }),
      since: trial.trialStartedAt,
      resetsAt: trial.trialEndsAt,
      inTrial: true,
    };
  }
  const week = weekWindow(now);
  const budgetUsd = budgetFor({ tier, inTrial: false });
  const ended = trial.trialEndsAt;
  const since = ended && ended > week.start && ended <= now ? ended : week.start;
  return { budgetUsd, since, resetsAt: budgetUsd > 0 ? week.end : null, inTrial: false };
}

/**
 * 0–100, floored (owner, 2026-12-08): 100 exactly when spend has reached the budget, which is exactly when the
 * next action is refused. Below it the reading never shows 100.
 */
export function percentUsed(spentUsd: number, budgetUsd: number): number {
  if (budgetUsd <= 0 || spentUsd >= budgetUsd) return 100;
  return Math.max(0, Math.min(99, Math.floor((spentUsd / budgetUsd) * 100)));
}
```

- [ ] **Step 6: Run the tests.** Same command as Step 2. Expected: PASS. Also run `src/lib/billing/__tests__/cost-ledger.test.ts` (it must stay green: `env` is still `VERCEL_ENV` or `local`).

- [ ] **Step 7: Commit**

```bash
git add src/lib/billing/budgets.ts src/lib/billing/meter.ts src/lib/billing/cost-ledger.ts src/lib/billing/__tests__/meter.test.ts
git commit -m "feat(billing): weekly dollar budgets and the meter's window math (server-only)"
```

---

### Task 3: The spend read and the usage verdict

**Files:**
- Modify: `src/lib/billing/meter.ts` (append)
- Test: `src/lib/billing/__tests__/meter.test.ts` (append)

**Interfaces:**
- Consumes: Task 1's SQL function; Task 2's `meterWindow`, `percentUsed`, `meterEnv`.
- Produces: `type SpendReader = (userId: string, since: Date) => Promise<number>`; `spentUsd(client: SupabaseClient, userId: string, since: Date, env?: string): Promise<number>`; `readSpentFromLedger: SpendReader`; `interface UsageVerdict { enforced: boolean; allowed: boolean; percentUsed: number; resetsAt: Date | null; inTrial: boolean; tier: NumenTier; reason: "allowance" | null; since: Date }`; `usageVerdict(input: { userId: string; tier: NumenTier; inTrial: boolean; trial: TrialWindow; now: Date; enforced: boolean }, readSpent?: SpendReader): Promise<UsageVerdict>`

- [ ] **Step 1: Append the failing tests** to `meter.test.ts`. Add `spentUsd` and `usageVerdict` to the `../meter` import, plus `import type { SupabaseClient } from "@supabase/supabase-js";`.

```ts
/** The database, faked: an rpc that answers `usage_usd_since` and records what it was asked. */
function rpcClient(answer: { data?: unknown; error?: { message: string } | null }) {
  const rpc = vi.fn(async (_fn: string, _args: Record<string, unknown>) => ({ data: answer.data ?? null, error: answer.error ?? null }));
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe("spentUsd — one aggregate in Postgres", () => {
  it("asks usage_usd_since for the user, the window start and the env", async () => {
    const { client, rpc } = rpcClient({ data: 1.85 });
    await expect(spentUsd(client, "u1", at("2026-12-07T00:00:00Z"), "production")).resolves.toBe(1.85);
    expect(rpc).toHaveBeenCalledWith("usage_usd_since", {
      p_user_id: "u1",
      p_since: "2026-12-07T00:00:00.000Z",
      p_env: "production",
    });
  });
  it("reads a numeric that arrives as a string", async () => {
    const { client } = rpcClient({ data: "0.019700" });
    await expect(spentUsd(client, "u1", at("2026-12-07T00:00:00Z"), "local")).resolves.toBeCloseTo(0.0197, 6);
  });
  it("defaults the env to the meter's own", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("USAGE_METER_ENV", "");
    const { client, rpc } = rpcClient({ data: 0 });
    await spentUsd(client, "u1", at("2026-12-07T00:00:00Z"));
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_env: "local" });
  });
  it("throws on a database error or a non-number, so the caller can fail open", async () => {
    await expect(spentUsd(rpcClient({ error: { message: "function missing" } }).client, "u1", at("2026-12-07T00:00:00Z"), "local")).rejects.toThrow(/usage_usd_since/);
    await expect(spentUsd(rpcClient({ data: "lots" }).client, "u1", at("2026-12-07T00:00:00Z"), "local")).rejects.toThrow();
  });
});

describe("usageVerdict — allowed while spend is below the budget", () => {
  const NOW = at("2026-12-09T15:00:00Z"); // Wednesday
  const MONDAY = at("2026-12-07T00:00:00Z");
  const NEXT_MONDAY = at("2026-12-14T00:00:00Z");
  /** The ledger, faked: answers a fixed spend and records the window it was asked for. */
  const ledger = (usd: number | Error) => {
    const asked: Array<{ userId: string; since: Date }> = [];
    const read = async (userId: string, since: Date) => {
      asked.push({ userId, since });
      if (usd instanceof Error) throw usd;
      return usd;
    };
    return { read, asked };
  };
  const creator = { userId: "u1", tier: "starter" as const, inTrial: false, trial: NO_TRIAL, now: NOW, enforced: true };

  it("Creator at $1.85 of $2.50: allowed, 74%, resets next Monday", async () => {
    const { read, asked } = ledger(1.85);
    expect(await usageVerdict(creator, read)).toEqual({
      enforced: true,
      allowed: true,
      percentUsed: 74,
      resetsAt: NEXT_MONDAY,
      inTrial: false,
      tier: "starter",
      reason: null,
      since: MONDAY,
    });
    expect(asked).toEqual([{ userId: "u1", since: MONDAY }]);
  });
  it("Creator at exactly $2.50: refused, 100%, the allowance wall", async () => {
    const v = await usageVerdict(creator, ledger(2.5).read);
    expect(v).toMatchObject({ allowed: false, percentUsed: 100, reason: "allowance" });
  });
  it("a single action may push past 100% — it was admitted below it", async () => {
    expect(await usageVerdict(creator, ledger(2.49).read)).toMatchObject({ allowed: true, percentUsed: 99 });
  });
  it("the trial pool: $0.74 of $0.75 counted from the trial's start", async () => {
    const trial = { trialStartedAt: at("2026-12-08T09:00:00Z"), trialEndsAt: at("2026-12-11T09:00:00Z") };
    const { read, asked } = ledger(0.74);
    const v = await usageVerdict({ ...creator, tier: "pro", inTrial: true, trial }, read);
    expect(v).toMatchObject({ allowed: true, percentUsed: 98, inTrial: true, resetsAt: trial.trialEndsAt });
    expect(asked[0]!.since).toEqual(trial.trialStartedAt);
  });
  it("no plan: refused without reading the ledger", async () => {
    const { read, asked } = ledger(0);
    const v = await usageVerdict({ ...creator, tier: "free" }, read);
    expect(v).toMatchObject({ allowed: false, percentUsed: 100, reason: "allowance", resetsAt: null });
    expect(asked).toEqual([]);
  });
  it("an upgrade lowers the percentage at once (same spend, Pro's budget)", async () => {
    expect(await usageVerdict({ ...creator, tier: "pro" }, ledger(2.6).read)).toMatchObject({ allowed: true, percentUsed: 37 });
  });
  it("a downgrade can leave a user above 100% until Monday", async () => {
    expect(await usageVerdict(creator, ledger(3).read)).toMatchObject({ allowed: false, percentUsed: 100 });
  });
  it("Studio has a weekly wall now, not a fair-use day", async () => {
    expect(await usageVerdict({ ...creator, tier: "studio" }, ledger(35).read)).toMatchObject({ allowed: false, reason: "allowance" });
  });
  it("a converted trial's first week counts from the trial's end", async () => {
    const trial = { trialStartedAt: at("2026-12-05T10:00:00Z"), trialEndsAt: at("2026-12-08T10:00:00Z") };
    const { read, asked } = ledger(0.1);
    await usageVerdict({ ...creator, trial }, read);
    expect(asked[0]!.since).toEqual(trial.trialEndsAt);
  });
  it("fails OPEN when the ledger cannot be read", async () => {
    expect(await usageVerdict(creator, ledger(new Error("conn lost")).read)).toMatchObject({ allowed: true, percentUsed: 0, reason: null });
  });
  it("reports the caller's enforcement, honestly, either way", async () => {
    expect(await usageVerdict({ ...creator, enforced: false }, ledger(9).read)).toMatchObject({ enforced: false, allowed: false });
  });
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, "spentUsd is not a function" (not exported).

- [ ] **Step 3: Append the implementation** to `meter.ts`. Add these imports at the top: `import type { SupabaseClient } from "@supabase/supabase-js";`, `import { createLogger } from "@/lib/logger";`, `import { createServiceClient } from "@/lib/supabase/service";`.

```ts
const log = createLogger({ module: "billing.meter" });

/** A user's delivered spend since an instant. The database is its only I/O, so tests swap it. */
export type SpendReader = (userId: string, since: Date) => Promise<number>;

/**
 * Σ usd over the user's DELIVERED rows of this deployment's env since `since`: one aggregate in Postgres
 * (`usage_usd_since`, service_role only). Throws on any error, so the verdict can fail open (spec rule 10).
 */
export async function spentUsd(
  client: SupabaseClient,
  userId: string,
  since: Date,
  env: string = meterEnv(),
): Promise<number> {
  const { data, error } = await client.rpc("usage_usd_since", {
    p_user_id: userId,
    p_since: since.toISOString(),
    p_env: env,
  });
  if (error) throw new Error(`usage_usd_since failed: ${error.message}`);
  const usd = typeof data === "number" ? data : Number(data ?? 0);
  if (!Number.isFinite(usd)) throw new Error(`usage_usd_since returned ${String(data)}`);
  return usd;
}

/** The real reader, through the SERVICE client: usage_costs has no user policy, and dollars never touch a user session. */
export const readSpentFromLedger: SpendReader = (userId, since) =>
  spentUsd(createServiceClient() as unknown as SupabaseClient, userId, since);

export interface UsageVerdict {
  /** Whether a refusal actually blocks. The caller decides (anonymous || BILLING_ENFORCE_QUOTA). */
  enforced: boolean;
  /** spent < budget. Cost-blind: an action starts below 100% and is debited when it finishes. */
  allowed: boolean;
  /** 0–100, floored. Never dollars. */
  percentUsed: number;
  resetsAt: Date | null;
  inTrial: boolean;
  tier: NumenTier;
  reason: "allowance" | null;
  /** Where this window's spend counts from. */
  since: Date;
}

/**
 * Can this user start a metered action now? Anonymous /go visitors never reach here: the demo and activation
 * entitlements are decided before the meter (quota.ts), and an anonymous chat turn is never gated.
 */
export async function usageVerdict(
  input: { userId: string; tier: NumenTier; inTrial: boolean; trial: TrialWindow; now: Date; enforced: boolean },
  readSpent: SpendReader = readSpentFromLedger,
): Promise<UsageVerdict> {
  const window = meterWindow(input);
  const base = {
    enforced: input.enforced,
    tier: input.tier,
    inTrial: window.inTrial,
    resetsAt: window.resetsAt,
    since: window.since,
  };
  // No budget (lapsed or never paid): nothing to measure; every metered action reaches the wall (rule 7).
  if (window.budgetUsd <= 0) return { ...base, allowed: false, percentUsed: 100, reason: "allowance" };

  let spent: number;
  try {
    spent = await readSpent(input.userId, window.since);
  } catch (error) {
    // Fail OPEN (rule 10): a broken meter never blocks a paying customer.
    log.error("meter read failed, failing open", { error: error instanceof Error ? error.message : String(error) });
    return { ...base, allowed: true, percentUsed: 0, reason: null };
  }
  const allowed = spent < window.budgetUsd;
  return { ...base, allowed, percentUsed: percentUsed(spent, window.budgetUsd), reason: allowed ? null : "allowance" };
}
```

Check: `createLogger` returns an object with `.error(msg, meta)`. `free-build.ts` uses `log.error("…", { code })`, so it does.

- [ ] **Step 4: Run the tests.** Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/billing/meter.ts src/lib/billing/__tests__/meter.test.ts
git commit -m "feat(billing): the meter's spend read and usage verdict (fails open)"
```

---

### Task 4: `quota.ts` switches to the meter under `usd`

**Files:**
- Modify: `src/lib/billing/quota.ts`
- Modify: `src/app/api/analyze/route.ts:416-424` (the refusal log)
- Modify: `src/lib/billing/__tests__/credit-gate.test.ts:110` (the hand-built verdict gains `meter: "credits"`)
- Test: `src/lib/billing/__tests__/quota-usd.test.ts` (new)

**Interfaces:**
- Consumes: Task 3's `usageVerdict`; Task 2's `billingMeter`, `type BillingMeter`.
- Produces:
  - `type GatedAction = BillableAction | "chat"`. `getCreditQuotaVerdict` and `checkCreditQuota` take it in their `action` argument. The default cost is `0` for `"chat"`.
  - `QuotaVerdict = CreditQuotaVerdict | UsdQuotaVerdict`, discriminated on `meter`:
    - common: `enforced`, `allowed`, `tier`, `inTrial`, `reason`, `isDemo`, `periodStart`;
    - `CreditQuotaVerdict`: `meter: "credits"`, `used: number`, `limit: number | null`, `renewsAt: Date | null`;
    - `UsdQuotaVerdict`: `meter: "usd"`, `percentUsed: number`, `resetsAt: Date | null`.
  - All four types are exported.

- [ ] **Step 1: Write the failing tests** at `src/lib/billing/__tests__/quota-usd.test.ts`

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

// The database is the only fake. The service client answers the meter's one read (usage_usd_since).
const service = vi.hoisted(() => ({ spend: 0 as number | "boom", calls: [] as Array<Record<string, unknown>> }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      service.calls.push({ fn, ...args });
      if (service.spend === "boom") return { data: null, error: { message: "conn lost" } };
      return { data: service.spend, error: null };
    },
  }),
}));

import { checkCreditQuota, getCreditQuotaVerdict } from "../quota";

/**
 * quota.ts under BILLING_METER=usd (phase 2 plan Task 4): the meter decides, the entitlements still count runs,
 * anonymous visitors never touch the meter, and no credit number leaves the verdict.
 */

const NOW = new Date("2026-12-09T15:00:00Z"); // Wednesday
const MONDAY = "2026-12-07T00:00:00.000Z";
const NO_TRIAL = { trialStartedAt: null, trialEndsAt: null };
const U1 = { id: "u1" };
const ANON = { id: "anon-1", is_anonymous: true };

/** The user's own client: a subscription row, the ledger's delivered-run count, and the audiences table. */
function userClient(opts: { row?: Record<string, unknown> | null; priorRuns?: number; calibrated?: boolean; throwOnRow?: boolean } = {}) {
  const from = vi.fn((table: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "not", "gte", "limit"]) b[m] = () => b;
    b.maybeSingle = async () => {
      if (table === "user_subscriptions" && opts.throwOnRow) throw new Error("conn lost");
      if (table === "audiences") return { data: opts.calibrated ? { id: "aud-1" } : null, error: null };
      return { data: opts.row ?? null, error: null };
    };
    b.then = (resolve: (v: unknown) => void) => resolve({ count: opts.priorRuns ?? 0, error: null });
    return b;
  });
  return { rpc: vi.fn(), from } as unknown as SupabaseClient;
}

beforeEach(() => {
  vi.stubEnv("BILLING_METER", "usd");
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("USAGE_METER_ENV", "");
  vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
  service.spend = 0;
  service.calls = [];
});
afterEach(() => vi.unstubAllEnvs());

describe("the flag", () => {
  it("default credits: a credits verdict, and the dollar ledger is never read", async () => {
    vi.stubEnv("BILLING_METER", "");
    const v = await checkCreditQuota(userClient(), U1, "starter", "hooks", 1, NO_TRIAL, NOW);
    expect(v.meter).toBe("credits");
    expect(service.calls).toEqual([]);
  });
});

describe("under usd, a paying user is measured in dollars and sees a percentage", () => {
  it("Creator at $1.85: allowed at 74%, counted from Monday in the meter's env", async () => {
    service.spend = 1.85;
    const v = await checkCreditQuota(userClient(), U1, "starter", "hooks", 1, NO_TRIAL, NOW);
    expect(v).toEqual({
      meter: "usd",
      enforced: true,
      allowed: true,
      tier: "starter",
      inTrial: false,
      reason: null,
      isDemo: false,
      periodStart: new Date(MONDAY),
      percentUsed: 74,
      resetsAt: new Date("2026-12-14T00:00:00Z"),
    });
    expect(service.calls).toEqual([{ fn: "usage_usd_since", p_user_id: "u1", p_since: MONDAY, p_env: "local" }]);
  });
  it("is cost-blind: $2.49 still admits a 10-credit Reading", async () => {
    service.spend = 2.49;
    expect(await checkCreditQuota(userClient(), U1, "starter", "score", 10, NO_TRIAL, NOW)).toMatchObject({ allowed: true });
  });
  it("refuses at the budget with the allowance reason", async () => {
    service.spend = 2.5;
    expect(await checkCreditQuota(userClient(), U1, "starter", "hooks", 1, NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "allowance", percentUsed: 100 });
  });
  it("Studio's wall is the week, never fair_use", async () => {
    service.spend = 40;
    expect(await checkCreditQuota(userClient(), U1, "studio", "hooks", 1, NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "allowance" });
  });
  it("BILLING_ENFORCE_QUOTA off: honest numbers, nothing blocked", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    service.spend = 9;
    expect(await checkCreditQuota(userClient(), U1, "starter", "hooks", 1, NO_TRIAL, NOW)).toMatchObject({ enforced: false, allowed: false });
  });
  it("fails OPEN when the ledger read errors", async () => {
    service.spend = "boom";
    expect(await checkCreditQuota(userClient(), U1, "starter", "hooks", 1, NO_TRIAL, NOW)).toMatchObject({ allowed: true, percentUsed: 0 });
  });
  it("the trial pool: $0.75 from the trial's start", async () => {
    const trial = { trialStartedAt: new Date("2026-12-08T09:00:00Z"), trialEndsAt: new Date("2026-12-11T09:00:00Z") };
    service.spend = 0.75;
    const v = await checkCreditQuota(userClient(), U1, "pro", "hooks", 1, trial, NOW);
    expect(v).toMatchObject({ meter: "usd", allowed: false, inTrial: true, resetsAt: trial.trialEndsAt });
    expect(service.calls[0]).toMatchObject({ p_since: "2026-12-08T09:00:00.000Z" });
  });
  it("no plan: refused without reading the ledger", async () => {
    expect(await checkCreditQuota(userClient(), U1, "free", "hooks", 1, NO_TRIAL, NOW)).toMatchObject({ allowed: false, percentUsed: 100 });
    expect(service.calls).toEqual([]);
  });
});

describe("under usd, the entitlements still count runs and never read the dollar ledger", () => {
  it("an anonymous visitor's free Test is a run count, whatever their delivered rows cost", async () => {
    service.spend = 999;
    const v = await checkCreditQuota(userClient({ priorRuns: 0 }), ANON, "free", "score", 10, NO_TRIAL, NOW);
    expect(v).toMatchObject({ meter: "usd", allowed: true, isDemo: true, percentUsed: 0, resetsAt: null });
    expect(service.calls).toEqual([]);
  });
  it("the spent demo and the trial door keep their reasons", async () => {
    expect(await checkCreditQuota(userClient({ priorRuns: 1 }), ANON, "free", "score", 10, NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "demo_used", percentUsed: 100 });
    expect(await checkCreditQuota(userClient(), ANON, "free", "ideas", 1, NO_TRIAL, NOW)).toMatchObject({ allowed: false, reason: "trial_required" });
    expect(service.calls).toEqual([]);
  });
  it("an anonymous visitor who bought the trial is a customer: metered, and enforced even with the flag off", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    const trial = { trialStartedAt: new Date("2026-12-08T09:00:00Z"), trialEndsAt: new Date("2026-12-11T09:00:00Z") };
    service.spend = 0.8;
    expect(await checkCreditQuota(userClient(), ANON, "starter", "hooks", 1, trial, NOW)).toMatchObject({ meter: "usd", isDemo: false, enforced: true, allowed: false });
  });
  it("the activation card: one free ideas pack for a calibrated free user, no ledger read", async () => {
    const v = await checkCreditQuota(userClient({ calibrated: true, priorRuns: 0 }), U1, "free", "ideas", 1, NO_TRIAL, NOW);
    expect(v).toMatchObject({ meter: "usd", allowed: true });
    expect(service.calls).toEqual([]);
  });
});

describe("getCreditQuotaVerdict under usd", () => {
  it("reads the row and meters a chat turn", async () => {
    service.spend = 0.5;
    const v = await getCreditQuotaVerdict(userClient({ row: { virtuna_tier: "starter" } }), U1, "chat", 0, NOW);
    expect(v).toMatchObject({ meter: "usd", allowed: true, percentUsed: 20 });
  });
  it("a failed tier read fails open for a user and closed for an anonymous visitor, in the usd shape", async () => {
    expect(await getCreditQuotaVerdict(userClient({ throwOnRow: true }), U1, "hooks", 1, NOW)).toMatchObject({ meter: "usd", allowed: true });
    expect(await getCreditQuotaVerdict(userClient({ throwOnRow: true }), ANON, "score", 10, NOW)).toMatchObject({ meter: "usd", allowed: false, reason: "demo_used" });
  });
});
```

- [ ] **Step 2: Run it.** Expected: FAIL (the verdict has no `meter`, and `"chat"` is not an accepted action).

- [ ] **Step 3: Change the types in `quota.ts`.** Replace the `QuotaVerdict` interface with this union and keep every existing field doc comment on its field:

```ts
import { billingMeter, usageVerdict, type BillingMeter } from "./meter";

/** What a gate can be asked about: a priced skill, or (under the dollar meter only) a plain chat turn. */
export type GatedAction = BillableAction | "chat";

interface VerdictCommon {
  enforced: boolean;
  allowed: boolean;
  tier: NumenTier;
  inTrial: boolean;
  reason: "allowance" | "fair_use" | "demo_used" | "trial_required" | null;
  isDemo: boolean;
  /** When the window being counted began. */
  periodStart: Date;
}

/** The credit meter (BILLING_METER unset or `credits`). */
export interface CreditQuotaVerdict extends VerdictCommon {
  meter: "credits";
  used: number;
  limit: number | null;
  renewsAt: Date | null;
}

/** The weekly dollar meter (BILLING_METER=usd). No credits, and never dollars: a percentage and a reset instant. */
export interface UsdQuotaVerdict extends VerdictCommon {
  meter: "usd";
  /** 0–100, floored; 100 exactly when the next metered action is refused. */
  percentUsed: number;
  /** Next Monday 00:00 UTC, the trial's end, or null (no plan, or an entitlement). */
  resetsAt: Date | null;
}

export type QuotaVerdict = CreditQuotaVerdict | UsdQuotaVerdict;
```

`VerdictBase` becomes `Omit<CreditQuotaVerdict, "allowed" | "used" | "limit" | "reason">`. `demoVerdict` and `activationVerdict` return `CreditQuotaVerdict`. The base built in `checkCreditQuota` gains `meter: "credits" as const`.

- [ ] **Step 4: Branch `checkCreditQuota`.** Widen `action: BillableAction` to `action: GatedAction` and change the default cost to `cost: number = action === "chat" ? 0 : creditCost(action)`. Do the same in `getCreditQuotaVerdict`. `demoVerdict` takes `action: GatedAction`. Then:

```ts
  const meter = billingMeter();
  // ... existing inTrial / isAnonymous / isDemo / enforced / periodStart / renewsAt lines unchanged ...
  const base = { meter: "credits" as const, enforced, tier, inTrial, periodStart, renewsAt, isDemo };

  // The entitlements are RUN counts in both meters (spec rule 8): decided first, never by the dollar ledger.
  if (isDemo) return inMeter(meter, await demoVerdict(supabase, userId, action, base));
  if (!isAnonymous && !inTrial && tier === "free" && action === ACTIVATION_ACTION) {
    const verdict = await activationVerdict(supabase, userId, base);
    if (verdict) return inMeter(meter, verdict);
  }

  // THE WEEKLY DOLLAR METER (phase 2): everyone else, an anonymous session that bought a trial included.
  if (meter === "usd") {
    const v = await usageVerdict({ userId, tier, inTrial, trial, now, enforced });
    return {
      meter: "usd",
      enforced: v.enforced,
      allowed: v.allowed,
      tier: v.tier,
      inTrial: v.inTrial,
      reason: v.reason,
      isDemo: false,
      periodStart: v.since,
      percentUsed: v.percentUsed,
      resetsAt: v.resetsAt,
    };
  }

  // ... the credit path below is unchanged ...
```

Add this helper beside `demoVerdict`:

```ts
/**
 * An entitlement's verdict (the demo, the activation card) in the shape of the meter that is on. The decision is
 * the run count either way; under `usd` only the wire shape changes, so no credit number crosses it.
 */
function inMeter(meter: BillingMeter, v: CreditQuotaVerdict): QuotaVerdict {
  if (meter === "credits") return v;
  const { used: _used, limit: _limit, renewsAt: _renewsAt, ...rest } = v;
  return { ...rest, meter: "usd", percentUsed: v.allowed ? 0 : 100, resetsAt: null };
}
```

In `getCreditQuotaVerdict`'s `catch`, give the returned literal `meter: "credits"` and wrap it: `return inMeter(billingMeter(), { meter: "credits", ...existing fields });`.

Every credit-path `return { ...base, ... }` already carries `meter: "credits"` through `base`.

- [ ] **Step 5: Fix the readers tsc now flags.**
  - `src/app/api/analyze/route.ts`, the `quota exceeded` log, becomes:
    ```ts
      log.info("quota exceeded", {
        tier: quota.tier,
        ...(quota.meter === "usd" ? { percentUsed: quota.percentUsed } : { used: quota.used, limit: quota.limit }),
        inTrial: quota.inTrial,
        reason: quota.reason,
      });
    ```
  - `credit-gate.test.ts:110`: add `meter: "credits",` to `base`. Narrow every `{ ...base, ... }` that tsc flags with `as QuotaVerdict` only if needed. It should not be, because the spread keeps `meter: "credits"`.
  - `credit-gate.ts` and `subscription/route.ts` will not type-check until Tasks 5 and 7. To keep this task's commit green, narrow them minimally here:
    - in `quotaRefusalMessage` and `quotaRefusalBody`, start with `if (verdict.meter === "usd") throw new Error("usd verdict reached the credit copy");`, which Task 5 replaces;
    - in `creditGate`'s log, log `used` / `limit` only when `verdict.meter === "credits"`;
    - in `subscription/route.ts`, build the existing usage block only when `quota.meter === "credits"`, else `null`, which Task 7 replaces.

  Then run `node node_modules/typescript/bin/tsc --noEmit -p .`. Expected: no errors.

- [ ] **Step 6: Run the billing suite**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/billing src/app/api/analyze src/app/api/account-read src/app/api/tools`
Expected: all PASS, the new `quota-usd.test.ts` included. Under the default flag every existing test is unchanged, which proves "flag off = identical".

- [ ] **Step 7: Commit**

```bash
git add src/lib/billing/quota.ts src/app/api/analyze/route.ts src/lib/billing/credit-gate.ts src/app/api/subscription/route.ts src/lib/billing/__tests__/quota-usd.test.ts src/lib/billing/__tests__/credit-gate.test.ts
git commit -m "feat(billing): quota verdicts switch to the weekly dollar meter under BILLING_METER=usd"
```

---

### Task 5: The `usd` wall (402 body and copy) and the chat gate

**Files:**
- Modify: `src/lib/billing/credit-gate.ts`
- Modify: `src/lib/billing/quota-error.ts`
- Test: `src/lib/billing/__tests__/credit-gate-usd.test.ts` (new)

**Interfaces:**
- Consumes: `QuotaVerdict` / `UsdQuotaVerdict` (Task 4); `billingMeter` (Task 2).
- Produces:
  - `chatGate(supabase: SupabaseClient, user: QuotaUser, log?: Log): Promise<Response | null>`;
  - the `usd` 402 body: `{ error, message, tier, inTrial, reason, percentUsed: number, resetsAt: string | null }`;
  - `CreditQuotaExceeded` gains `percentUsed?: number` and `resetsAt?: string | null`; `used`, `limit` and `cost` become optional.

- [ ] **Step 1: Write the failing tests** at `src/lib/billing/__tests__/credit-gate-usd.test.ts`

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const service = vi.hoisted(() => ({ spend: 0 as number | "boom", calls: 0 }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    rpc: async () => {
      service.calls += 1;
      return service.spend === "boom" ? { data: null, error: { message: "conn lost" } } : { data: service.spend, error: null };
    },
  }),
}));

import { chatGate, creditGate, quotaRefusalBody, quotaRefusalMessage } from "../credit-gate";
import type { UsdQuotaVerdict } from "../quota";
import { isCreditQuotaExceeded } from "../quota-error";

/** The wall under BILLING_METER=usd: the same 402 slug, a percentage and a reset instant, never dollars or credits. */

const U1 = { id: "u1" };
const ANON = { id: "anon-1", is_anonymous: true };

function userClient(row: Record<string, unknown> | null) {
  const from = vi.fn(() => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "not", "gte", "limit"]) b[m] = () => b;
    b.maybeSingle = async () => ({ data: row, error: null });
    b.then = (resolve: (v: unknown) => void) => resolve({ count: 0, error: null });
    return b;
  });
  return { client: { rpc: vi.fn(), from } as unknown as SupabaseClient, from };
}

const base: UsdQuotaVerdict = {
  meter: "usd",
  enforced: true,
  allowed: false,
  tier: "starter",
  inTrial: false,
  reason: "allowance",
  isDemo: false,
  periodStart: new Date("2026-12-07T00:00:00Z"),
  percentUsed: 100,
  resetsAt: new Date("2026-12-14T00:00:00Z"),
};

/** No credits, and no dollar amount but the trial's own price. */
const noMoney = (s: string) => {
  expect(s.toLowerCase()).not.toContain("credit");
  expect(s.replaceAll("$1 ", "").replaceAll("$1.", "")).not.toMatch(/\$\d/);
};

beforeEach(() => {
  vi.stubEnv("BILLING_METER", "usd");
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
  service.spend = 0;
  service.calls = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("the usd 402 body", () => {
  it("keeps the slug, adds percentUsed + resetsAt, and drops used / limit / cost", () => {
    const body = quotaRefusalBody(base, 10);
    expect(isCreditQuotaExceeded(body)).toBe(true);
    expect(body).toEqual({
      error: "credit_quota_exceeded",
      message: "You've used this week's usage. It resets on Monday.",
      tier: "starter",
      inTrial: false,
      reason: "allowance",
      percentUsed: 100,
      resetsAt: "2026-12-14T00:00:00.000Z",
    });
  });
  it("every wall's sentence speaks in usage, never credits or dollars", () => {
    const walls: UsdQuotaVerdict[] = [
      base,
      { ...base, inTrial: true, resetsAt: new Date("2026-12-11T09:00:00Z") },
      { ...base, tier: "free", resetsAt: null },
      { ...base, tier: "free", isDemo: true, reason: "demo_used", resetsAt: null },
      { ...base, tier: "free", isDemo: true, reason: "trial_required", resetsAt: null },
    ];
    const sentences = walls.map((w) => quotaRefusalMessage(w));
    sentences.forEach(noMoney);
    expect(new Set(sentences).size).toBe(walls.length);
    expect(sentences[1]).toBe("You've used your trial's usage. Your plan's weekly usage starts when the trial converts.");
    expect(sentences[2]).toBe("Start a plan — the $1 trial unlocks every skill for 3 days.");
  });
});

describe("creditGate under usd", () => {
  it("a Creator at the budget gets the usd 402", async () => {
    service.spend = 2.5;
    const { client } = userClient({ virtuna_tier: "starter" });
    const { refusal } = await creditGate(client, U1, "hooks");
    expect(refusal?.status).toBe(402);
    const body = await refusal!.json();
    expect(body).toMatchObject({ error: "credit_quota_exceeded", percentUsed: 100, reason: "allowance" });
    expect(body).not.toHaveProperty("used");
    expect(JSON.stringify(body)).not.toContain("2.5");
  });
});

describe("chatGate — plain chat turns are metered under usd only", () => {
  it("credits (default): free, and not one database read", async () => {
    vi.stubEnv("BILLING_METER", "");
    const { client, from } = userClient({ virtuna_tier: "starter" });
    expect(await chatGate(client, U1)).toBeNull();
    expect(from).not.toHaveBeenCalled();
    expect(service.calls).toBe(0);
  });
  it("an anonymous visitor's chat is never gated, and never read", async () => {
    service.spend = 999;
    const { client, from } = userClient(null);
    expect(await chatGate(client, ANON)).toBeNull();
    expect(from).not.toHaveBeenCalled();
    expect(service.calls).toBe(0);
  });
  it("under the budget: through", async () => {
    service.spend = 1;
    expect(await chatGate(userClient({ virtuna_tier: "starter" }).client, U1)).toBeNull();
  });
  it("at the budget: the usd 402", async () => {
    service.spend = 2.5;
    const res = await chatGate(userClient({ virtuna_tier: "starter" }).client, U1);
    expect(res?.status).toBe(402);
    expect(await res!.json()).toMatchObject({ error: "credit_quota_exceeded", percentUsed: 100 });
  });
  it("a signed-in user with no plan reaches the wall (rule 7)", async () => {
    expect((await chatGate(userClient(null).client, U1))?.status).toBe(402);
  });
  it("enforcement off: through, whatever the meter says", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    service.spend = 9;
    expect(await chatGate(userClient({ virtuna_tier: "starter" }).client, U1)).toBeNull();
  });
  it("a broken meter: through (fails open)", async () => {
    service.spend = "boom";
    expect(await chatGate(userClient({ virtuna_tier: "starter" }).client, U1)).toBeNull();
  });
});
```

- [ ] **Step 2: Run it.** Expected: FAIL (`chatGate` is not exported; the copy throws "usd verdict reached the credit copy").

- [ ] **Step 3: Implement in `credit-gate.ts`.** Replace Task 4's temporary `throw` lines:

```ts
import { billingMeter } from "@/lib/billing/meter";
import {
  getCreditQuotaVerdict,
  type CreditQuotaVerdict,
  type QuotaUser,
  type QuotaVerdict,
  type UsdQuotaVerdict,
} from "@/lib/billing/quota";

export function quotaRefusalMessage(verdict: QuotaVerdict, cost?: number): string {
  if (verdict.meter === "usd") return usageRefusalMessage(verdict);
  return creditRefusalMessage(verdict, cost);
}

/**
 * The walls under the weekly dollar meter (spec §2): usage, never credits or dollars. Interim wording until
 * phase 3, where the owner signs off the words. The reset day is said without a time: Monday 00:00 UTC is
 * Sunday evening in the Americas, so "on Monday" is never later than the truth.
 */
function usageRefusalMessage(v: UsdQuotaVerdict): string {
  if (v.reason === "trial_required") return `${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — every skill.`;
  if (v.isDemo) return `That was your free test. ${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — the simulation verdict included.`;
  if (v.inTrial) return "You've used your trial's usage. Your plan's weekly usage starts when the trial converts.";
  if (v.tier === "free") return `Start a plan — the ${TRIAL.price} trial unlocks every skill for ${TRIAL.days} days.`;
  return "You've used this week's usage. It resets on Monday.";
}
```

Rename the existing body of `quotaRefusalMessage` to `function creditRefusalMessage(verdict: CreditQuotaVerdict, cost?: number): string`, unchanged.

```ts
/** The 402 body: the one shape `isCreditQuotaExceeded` recognises client-side. Under `usd` it carries no credit number and no dollar. */
export function quotaRefusalBody(verdict: QuotaVerdict, cost: number) {
  const common = {
    error: CREDIT_QUOTA_EXCEEDED,
    message: quotaRefusalMessage(verdict, cost),
    tier: verdict.tier,
    inTrial: verdict.inTrial,
    reason: verdict.reason ?? "allowance",
  };
  if (verdict.meter === "usd") {
    return { ...common, percentUsed: verdict.percentUsed, resetsAt: verdict.resetsAt?.toISOString() ?? null };
  }
  return { ...common, used: verdict.used, limit: verdict.limit, cost };
}
```

In `creditGate`'s refusal log, spread `verdict.meter === "usd" ? { percentUsed: verdict.percentUsed } : { used: verdict.used, limit: verdict.limit }`.

```ts
/**
 * THE CHAT TURN'S GATE. Under the dollar meter a plain chat turn is metered like every skill (spec rule 1), so it
 * is admitted here, before anything is written or spent. Under `credits` (the default) the conversation stays free
 * and rate-limited, the July decision: this returns null WITHOUT a database read. An anonymous /go visitor's turn
 * is never gated (rule 8): unbound turns on the cheap model, rate-limited, logged, never counted.
 */
export async function chatGate(supabase: SupabaseClient, user: QuotaUser, log?: Log): Promise<Response | null> {
  if (billingMeter() !== "usd" || user.is_anonymous === true) return null;
  const verdict = await getCreditQuotaVerdict(supabase, user, "chat", 0);
  if (!verdict.enforced || verdict.allowed) return null;
  log?.info?.("chat_gate_refused", { tier: verdict.tier, inTrial: verdict.inTrial, reason: verdict.reason });
  return Response.json(quotaRefusalBody(verdict, 0), { status: 402 });
}
```

- [ ] **Step 4: Widen the client type in `quota-error.ts`.** Make `used`, `limit` and `cost` optional and document why. Add:

```ts
  /** Under the weekly dollar meter: 0–100, floored; 100 = this week's (or the trial's) usage is used. Never dollars. */
  percentUsed?: number;
  /** Under the weekly dollar meter: when the usage resets (ISO), or null with no plan. */
  resetsAt?: string | null;
```

Change the field docs to say that `used` / `limit` / `cost` are present under the credit meter only. Run `node node_modules/typescript/bin/tsc --noEmit -p .`. If a client file now reads one of these three as a definite number, use `?? 0` there and list it in the commit message. The plan's grep found none.

- [ ] **Step 5: Run the tests.** Run `credit-gate-usd.test.ts`, `credit-gate.test.ts`, `quota-usd.test.ts`, `quota.test.ts`, `activation-entitlement.test.ts` and `free-build.test.ts`. Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/billing/credit-gate.ts src/lib/billing/quota-error.ts src/lib/billing/__tests__/credit-gate-usd.test.ts
git commit -m "feat(billing): the usd wall (percent + reset, no credits or dollars) and the chat gate"
```

---

### Task 6: Plain chat turns are gated under `usd` (route and clients)

**Files:**
- Modify: `src/app/api/tools/chat/route.ts` (after `rateLimitGuard`, around line 443)
- Modify: `src/hooks/queries/use-chat-stream.ts:481-490`
- Modify: `src/components/audience-lens/PersonaChatDrawer.tsx:162,195-198`
- Modify: `src/lib/billing/__tests__/route-wiring.test.ts` (the chat test at about line 137)
- Test: `src/app/api/tools/chat/__tests__/route-meter-gate.test.ts` (new); `src/hooks/queries/__tests__/use-chat-stream.test.ts` (append)

**Interfaces:**
- Consumes: `chatGate` (Task 5); `reportCredit402`, `CreditWallRefusal`, `isCreditWallRefusal` from `@/lib/billing/credit-wall`.

- [ ] **Step 1: Write the failing route test** at `src/app/api/tools/chat/__tests__/route-meter-gate.test.ts`. Import the harness FIRST, because its mocks must register before the route.

```ts
import { db, lastRequest, post, script, textRound } from "./turn-harness";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Under BILLING_METER=usd a plain chat turn is metered (spec rule 1): a user at their budget is refused with the
 * 402 BEFORE anything is written or any model is called. Under credits, chat stays free with no meter read. Real:
 * the route, the gate, the quota and the meter. Faked: the database (the harness store + the spend rpc).
 */

let spend = 0;
let rpcCalls = 0;
beforeEach(() => {
  spend = 0;
  rpcCalls = 0;
  (createServiceClient as Mock).mockReturnValue({
    from: (t: string) => db().client.from(t),
    rpc: async () => {
      rpcCalls += 1;
      return { data: spend, error: null };
    },
  });
  db().tables.user_subscriptions = [{ user_id: "u1", virtuna_tier: "starter" }];
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
});

describe("chat under BILLING_METER=usd", () => {
  it("a Creator at the budget: 402 before the ask is saved or the model is called", async () => {
    vi.stubEnv("BILLING_METER", "usd");
    spend = 2.5;
    const res = await post({ ask: "what should I post today?" });
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ error: "credit_quota_exceeded", reason: "allowance", percentUsed: 100 });
    expect(lastRequest()).toBeUndefined();
    expect(db().tables.messages).toEqual([]);
  });
  it("under the budget: the turn runs", async () => {
    vi.stubEnv("BILLING_METER", "usd");
    spend = 1;
    script([textRound("Post the night-shift story.")]);
    const res = await post({ ask: "what should I post today?" });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("night-shift");
  });
});

describe("chat under credits (the default)", () => {
  it("is free: no meter read, the turn runs", async () => {
    spend = 999;
    script([textRound("Post the night-shift story.")]);
    const res = await post({ ask: "what should I post today?" });
    expect(res.status).toBe(200);
    expect(rpcCalls).toBe(0);
  });
});
```

For the anonymous case, the harness signs in as `u1` (`signedInAs` is module-private). If the harness exposes no way to sign in anonymously, add one, beside `signOut`:

```ts
/** The request is made by an anonymous /go visitor. */
export function signInAnonymously(id = "anon-1"): void {
  signedInAs = { id, is_anonymous: true };
}
```

Then add this test:

```ts
  it("an anonymous visitor's turn is never gated, whatever the ledger says", async () => {
    vi.stubEnv("BILLING_METER", "usd");
    signInAnonymously();
    spend = 999;
    script([textRound("Hi!")]);
    const res = await post({ ask: "hi" });
    expect(res.status).toBe(200);
    expect(rpcCalls).toBe(0);
  });
```

Check `lastRequest()`: the harness defines it as `qwen.calls.at(-1)!`, which returns `undefined` when no call was made. If `db().tables.messages` is seeded by the harness, compare its length before and after instead of `toEqual([])`.

- [ ] **Step 2: Run it.** Expected: the first test FAILS (200, not 402).

- [ ] **Step 3: Wire the route.** In `handleChatTurn`, right after `if (limited) return limited;`:

```ts
  // ── Usage meter (spec 2026-12-08 rule 1) — under BILLING_METER=usd a plain chat turn is metered like every
  // skill, so it is admitted here, before the ask is saved or any model runs. Under `credits` (the default) chat
  // stays free and this reads nothing; an anonymous /go visitor is never gated.
  const walled = await chatGate(supabase, user, log);
  if (walled) return walled;
```

Import `chatGate` in the existing `@/lib/billing/credit-gate` import line.

- [ ] **Step 4: Update the wiring guard.** In `route-wiring.test.ts`'s `chat/route.ts is free to TALK to…` test, keep `expect(src, "the chat turn itself must stay free").not.toMatch(/creditGate\(supabase, user, "/);` and add:

```ts
    // …under credits. Under the weekly dollar meter (owner 2026-12-08, phase 2) the turn is metered through its
    // own gate, which reads nothing under credits; an anonymous visitor is never gated.
    expect(src, "the chat turn is admitted by the usd meter's gate").toMatch(/chatGate\(supabase, user, log\)/);
```

Update the test's comment block to say: free under `credits`, gated by `chatGate` under `usd`.

- [ ] **Step 5: Run the route tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/chat src/lib/billing/__tests__/route-wiring.test.ts src/lib/auth/__tests__/session-401-coverage.test.ts`
Expected: PASS. Every existing chat test runs under the default `credits`, unchanged.

- [ ] **Step 6: Write the failing client test** (append to `src/hooks/queries/__tests__/use-chat-stream.test.ts`, following that file's existing `fetch` stub and `renderHook` pattern):

```ts
  it("a pre-stream 402 (the usd meter's chat wall) raises the wall and draws no error line", async () => {
    const walls: unknown[] = [];
    const onWall = (e: Event) => walls.push((e as CustomEvent).detail);
    window.addEventListener(CREDIT_WALL_EVENT, onWall);
    const body = { error: "credit_quota_exceeded", message: "You've used this week's usage. It resets on Monday.", tier: "starter", inTrial: false, reason: "allowance", percentUsed: 100, resetsAt: "2026-12-14T00:00:00.000Z" };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status: 402, headers: { "Content-Type": "application/json" } }));
    // …start a turn the way this file's other tests do, then await settle…
    expect(walls).toEqual([body]);
    expect(result.current.error).toBeNull();
    expect(result.current.isStreaming).toBe(false);
    window.removeEventListener(CREDIT_WALL_EVENT, onWall);
  });
```

Adapt `fetchMock` and the turn start to the names that file already uses. Import `CREDIT_WALL_EVENT` from `@/lib/billing/credit-wall`.

- [ ] **Step 7: Run it.** Expected: FAIL (the hook sets `error` to `credit_quota_exceeded`).

- [ ] **Step 8: Wire `use-chat-stream.ts`.** In the `if (!res.ok)` block, after the 401 line:

```ts
        // Under the weekly dollar meter a plain chat turn can be refused before its stream starts (402, nothing
        // saved). The ONE wall listener draws the dialog; the turn ends as a refused resume does, with no error
        // line under the modal. (A skill refused MID-turn still arrives as the `credit-wall` frame below.)
        if (reportCredit402(res.status, err)) {
          if (ours()) setIsDone(true);
          return;
        }
```

Rewrite the comment above the 401 line so it no longer says this hook's 402 "is not a response status at all". Say instead that there are two 402s: the turn's own (an HTTP status, here) and a dispatched skill's (the SSE frame).

- [ ] **Step 9: Wire `PersonaChatDrawer.tsx`.** Replace `if (!res.ok || !res.body) throw new Error('request failed');` with:

```ts
        if (res.status === 402) {
          const refusal = await res.json().catch(() => null);
          // The usd meter's chat wall: the dialog is the UI. No error line, no Retry against the same 402.
          if (reportCredit402(res.status, refusal)) throw new CreditWallRefusal();
        }
        if (!res.ok || !res.body) throw new Error('request failed');
```

Change the catch:

```ts
      } catch (err) {
        if (isCreditWallRefusal(err)) {
          // Nothing was saved: take the optimistic question back off the drawer and put it in the composer.
          if (!isRetry) {
            setTurns((prev) => prev.slice(0, -1));
            setAsk(question);
          }
          setStreaming('');
          return;
        }
        setError(PERSONA_CHAT_ERROR);
        setStreaming('');
      } finally {
```

Imports: `import { CreditWallRefusal, isCreditWallRefusal, reportCredit402 } from '@/lib/billing/credit-wall';`.

- [ ] **Step 10: Run the client tests.** Run `src/hooks/queries/__tests__/use-chat-stream*.test.ts` and `src/components/audience-lens` (whatever PersonaChatDrawer tests exist). Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add src/app/api/tools/chat/route.ts src/app/api/tools/chat/__tests__/route-meter-gate.test.ts src/app/api/tools/chat/__tests__/turn-harness.ts src/lib/billing/__tests__/route-wiring.test.ts src/hooks/queries/use-chat-stream.ts src/hooks/queries/__tests__/use-chat-stream.test.ts src/components/audience-lens/PersonaChatDrawer.tsx
git commit -m "feat(chat): plain chat turns are metered under BILLING_METER=usd (402 before anything is saved)"
```

---

### Task 7: `/api/subscription` returns the percentage under `usd`

**Files:**
- Modify: `src/app/api/subscription/route.ts`
- Test: `src/app/api/subscription/__tests__/route.test.ts` (new)

**Interfaces:**
- Consumes: `QuotaVerdict` (Task 4).
- Produces: under `usd`, `usage: { percentUsed: number; resetsAt: string | null; enforced: boolean; inTrial: boolean }`. The client type `UsageData` is phase 3's to change (D1).

- [ ] **Step 1: Write the failing test** at `src/app/api/subscription/__tests__/route.test.ts`

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The database is the only fake: the user's client (auth + the subscription row + the ledger count) and the
// service client's spend rpc.
const db = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string; is_anonymous?: boolean },
  row: null as Record<string, unknown> | null,
  spend: 0,
  rpcCalls: 0,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user } }) },
    rpc: async () => ({ data: 0, error: null }),
    from: () => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "gte", "limit"]) b[m] = () => b;
      b.maybeSingle = async () => ({ data: db.row, error: null });
      b.then = (resolve: (v: unknown) => void) => resolve({ count: 0, error: null });
      return b;
    },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    rpc: async () => {
      db.rpcCalls += 1;
      return { data: db.spend, error: null };
    },
  }),
}));

import { GET } from "../route";

/** GET /api/subscription under BILLING_METER=usd: a percentage and a reset instant, never dollars (spec §4.5). */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-09T15:00:00Z"));
  vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("USAGE_BUDGET_OVERRIDE_USD", "");
  db.user = { id: "u1" };
  db.row = { user_id: "u1", virtuna_tier: "starter", status: "active" };
  db.spend = 0;
  db.rpcCalls = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("credits (the default) — unchanged", () => {
  it("returns the credit block and never reads the dollar ledger", async () => {
    const body = await (await GET()).json();
    expect(body.usage).toHaveProperty("used");
    expect(body.usage).toHaveProperty("limit");
    expect(body.usage).toHaveProperty("remaining");
    expect(db.rpcCalls).toBe(0);
  });
});

describe("usd", () => {
  beforeEach(() => vi.stubEnv("BILLING_METER", "usd"));

  it("a Creator at $1.85: exactly the four fields, 74%, next Monday", async () => {
    db.spend = 1.85;
    const body = await (await GET()).json();
    expect(body.usage).toEqual({ percentUsed: 74, resetsAt: "2026-12-14T00:00:00.000Z", enforced: true, inTrial: false });
    expect(JSON.stringify(body)).not.toContain("1.85");
    expect(JSON.stringify(body)).not.toContain("2.5");
  });
  it("the trial: resets when the trial converts", async () => {
    db.row = { user_id: "u1", virtuna_tier: "pro", trial_started_at: "2026-12-08T09:00:00Z", trial_ends_at: "2026-12-11T09:00:00Z" };
    db.spend = 0.3;
    const body = await (await GET()).json();
    expect(body.usage).toEqual({ percentUsed: 40, resetsAt: "2026-12-11T09:00:00.000Z", enforced: true, inTrial: true });
  });
  it("no row (never paid): 100%, nothing resets, no ledger read", async () => {
    db.row = null;
    const body = await (await GET()).json();
    expect(body.usage).toEqual({ percentUsed: 100, resetsAt: null, enforced: true, inTrial: false });
    expect(db.rpcCalls).toBe(0);
  });
  it("an anonymous visitor reads their free Test, not a meter", async () => {
    db.user = { id: "anon-1", is_anonymous: true };
    db.row = null;
    db.spend = 999;
    const body = await (await GET()).json();
    expect(body.usage).toEqual({ percentUsed: 0, resetsAt: null, enforced: true, inTrial: false });
    expect(db.rpcCalls).toBe(0);
  });
});
```

- [ ] **Step 2: Run it.** Expected: the `usd` tests FAIL (`usage` is null after Task 4's stopgap).

- [ ] **Step 3: Implement.** Replace Task 4's stopgap with:

```ts
    const usage =
      quota.meter === "usd"
        ? {
            /** 0–100, floored: 100 exactly when the next metered action is refused. Never dollars (spec §4.5). */
            percentUsed: quota.percentUsed,
            /** When this usage resets: next Monday 00:00 UTC, or the trial's end. Null with no plan. */
            resetsAt: quota.resetsAt?.toISOString() ?? null,
            /** Whether a refusal actually blocks right now (BILLING_ENFORCE_QUOTA, or an anonymous session). */
            enforced: quota.enforced,
            inTrial: quota.inTrial,
          }
        : {
            // …the existing credit block, unchanged, field for field…
          };
```

Update the module note: under `usd` the `usage` block is the percentage. The flag flips with phase 3's UI (owner, 2026-12-08), so today's credit UI never reads this shape.

- [ ] **Step 4: Run it.** Expected: PASS. Then run `node node_modules/typescript/bin/tsc --noEmit -p .`. Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/subscription/route.ts src/app/api/subscription/__tests__/route.test.ts
git commit -m "feat(subscription): under BILLING_METER=usd, usage is a percentage and a reset instant"
```

---

### Task 8: Review, full verification, live check, docs, PR

Done by the controller.

- [ ] **Step 1: Whole-branch review.** Dispatch the final code reviewer (`model: "opus"`) over `git diff origin/main...HEAD`. Its brief is the Global Constraints and D1–D4. Fix what it confirms.

- [ ] **Step 2: tsc.** Run `node node_modules/typescript/bin/tsc --noEmit -p .`. Expected: exit 0.

- [ ] **Step 3: Full suite against `main`.** Run `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run` on the branch, in the background. For every failing file, re-run that file on `origin/main` in a scratch worktree (`git worktree add <scratchpad>/main-baseline origin/main`, its own `node_modules` symlink). Only failures that also fail on `main` may remain. Remove the scratch worktree afterwards.

- [ ] **Step 4: `next build`.** Run `node node_modules/next/dist/bin/next build`. Expected: success. In particular, no "server-only imported from a client component" error, which would mean `budgets.ts` or `meter.ts` reached a client bundle.

- [ ] **Step 5: Live check, local, owner-approved** (spec §7). Expected cost: 2–4¢ of Qwen. It writes `env='local'` rows and one thread turn to the e2e account.
  1. Read the e2e user's local delivered spend this week via MCP `execute_sql`: `select coalesce(sum(usd),0) from usage_costs where user_id = '<e2e id>' and delivered and env = 'local' and created_at >= '2026-12-07';`. Call it S.
  2. Start the dev server on a free port with `BILLING_METER=usd`, `BILLING_ENFORCE_QUOTA=true` and `USAGE_BUDGET_OVERRIDE_USD=<S + 0.01>`. Sign in as the e2e user with the signed-in verification recipe, on 127.0.0.1.
  3. `GET /api/subscription`: `usage` holds exactly the four fields, `percentUsed < 100`, and there is no dollar figure.
  4. One plain chat turn: 200, it answers, and a delivered `env='local'` row appears.
  5. A second chat turn: **402**, `credit_quota_exceeded`, `percentUsed: 100`, and no new message row.
  6. `GET /api/subscription`: `percentUsed: 100`.
  7. **Stop the dev server.**

- [ ] **Step 6: Docs.** Add spec §10 "Phase 2 decisions (2026-12-08)" covering D1–D4, the `usage_usd_since` function and the two off-production env knobs (`USAGE_METER_ENV`, `USAGE_BUDGET_OVERRIDE_USD`). Update the memory file `usage-meter-owner-2026-12-08.md` with the phase-2 status.

- [ ] **Step 7: Push and open the PR.** Before opening it, check `git rev-list --count HEAD..origin/main` and merge `main` in if it moved. The PR body states:
  - the flag stays **off** in production;
  - the flip happens with phase 3, after the week-1 report (around 2026-12-15, phase-1 plan Task 8 SQL);
  - the migration is already applied;
  - the live-check results.

## Found in passing (not in this plan)

- `getCreditQuotaVerdict` and `/api/subscription` read `user_subscriptions` as `const { data } = await …`. supabase-js **returns** errors and does not throw them, so a failed read becomes "no row", i.e. tier `free`. With `BILLING_ENFORCE_QUOTA` on in production since 2026-12-07, a paying customer on a transient DB error gets the wall today, which is the opposite of the module's own fail-open rule. The fix is one line (`if (error) throw error;`, so the existing `catch` fails open) plus a test. It changes live credit behaviour, so it should ship as its own small PR, not inside this flag-gated one.
- `POST /api/audiences/calibrate` is attributed (`calibrate`) but never marked delivered. A paying user's calibrations (Apify, ~5–15¢) therefore never count against their week. That matches today, where calibration is free by decision. If the owner wants them counted, it is a phase-2.5 one-liner.
- Phase 3 must change the client `UsageData` type (`use-subscription.ts`), the wall dialog's reset line (`resetsAt` in local time), and the trial microcopy that still says "50 credits".

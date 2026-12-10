# Usage meter phase 4: remove the credit meter — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The weekly dollar meter becomes the only meter. Delete the credit meter, the `BILLING_METER` flag and every credit number and credit word, keep the 402 contract and the run-count entitlements.

**Architecture:** `quota.ts` keeps one verdict shape (a percentage and a reset instant) and its two entitlement paths (the demo, activation), then asks `meter.ts`. `meter.ts` loses the flag. `credit-gate.ts` loses the credit sentences and every `cost` parameter. `record-usage.ts` keeps writing `reading_events` (the entitlements count those rows) with `credits = 0`. The client reads one `usage` shape and one 402 shape. `pricing.ts` keeps the action list and the plan facts, without a credit number.

**Tech Stack:** Next.js 15 (App Router route handlers), TypeScript, Supabase (supabase-js), Vitest + Testing Library, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-08-usage-meter-design.md`, §6 phase 4, §10 and §11 (as built for phases 2 and 3).

## Global Constraints

- Spec §6, phase 4, verbatim: "Delete `CREDIT_COSTS` pricing semantics, `UNLIMITED_DAILY_CREDIT_CEILING`, the `BILLING_METER` flag and the credit paths in `quota.ts`. Keep `reading_events` writes (entitlements and action history)."
- **The wire contract stays:** HTTP 402, `error: "credit_quota_exceeded"`, `isCreditQuotaExceeded`, `CREDIT_WALL_EVENT`, `reportCredit402`. After this phase a 402 body never carries `used`, `limit` or `cost`.
- **No renames.** Identifiers that only carry the word "credit" keep their names: `creditGate`, `chatGate`, `billUsage`, `getCreditQuotaVerdict`, `checkCreditQuota`, `CreditQuotaExceeded`, `CREDIT_QUOTA_EXCEEDED`, `credit-wall.ts`, `CreditWallListener`, `reportCredit402`, `ReadingLimitDialog`. Their doc comments are updated where they describe credits.
- **Users never see dollars or credits.** Budgets stay server-only in `src/lib/billing/budgets.ts`, never in `src/lib/pricing.ts` (client code imports it).
- **Entitlements stay run counts** (spec rule 8): `DEMO_ACTION` / `DEMO_RUNS`, `ACTIVATION_ACTION` / `ACTIVATION_RUNS`, the free audience build (`free-build.ts`). They never read the dollar ledger.
- **Fail open for a real user, closed for an anonymous visitor.** Unchanged.
- **`reading_events` keeps one row per delivered action** (`user_id`, `analysis_id`, `mode`, `tier`, `billed`). Its `credits` column is `integer NOT NULL DEFAULT 10` with `CHECK (credits >= 0)` (measured 2026-12-10): write `credits: 0` explicitly, or a new row reads as a 10-credit Reading. **No DDL in this phase**; dropping the column and `credits_used_since` is a later step that needs the owner's word.
- `BILLING_ENFORCE_QUOTA` keeps its meaning (spec rule 11).
- **Tests:** run with `NODE_OPTIONS=--no-experimental-webstorage` (Node 25 breaks jsdom's `localStorage` otherwise). Never run two whole suites at once. The full suite flakes under load: re-run a failing file alone with `--testTimeout 30000` before calling it red.
- **Never read `.env*`.** A worktree needs `.env.local` copied in by the owner for a local run (`! cp ~/virtuna-v1.1/.env.local <worktree>/.env.local`).
- **Commits push to a PUBLIC repo** (`.githooks/post-commit` pushes every commit). Commit only once the owner has said to commit this branch. When he has, commit with `git -c core.hooksPath=/dev/null commit …` until he also says to push. Until then, end each task with its files staged (`git add …`), not committed. No user ids, emails, tokens or storage paths in commit messages, docs or fixtures.

## File structure

| File | After this phase |
|---|---|
| `src/lib/billing/quota.ts` | One `QuotaVerdict` (percent + reset). Entitlements, then `usageVerdict`. No credit sums, no billing-period anchor, no fair-use day. |
| `src/lib/billing/meter.ts` | The meter, unconditionally. No `billingMeter()`, no `BillingMeter`. |
| `src/lib/billing/credit-gate.ts` | Usage sentences only; `quotaRefusalBody(verdict)`; `creditGate(supabase, user, action, log?)`; `chatGate` gates every signed-in turn. |
| `src/lib/billing/record-usage.ts` | One `reading_events` row per delivered action, `credits: 0`. No price input. |
| `src/lib/billing/quota-error.ts` | The 402 type without `used` / `limit` / `cost` / `fair_use`. |
| `src/hooks/use-subscription.ts` | `UsageData` is the meter's shape only. |
| `src/lib/settings/plan-view.ts` | `meter` only; no `PlanCredits`. |
| `src/components/app/reading-limit-dialog.tsx` | Usage words only. |
| `src/lib/pricing.ts` | `BILLABLE_ACTIONS` (the action list), plans, trial, usage multiples. No credit number. |
| `src/app/api/subscription/route.ts`, `src/app/api/analyze/route.ts`, `src/app/api/tools/chat/route.ts` | Call sites without `cost`. |

---

### Task 1: The server meters dollars only

**Files:**
- Modify: `src/lib/billing/quota.ts` (whole file)
- Modify: `src/lib/billing/meter.ts:1-25`
- Modify: `src/lib/billing/credit-gate.ts` (whole file)
- Modify: `src/app/api/subscription/route.ts:1-25`, `:62-120`
- Modify: `src/app/api/analyze/route.ts:9-21`, `:390-435`
- Modify: `src/app/api/tools/chat/route.ts:95`, `:211-246`, `:445-449`
- Test (rewrite): `src/lib/billing/__tests__/quota.test.ts` ← from `quota-usd.test.ts` + the surviving entitlement cases of the old `quota.test.ts`
- Test (rewrite): `src/lib/billing/__tests__/credit-gate.test.ts` ← from `credit-gate-usd.test.ts` + the surviving demo cases of the old `credit-gate.test.ts`
- Test (modify): `src/lib/billing/__tests__/meter.test.ts`, `quota-tier-read.test.ts`, `activation-entitlement.test.ts`, `route-wiring.test.ts`, `usage-attribution.test.ts`
- Test (modify): `src/app/api/subscription/__tests__/route.test.ts`, `route-tier-read.test.ts`; `src/app/api/analyze/__tests__/route-tier-read.test.ts`; `src/app/api/tools/chat/__tests__/route-meter-gate.test.ts`

**Interfaces:**
- Consumes: `usageVerdict(input, readSpent?)` from `meter.ts` (unchanged): input `{ userId, tier, inTrial, trial, now, enforced }`, returns `UsageVerdict { enforced, allowed, percentUsed, resetsAt, inTrial, tier, reason: "allowance" | null, since }`.
- Produces:
  - `interface QuotaVerdict { enforced: boolean; allowed: boolean; tier: NumenTier; inTrial: boolean; reason: "allowance" | "demo_used" | "trial_required" | null; isDemo: boolean; percentUsed: number; resetsAt: Date | null }` (no `meter`, no `periodStart`, no `used` / `limit` / `renewsAt`). `CreditQuotaVerdict`, `UsdQuotaVerdict` and `BillingMeter` no longer exist.
  - `checkCreditQuota(supabase, user, tier, action, trial?, now?): Promise<QuotaVerdict>` (the `cost` and `periodEnd` parameters are gone).
  - `getCreditQuotaVerdict(supabase, user, action, now?): Promise<QuotaVerdict>` (the `cost` parameter is gone).
  - `quotaRefusalMessage(verdict: QuotaVerdict): string`; `quotaRefusalBody(verdict: QuotaVerdict): CreditQuotaExceeded & { error: string }`.
  - `creditGate(supabase, user, action, log?): Promise<CreditGateResult>` (the `costOverride` parameter is gone).
  - `chatGate(supabase, user, log?)`: gates every signed-in, non-anonymous turn, with no flag.
  - Deleted exports: `countCreditsSince`, `currentPeriodStart`, `currentUtcDayStart`, `billingMeter`.

- [ ] **Step 1: Turn the dollar-meter tests into the only meter's tests, and watch them fail**

Rename the files so the surviving suites carry the plain names:

```bash
git rm -q src/lib/billing/__tests__/quota.test.ts src/lib/billing/__tests__/credit-gate.test.ts
git mv src/lib/billing/__tests__/quota-usd.test.ts src/lib/billing/__tests__/quota.test.ts
git mv src/lib/billing/__tests__/credit-gate-usd.test.ts src/lib/billing/__tests__/credit-gate.test.ts
```

The old `quota.test.ts` and `credit-gate.test.ts` were the credit meter's suites. Their entitlement cases that still apply are re-added below in the dollar meter's shape; every other case there tested credit behaviour (the 50-credit trial pool, monthly allowances, cost-aware admission, the fair-use day, the billing-period anchor, the RPC → count × 10 fallback chain, the credit sentences) and goes with the meter.

In the new `src/lib/billing/__tests__/quota.test.ts`:

1. In `beforeEach`, delete `vi.stubEnv("BILLING_METER", "usd");`. Change the top doc comment to: `quota.ts, the one meter since phase 4: the meter decides, the entitlements count runs, anonymous visitors never touch the meter, and no credit number leaves the verdict.`
2. Delete the whole `describe("the flag", …)` block and put this in its place:

```ts
describe("no flag", () => {
  it("with BILLING_METER unset, a paying user is still measured in dollars", async () => {
    vi.stubEnv("BILLING_METER", "");
    service.spend = 1.3;
    const v = await checkCreditQuota(userClient(), U1, "starter", "hooks", NO_TRIAL, NOW);
    expect(v).toMatchObject({ allowed: true, percentUsed: 74 });
    expect(service.calls).toHaveLength(1);
  });
  it("the verdict carries no credit field", async () => {
    service.spend = 1.3;
    const v = await checkCreditQuota(userClient(), U1, "starter", "hooks", NO_TRIAL, NOW);
    for (const gone of ["meter", "used", "limit", "renewsAt", "periodStart"]) expect(v).not.toHaveProperty(gone);
  });
});
```

3. Drop the `cost` argument from every `checkCreditQuota(…)` call in the file (it was the 5th argument: `checkCreditQuota(userClient(), U1, "starter", "hooks", 1, NO_TRIAL, NOW)` becomes `checkCreditQuota(userClient(), U1, "starter", "hooks", NO_TRIAL, NOW)`), and the `cost` argument from every `getCreditQuotaVerdict(…)` call (the 4th: `getCreditQuotaVerdict(userClient(…), U1, "chat", 0, NOW)` becomes `getCreditQuotaVerdict(userClient(…), U1, "chat", NOW)`).
4. Remove `meter: "usd"` from every expected object, and `periodStart: new Date(MONDAY),` from the first `toEqual`. Rename the describes `"under usd, a paying user …"` → `"a paying user is measured in dollars and sees a percentage"`, `"under usd, the entitlements …"` → `"the entitlements count runs and never read the dollar ledger"`, `"getCreditQuotaVerdict under usd"` → `"getCreditQuotaVerdict"`. Rename the case `"is cost-blind: $1.74 still admits a 10-credit Reading"` → `"is cost-blind: $1.74 still admits a Reading"` and make its call `checkCreditQuota(userClient(), U1, "starter", "score", NO_TRIAL, NOW)`.
5. Re-add the entitlement cases the old file had and this one lacks, at the end of `describe("the entitlements count runs …")`:

```ts
  it("counts DELIVERED runs of the demo action, billed, and nothing else", async () => {
    const eqs: Array<[string, unknown]> = [];
    const from = vi.fn(() => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = (col: string, val: unknown) => (eqs.push([col, val]), b);
      b.then = (resolve: (v: unknown) => void) => resolve({ count: 0, error: null });
      return b;
    });
    await checkCreditQuota({ rpc: vi.fn(), from } as unknown as SupabaseClient, ANON, "free", "score", NO_TRIAL, NOW);
    expect(from).toHaveBeenCalledWith("reading_events");
    expect(eqs).toContainEqual(["mode", "score"]);
    expect(eqs).toContainEqual(["billed", true]);
  });
  it("caps the demo even with BILLING_ENFORCE_QUOTA off: the money guard", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    expect(await checkCreditQuota(userClient({ priorRuns: 1 }), ANON, "free", "score", NO_TRIAL, NOW)).toMatchObject({
      enforced: true,
      allowed: false,
      reason: "demo_used",
    });
  });
  it("fails CLOSED for the demo when the run count breaks", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const from = vi.fn(() => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = () => b;
      b.then = (resolve: (v: unknown) => void) => resolve({ count: null, error: { code: "08006", message: "conn lost" } });
      return b;
    });
    const v = await checkCreditQuota({ rpc: vi.fn(), from } as unknown as SupabaseClient, ANON, "free", "score", NO_TRIAL, NOW);
    expect(v).toMatchObject({ allowed: false, reason: "demo_used", percentUsed: 100 });
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("demo run count failed"), expect.anything());
  });
  it("leaves a signed-up free user on the meter's wall: the demo is anonymous-only", async () => {
    expect(await checkCreditQuota(userClient(), U1, "free", "score", NO_TRIAL, NOW)).toMatchObject({
      allowed: false,
      isDemo: false,
      reason: "allowance",
    });
  });
```

6. Add a `describe("trial window", …)` at the end of the file (the one pure helper the old file tested that survives):

```ts
describe("trial window", () => {
  it("is active only between its start and end", () => {
    const trial = { trialStartedAt: new Date("2026-12-08T09:00:00Z"), trialEndsAt: new Date("2026-12-11T09:00:00Z") };
    expect(isTrialActive(trial, new Date("2026-12-08T08:59:59Z"))).toBe(false);
    expect(isTrialActive(trial, new Date("2026-12-08T09:00:00Z"))).toBe(true);
    expect(isTrialActive(trial, new Date("2026-12-11T08:59:59Z"))).toBe(true);
    expect(isTrialActive(trial, new Date("2026-12-11T09:00:00Z"))).toBe(false);
    expect(isTrialActive(NO_TRIAL, NOW)).toBe(false);
  });
});
```

and import it: `import { checkCreditQuota, getCreditQuotaVerdict, isTrialActive } from "../quota";`.

In the new `src/lib/billing/__tests__/credit-gate.test.ts`:

1. In `beforeEach`, delete `vi.stubEnv("BILLING_METER", "usd");`. Change the import line to `import type { QuotaVerdict } from "../quota";` and the fixture's type and literal: `const base: QuotaVerdict = { enforced: true, allowed: false, tier: "starter", inTrial: false, reason: "allowance", isDemo: false, percentUsed: 100, resetsAt: new Date("2026-12-14T00:00:00Z") };` (no `meter`, no `periodStart`). In the walls case, `const walls: QuotaVerdict[] = [`.
2. `quotaRefusalBody(base, 10)` becomes `quotaRefusalBody(base)`. Rename `"the usd 402 body"` → `"the 402 body"`, `"creditGate under usd"` → `"creditGate"`, `"chatGate — plain chat turns are metered under usd only"` → `"chatGate — every signed-in chat turn is metered"`.
3. Delete the case `"a credit verdict's body is exactly the credit shape: …"`.
4. Replace the case `"credits (default): free, and not one database read"` with:

```ts
  it("with BILLING_METER unset, a turn at the budget is still refused", async () => {
    vi.stubEnv("BILLING_METER", "");
    service.spend = 1.75;
    const res = await chatGate(userClient({ virtuna_tier: "starter" }).client, U1);
    expect(res?.status).toBe(402);
  });
```

5. Add the demo cases of the old file, through the gate, at the end of the file:

```ts
describe("the demo entitlement through the gate: one free Test, the trial for the rest", () => {
  const BEHIND_THE_TRIAL = ["ideas", "hooks", "script", "read", "refine", "explore", "predict", "simulate", "profile", "develop", "remix"] as const;

  function anonClient(opts: { priorRuns?: number | "boom"; row?: Record<string, unknown> | null } = {}) {
    const reads: string[] = [];
    const from = vi.fn((table: string) => {
      reads.push(table);
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "gte", "limit"]) b[m] = () => b;
      b.maybeSingle = async () => ({ data: table === "user_subscriptions" ? (opts.row ?? null) : null, error: null });
      b.then = (resolve: (v: unknown) => void) =>
        resolve(opts.priorRuns === "boom" ? { count: null, error: { code: "08006", message: "conn lost" } } : { count: opts.priorRuns ?? 0, error: null });
      return b;
    });
    return { client: { rpc: vi.fn(), from } as unknown as SupabaseClient, reads };
  }

  for (const action of BEHIND_THE_TRIAL) {
    it(`refuses "${action}" with the trial wall, not silence`, async () => {
      const { refusal, verdict } = await creditGate(anonClient().client, ANON, action);
      expect(refusal?.status).toBe(402);
      const body = await refusal!.json();
      expect(isCreditQuotaExceeded(body)).toBe(true);
      expect(body.reason).toBe("trial_required");
      expect(verdict.isDemo).toBe(true);
    });
  }
  it("holds with BILLING_ENFORCE_QUOTA off: that flag protects customers, not strangers", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    expect((await creditGate(anonClient().client, ANON, "ideas")).refusal).not.toBeNull();
  });
  it("refuses without reading the ledger or the meter", async () => {
    const { client, reads } = anonClient();
    await creditGate(client, ANON, "hooks");
    expect(reads).not.toContain("reading_events");
    expect(service.calls).toBe(0);
  });
  it("lets the free Test through, then refuses the second one", async () => {
    expect((await creditGate(anonClient({ priorRuns: 0 }).client, ANON, "score")).refusal).toBeNull();
    const second = await creditGate(anonClient({ priorRuns: 1 }).client, ANON, "score");
    expect((await second.refusal!.json()).reason).toBe("demo_used");
  });
  it("no amount of recorded spend can foreclose the free Test", async () => {
    service.spend = 999;
    expect((await creditGate(anonClient({ priorRuns: 0 }).client, ANON, "score")).refusal).toBeNull();
  });
  it("fails CLOSED when the run count breaks", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { refusal } = await creditGate(anonClient({ priorRuns: "boom" }).client, ANON, "score");
    expect((await refusal!.json()).reason).toBe("demo_used");
    errors.mockRestore();
  });
  it("an anonymous visitor who has PAID is a customer on the trial pool, metered and enforced", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "");
    const row = { virtuna_tier: "starter", trial_started_at: "2026-01-01T00:00:00Z", trial_ends_at: "2099-01-04T00:00:00Z" };
    service.spend = 0.75;
    const { refusal, verdict } = await creditGate(anonClient({ row }).client, ANON, "simulate");
    expect(verdict).toMatchObject({ isDemo: false, inTrial: true, enforced: true, allowed: false });
    expect(refusal?.status).toBe(402);
  });
});
```

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/billing/__tests__/quota.test.ts src/lib/billing/__tests__/credit-gate.test.ts`
Expected: FAIL. `tsc` would also fail on the new call shapes; at runtime the "no flag" cases fail (the verdict is the credit shape when `BILLING_METER` is unset) and the calls without `cost` shift `trial` into the `cost` slot.

- [ ] **Step 2: Rewrite `quota.ts` as the one meter**

Replace `src/lib/billing/quota.ts` with:

```ts
/**
 * THE QUOTA VERDICT — may this user start the next metered action, and how much of their usage is gone?
 *
 * One meter since phase 4 of the usage meter (spec docs/superpowers/specs/2026-12-08-usage-meter-design.md): a
 * hidden weekly dollar budget per plan (budgets.ts), drawn down by what each delivered action really cost
 * (meter.ts). Users see a percentage and a reset instant, never dollars. There are no credits any more.
 *
 * ⚠️ Enforcement is behind `BILLING_ENFORCE_QUOTA=true` (on in production since 2026-12-07). With it off the
 * verdict is still the honest one: it reports `enforced: false`, and callers let the request through.
 *
 * Two ENTITLEMENTS are decided first, by counting DELIVERED runs, never dollars (spec rule 8):
 *   · THE DEMO: an anonymous `/go` visitor who has bought nothing gets ONE delivered `DEMO_ACTION` run (a real
 *     Test on their own video) and nothing else; the rest of the platform is what the $1 trial unlocks. Enforced
 *     whether or not `BILLING_ENFORCE_QUOTA` is set. See `demoVerdict`.
 *   · ACTIVATION: one free `ideas` pack for a signed-in free creator who has just calibrated. See
 *     `activationVerdict`.
 *
 * Fails OPEN for a real user (a broken read never blocks a paying customer) and CLOSED for an anonymous visitor
 * (failing open there hands strangers unmetered engine runs).
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { ACTIVATION_ACTION, ACTIVATION_RUNS, DEMO_ACTION, DEMO_RUNS, type BillableAction } from "@/lib/pricing";
import type { NumenTier } from "@/lib/whop/config";

import { usageVerdict } from "./meter";
import { noteUsageUser } from "./usage-context";

/**
 * What a gate can be asked about: a skill, or a plain chat turn. Callers never send an anonymous visitor's chat
 * turn through the gate: it is never gated (`chatGate` returns before any read).
 */
export type GatedAction = BillableAction | "chat";

/**
 * WHO the meter is measuring — and `is_anonymous` is part of that identity, not an option
 * beside it.
 *
 * It used to be an optional 6th argument (`opts.isAnonymous`) on `creditGate`, and eleven of
 * the twelve paid routes simply never passed it: an anonymous visitor read as a real customer,
 * enforcement fell back to `BILLING_ENFORCE_QUOTA` (off in production), and every skill but
 * the Test ran free and unmetered for strangers. Taking the USER means a route cannot forget —
 * omitting it is a type error, not a silent policy change.
 */
export interface QuotaUser {
  id: string;
  /** The Supabase JWT claim. Absent/false = a real user (see verdict-seal.ts on polarity). */
  is_anonymous?: boolean;
}

/** Enforcement is opt-in — see the module note. */
export function isQuotaEnforced(): boolean {
  return process.env.BILLING_ENFORCE_QUOTA === "true";
}

/** Postgres `undefined_table` — the ledger migration has not been applied yet. */
const UNDEFINED_TABLE = "42P01";

/** The trial window recorded on the subscription row (both null when it isn't a trial). */
export interface TrialWindow {
  trialStartedAt: Date | null;
  trialEndsAt: Date | null;
}

/** Is the $1 trial running right now? */
export function isTrialActive(window: TrialWindow, now: Date = new Date()): boolean {
  if (!window.trialStartedAt || !window.trialEndsAt) return false;
  return now >= window.trialStartedAt && now < window.trialEndsAt;
}

export interface QuotaVerdict {
  /** Whether the caller should actually block: an anonymous session, or `BILLING_ENFORCE_QUOTA`. */
  enforced: boolean;
  /** Whether the action may start now. */
  allowed: boolean;
  /** The tier the budget came from. */
  tier: NumenTier;
  /** Whether the $1 trial's one pool is what's being measured. */
  inTrial: boolean;
  /**
   * Which wall a refusal hit. Only meaningful when `allowed` is false.
   *  - `allowance`      — this week's usage (or the trial's) is used.
   *  - `demo_used`      — the anonymous visitor's ONE free Test is already delivered.
   *  - `trial_required` — an anonymous visitor asked for something the demo never included.
   *    Not a balance at all: it is the $1 door, and their free Test may still be untouched.
   */
  reason: "allowance" | "demo_used" | "trial_required" | null;
  /**
   * True when the DEMO entitlement is what's being applied: an anonymous visitor who has bought nothing. False for
   * an anonymous session that HAS bought (the funnel's post-checkout, pre-claim window): that is a customer.
   */
  isDemo: boolean;
  /** 0–100, floored; 100 exactly when the next metered action is refused. An entitlement reads 0 or 100. */
  percentUsed: number;
  /** Next Monday 00:00 UTC, the trial's end, or null (no plan, or an entitlement). */
  resetsAt: Date | null;
}

/**
 * Can this user start `action` now? The entitlements first (run counts), then the weekly meter (meter.ts), which is
 * cost-blind: an action starts while spend is below the budget and is debited when it finishes (spec rule 2).
 */
export async function checkCreditQuota(
  supabase: SupabaseClient,
  user: QuotaUser,
  tier: NumenTier,
  action: GatedAction,
  trial: TrialWindow = { trialStartedAt: null, trialEndsAt: null },
  now: Date = new Date()
): Promise<QuotaVerdict> {
  const userId = user.id;
  const inTrial = isTrialActive(trial, now);
  const isAnonymous = user.is_anonymous === true;
  // THE DEMO applies to an anonymous visitor with NOTHING BOUGHT. An anonymous session that
  // holds a trial or a paid tier is a CUSTOMER: the funnel's own flow puts them there —
  // checkout stamps the subscription while the session is still anonymous (the email claim
  // comes afterwards) — and reading the demo onto them would refuse the very verdict they just
  // paid for.
  const isDemo = isAnonymous && !inTrial && tier === "free";
  // Anonymous spend is metered ALWAYS. `BILLING_ENFORCE_QUOTA` exists so paying customers are
  // not locked out before the plans are buyable — it is not a licence for unbounded free
  // engine runs by strangers, whether they are running the free demo or a $1 trial they bought
  // without ever leaving an email. See the DEMO_ACTION note in pricing.ts.
  const enforced = isAnonymous || isQuotaEnforced();
  const base: VerdictBase = { enforced, tier, inTrial, isDemo };

  if (isDemo) return demoVerdict(supabase, userId, action, base);

  // ── ACTIVATION: one free card for a creator who just calibrated ────────────────────────────
  // Checked BEFORE the meter, because the free tier's budget is 0 and enforcement is on in
  // production — so falling through to it is exactly the 402 this exists to prevent. An
  // anonymous visitor never reaches here (isDemo returned above), so the two entitlements can
  // never be spent by the same session.
  if (!isAnonymous && !inTrial && tier === "free" && action === ACTIVATION_ACTION) {
    const verdict = await activationVerdict(supabase, userId, base);
    // `null` = not entitled (never calibrated, or already used it): the ordinary wall below.
    if (verdict) return verdict;
  }

  // THE WEEKLY METER: everyone else, an anonymous session that bought a trial included.
  const v = await usageVerdict({ userId, tier, inTrial, trial, now, enforced });
  return {
    enforced: v.enforced,
    allowed: v.allowed,
    tier: v.tier,
    inTrial: v.inTrial,
    reason: v.reason,
    isDemo: false,
    percentUsed: v.percentUsed,
    resetsAt: v.resetsAt,
  };
}

/** What every verdict shares before its decision is made. */
type VerdictBase = Pick<QuotaVerdict, "enforced" | "tier" | "inTrial" | "isDemo">;

/** An entitlement's verdict: a run count, so 0% while it stands and 100% once refused. It never resets. */
function entitlement(base: VerdictBase, allowed: boolean, reason: QuotaVerdict["reason"]): QuotaVerdict {
  return { ...base, allowed, reason, percentUsed: allowed ? 0 : 100, resetsAt: null };
}

/**
 * THE ACTIVATION ENTITLEMENT — one free `ideas` pack for a creator who has just calibrated.
 * See the long note in `lib/pricing.ts` for why it exists and what it must not be keyed on.
 *
 * Returns `null` for "not entitled", so the caller falls through to the meter and the user gets
 * the ordinary refusal. That is deliberate: an entitlement that does not apply should be
 * invisible, not a second kind of wall with its own vocabulary.
 *
 * ── The calibration test ───────────────────────────────────────────────────────────────────
 * A row in `audiences` with a non-null `signature`, not general and not a preset. `signature`
 * is what the calibration pipeline writes (it carries `provenance.videos_analyzed`), so its
 * presence means a real scrape actually completed for this user.
 *
 * ⚠️ This queries the audiences TABLE, never `/api/audiences`. That endpoint composes DB rows
 * with five VIRTUAL constants, and any predicate over its output needs `SENTINEL_IDS` too —
 * mistaking a virtual template for the user's own audience is precisely what made onboarding
 * unreachable for every account until PR #423. A table read has no sentinels in it.
 *
 * ── Failure direction ──────────────────────────────────────────────────────────────────────
 * Fails CLOSED (returns null → the normal wall), matching the demo. Failing open would hand a
 * free engine run to anyone whose audience query happened to error; failing closed costs one
 * conversion, recoverable by retry.
 */
async function activationVerdict(
  supabase: SupabaseClient,
  userId: string,
  base: VerdictBase
): Promise<QuotaVerdict | null> {
  try {
    const { data: calibrated, error: audienceError } = await supabase
      .from("audiences")
      .select("id")
      .eq("user_id", userId)
      .eq("is_general", false)
      .eq("is_preset", false)
      .not("signature", "is", null)
      .limit(1)
      .maybeSingle();

    if (audienceError || !calibrated) return null;

    const priorRuns = await countActionRuns(supabase, userId, ACTIVATION_ACTION);
    if (priorRuns >= ACTIVATION_RUNS) return null;

    return entitlement(base, true, null);
  } catch (error) {
    console.error("[quota] activation check failed — falling through to the wall", error);
    return null;
  }
}

/**
 * THE DEMO ENTITLEMENT — one free Test, and the trial for everything else.
 *
 * Owner, 2026-07-27: *"we give the demo to the user for free but to unlock the complete
 * result/value they need to start their 3 day trial and unlock the complete platform."*
 *
 *   · `DEMO_ACTION` (the video Test) is free ONCE — decided by counting DELIVERED runs, so
 *     nothing else can consume it.
 *   · everything else is what the $1 buys, refused with `trial_required`. That refusal takes
 *     NO count: it is not a balance question, so there is nothing to measure and nothing to
 *     fail open on.
 */
async function demoVerdict(
  supabase: SupabaseClient,
  userId: string,
  action: GatedAction,
  base: VerdictBase
): Promise<QuotaVerdict> {
  if (action !== DEMO_ACTION) return entitlement(base, false, "trial_required");

  let priorRuns: number;
  try {
    priorRuns = await countActionRuns(supabase, userId, DEMO_ACTION);
  } catch (error) {
    // Fail CLOSED, and deliberately: failing open here would hand EVERY visitor unlimited free
    // engine runs for as long as the ledger is down, which is unbounded spend; failing closed
    // costs conversions during an outage. (Real customers fail OPEN — see meter.ts.)
    console.error("[quota] demo run count failed — failing CLOSED", error);
    return entitlement(base, false, "demo_used");
  }

  const unused = priorRuns < DEMO_RUNS;
  return entitlement(base, unused, unused ? null : "demo_used");
}

/**
 * DELIVERED runs of one action by this user, all time — the entitlements' meter.
 *
 * Counts LEDGER rows (`reading_events.mode`), which are written on delivery and only on
 * delivery: a Test that died mid-pipeline must not spend the visitor's one free run. All-time on
 * purpose — the free Test is once per identity; there is no window to reset.
 *
 * Two runs launched in the same second can both pass (neither has delivered yet): at most one
 * extra Reading per visitor, in the customer-friendly direction.
 */
export async function countActionRuns(
  supabase: SupabaseClient,
  userId: string,
  action: BillableAction
): Promise<number> {
  const { count, error } = await supabase
    .from("reading_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("mode", action)
    .eq("billed", true);

  if (!error) return count ?? 0;
  if (error.code !== UNDEFINED_TABLE) throw error;

  // Pre-ledger: one Reading = one `analysis_results` row, all time. That count includes the
  // placeholder row a FAILED run leaves behind (analyze route, Pitfall #6), so in this one
  // migration state a dead Test can spend the demo. Money-safe direction, and the state does
  // not exist in production.
  const { count: legacy, error: legacyError } = await supabase
    .from("analysis_results")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", new Date(0).toISOString());
  if (legacyError) throw legacyError;
  return legacy ?? 0;
}

/**
 * The whole check in one call, for a request handler that already has an authed client: read the
 * user's tier and trial window, then decide.
 *
 * A missing subscription row is `free` — budget 0 — which is correct: with no free plan on the
 * pricing page, "no subscription" means "hasn't started a trial yet".
 *
 * Selects `*` rather than naming the trial columns, so a missing column can never make PostgREST
 * reject the whole SELECT and send the TIER lookup down the fail-open path.
 */
export async function getCreditQuotaVerdict(
  supabase: SupabaseClient,
  user: QuotaUser,
  action: GatedAction,
  now: Date = new Date()
): Promise<QuotaVerdict> {
  // The usage ledger learns whose request this is and what it is for (usage-context.ts).
  noteUsageUser(user.id, action);
  let tier: NumenTier = "free";
  let trial: TrialWindow = { trialStartedAt: null, trialEndsAt: null };

  try {
    const { data, error } = await supabase
      .from("user_subscriptions")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();
    // supabase-js RESOLVES a failed read as `{ data: null, error }`; it never throws. Unchecked, a DB blip read as
    // "no row": tier free, budget 0, and a paying customer got the wall. Throw it so the catch below decides.
    if (error) throw error;

    const row = data as Record<string, unknown> | null;
    if (typeof row?.virtuna_tier === "string") tier = row.virtuna_tier as NumenTier;
    trial = {
      trialStartedAt: toDate(row?.trial_started_at),
      trialEndsAt: toDate(row?.trial_ends_at),
    };
  } catch (error) {
    // If we cannot read the tier we must not invent a limit: a real user fails OPEN. An anonymous session fails
    // CLOSED, even though this is also the branch a PAID-but-anonymous visitor lands in during an outage: we cannot
    // tell the two apart without this row, and one lost paid run beats handing every stranger an unmetered engine.
    const isAnonymous = user.is_anonymous === true;
    console.error(
      `[quota] tier lookup failed — failing ${isAnonymous ? "CLOSED (anonymous)" : "open"}`,
      error
    );
    return {
      enforced: isAnonymous || isQuotaEnforced(),
      allowed: !isAnonymous,
      tier: "free",
      inTrial: false,
      reason: isAnonymous ? (action === DEMO_ACTION ? "demo_used" : "trial_required") : null,
      isDemo: isAnonymous,
      percentUsed: isAnonymous ? 100 : 0,
      resetsAt: null,
    };
  }

  return checkCreditQuota(supabase, user, tier, action, trial, now);
}

/** A timestamptz off a raw row — null for a missing column, a null value, or an unparseable one. */
function toDate(value: unknown): Date | null {
  if (typeof value !== "string" && !(value instanceof Date)) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
```

Note: the legacy `analysis_results` fallback inside `countActionRuns` used to be a separate `countLegacyAnalysisRows(supabase, userId, since)`; it is inlined with `since = new Date(0)` because the credit sums were its only other caller. Keep the `.gte("created_at", …)` call so existing fakes that chain `gte` keep resolving.

- [ ] **Step 3: Remove the flag from `meter.ts`**

In `src/lib/billing/meter.ts`:
- Replace the module note (lines 1–7) with:

```ts
/**
 * THE WEEKLY METER — a hidden dollar budget per plan, drawn down by what each delivered action really cost
 * (spec docs/superpowers/specs/2026-12-08-usage-meter-design.md §4.5). The only meter since phase 4.
 *
 * Users see only a percentage and a reset instant, never dollars, which is why this module is server-only.
 */
```

- Delete lines 19–25: `export type BillingMeter = "credits" | "usd";`, the `billingMeter` doc comment and the `billingMeter` function. The imports above and `const isProduction` below stay as they are.
- In `meterEnv`'s comment, change "for the pre-flip probe" to "for a probe of real spend from a local server".

In `src/lib/billing/__tests__/meter.test.ts`, rename `describe("billingMeter and meterEnv", …)` to `describe("meterEnv", …)`, delete its case `"credits unless BILLING_METER is exactly 'usd'"`, and remove `billingMeter` from the file's import.

- [ ] **Step 4: Rewrite `credit-gate.ts` without credits**

Replace `src/lib/billing/credit-gate.ts` with:

```ts
/**
 * THE GATE + THE TILL — the two lines every paid route adds, and nothing else.
 *
 *   const { refusal, verdict } = await creditGate(supabase, user, "hooks", log);
 *   if (refusal) return refusal;              // ← before any engine spend
 *   ...pipeline runs, blocks persist...
 *   await billUsage({ userId: user.id, action: "hooks", tier: verdict.tier }, log);  // ← on success only
 *
 * One module so the refusal copy, the 402 shape, and the "record on delivery, best-effort"
 * rules cannot drift apart across a dozen skill routes. The analyze route uses the same body
 * builder — the wall dialog renders ONE payload shape wherever it was hit.
 *
 * The names say "credit" for history: the meter is the weekly usage meter (quota.ts, meter.ts),
 * and the 402 slug `credit_quota_exceeded` is the wire contract every client matches on.
 *
 * SERVER-ONLY (imports the service client). The client-safe half lives in `quota-error.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { getCreditQuotaVerdict, type QuotaUser, type QuotaVerdict } from "@/lib/billing/quota";
import { CREDIT_QUOTA_EXCEEDED, type CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { recordUsage, type RecordUsageInput } from "@/lib/billing/record-usage";
import { TRIAL, type BillableAction } from "@/lib/pricing";
import { createServiceClient } from "@/lib/supabase/service";

/** Minimal logger shape — every route's scoped logger satisfies it. */
interface Log {
  info?: (msg: string, meta?: Record<string, unknown>) => void;
  warn: (msg: string, meta?: Record<string, unknown>) => void;
}

/**
 * The refusal copy (spec §2): usage, never credits or dollars. Written server-side, where the tier and the window are
 * known; the dialog SHOWS this, it never invents its own. The reset day is said without a time: Monday 00:00 UTC is
 * Sunday evening in the Americas, so "Monday" is never later than the truth. Studio has no plan above it, so its
 * wall offers no upgrade.
 */
export function quotaRefusalMessage(v: QuotaVerdict): string {
  // The anonymous funnel visitor, first: they are tier `free` with no plan, which would match the
  // "start a plan" branch — the wrong door at the product's highest-intent moment.
  if (v.reason === "trial_required") return `${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — every skill.`;
  if (v.isDemo) return `That was your free test. ${TRIAL.price} unlocks the whole platform for ${TRIAL.days} days — the simulation verdict included.`;
  if (v.inTrial) return "Your plan's weekly usage starts when the trial ends.";
  if (v.tier === "free") return `Start a plan — the ${TRIAL.price} trial unlocks every skill for ${TRIAL.days} days.`;
  if (v.tier === "studio") return "Your usage resets every Monday.";
  return "Upgrade to keep going now, or wait for the reset.";
}

/** The 402 body: the one shape `isCreditQuotaExceeded` recognises client-side. A percentage and a reset, never a number of anything else. */
export function quotaRefusalBody(verdict: QuotaVerdict): CreditQuotaExceeded & { error: string } {
  return {
    error: CREDIT_QUOTA_EXCEEDED,
    message: quotaRefusalMessage(verdict),
    tier: verdict.tier,
    inTrial: verdict.inTrial,
    reason: verdict.reason ?? "allowance",
    percentUsed: verdict.percentUsed,
    resetsAt: verdict.resetsAt?.toISOString() ?? null,
  };
}

export interface CreditGateResult {
  /** The 402 to return, or null to proceed. */
  refusal: Response | null;
  /** The verdict either way — `verdict.tier` is what the success path stamps on the ledger row. */
  verdict: QuotaVerdict;
}

/**
 * The admission check for `action`. Runs BEFORE any engine spend, which is the entire point: a
 * refused request must cost nothing.
 *
 * Inert while BILLING_ENFORCE_QUOTA is off (verdict.enforced=false → refusal null) for a real
 * user, and fail-open inside the meter — a flaky read must never block a paying customer.
 */
export async function creditGate(
  supabase: SupabaseClient,
  /**
   * The USER, not their id — `is_anonymous` decides which rules apply (the /go demo entitlement
   * vs a plan), and passing the id made that a separate optional argument every route but one
   * forgot. See QuotaUser in quota.ts for what that cost.
   */
  user: QuotaUser,
  action: BillableAction,
  log?: Log
): Promise<CreditGateResult> {
  const verdict = await getCreditQuotaVerdict(supabase, user, action);

  if (verdict.enforced && !verdict.allowed) {
    log?.info?.("credit_gate_refused", {
      action,
      tier: verdict.tier,
      percentUsed: verdict.percentUsed,
      inTrial: verdict.inTrial,
      reason: verdict.reason,
    });
    return { refusal: Response.json(quotaRefusalBody(verdict), { status: 402 }), verdict };
  }

  return { refusal: null, verdict };
}

/**
 * THE CHAT TURN'S GATE. A plain chat turn is metered like every skill (spec rule 1), so it is admitted here, before
 * anything is written or spent. An anonymous /go visitor's turn is never gated (rule 8): unbound turns on the cheap
 * model, rate-limited, logged, never counted — and never read.
 */
export async function chatGate(supabase: SupabaseClient, user: QuotaUser, log?: Log): Promise<Response | null> {
  if (user.is_anonymous === true) return null;
  const verdict = await getCreditQuotaVerdict(supabase, user, "chat");
  if (!verdict.enforced || verdict.allowed) return null;
  log?.info?.("chat_gate_refused", { tier: verdict.tier, inTrial: verdict.inTrial, reason: verdict.reason });
  return Response.json(quotaRefusalBody(verdict), { status: 402 });
}

/**
 * Record a DELIVERED action — call it where the result has been persisted and nothing after
 * can un-deliver it. Best-effort all the way down: it builds its own service client (the
 * ledger takes only service-role writes) and swallows every failure with a loud log —
 * a delivered result outranks our accounting, always.
 */
export async function billUsage(input: RecordUsageInput, log?: Log): Promise<void> {
  try {
    const service = createServiceClient();
    await recordUsage(service, input, log);
  } catch (err) {
    // createServiceClient throws when SUPABASE_SERVICE_ROLE_KEY is absent (local dev
    // without the secret). The action stays free-of-record rather than failing the route.
    log?.warn("usage_bill_skipped", {
      action: input.action,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
```

- [ ] **Step 5: Update the three routes that call the old signatures**

`src/app/api/subscription/route.ts`:
- Replace the paragraph of the header comment that starts "The `usage` block is the honest quota verdict" and the next paragraph ("Under `BILLING_METER=usd` …") with:

```ts
 * The `usage` block is the honest meter reading whether or not enforcement is on: exactly
 * `{ percentUsed, resetsAt, enforced, inTrial }`, and nothing about dollars or credits (spec §4.5).
 * `usage.enforced` says whether we would actually BLOCK.
```

- Replace the `checkCreditQuota(…)` call and the `const usage = quota.meter === "usd" ? … : …;` block with:

```ts
    // Priced as the DEMO action so an anonymous /go visitor reads back their actual standing:
    // "the free Test is still available" or "it's been used". Any other action would report the
    // trial wall, which is not a reading.
    const quota = await checkCreditQuota(supabase, user, tier, DEMO_ACTION, {
      trialStartedAt: toDate(row?.trial_started_at),
      trialEndsAt: toDate(row?.trial_ends_at),
    });

    const usage = {
      /** 0–100, floored: 100 exactly when the next metered action is refused. Never dollars (spec §4.5). */
      percentUsed: quota.percentUsed,
      /** When this usage resets: next Monday 00:00 UTC, or the trial's end. Null with no plan. */
      resetsAt: quota.resetsAt?.toISOString() ?? null,
      /** Whether a refusal actually blocks right now (BILLING_ENFORCE_QUOTA, or an anonymous session). */
      enforced: quota.enforced,
      inTrial: quota.inTrial,
    };
```

and delete the comment block above the old call ("`checkReadingQuota`, not … " through "…which is not a balance.") together with the old cost-0 comment; the `toDate` helper above it stays.

`src/app/api/analyze/route.ts`:
- Delete `import { CREDITS_PER_READING } from "@/lib/pricing";`.
- Replace the INFRA-01 comment lines that mention credits (the lines saying "belt-and-braces UNDER the credit meter", "The credit allowance is the real wall (Creator 500/mo · Pro 1,500/mo)", "bound is the credit fair-use ceiling (UNLIMITED_DAILY_CREDIT_CEILING), so its row here is") with: `// INFRA-01: daily Reading-count ceilings by tier — belt-and-braces UNDER the weekly usage meter (lib/billing/meter.ts), which is the real wall. Studio's row is Infinity: its weekly budget bounds it.` and change the `studio: Infinity,` comment to `// bounded by its weekly usage budget, not this counter`.
- Replace the BILLING comment above the gate (the lines from "BILLING — credits are the metered unit" through "…10-credit") so it reads: `// BILLING — the weekly usage meter admits the run HERE, before any engine spend (lib/billing/quota.ts). Quota failures fail OPEN for a real user. Both modes of this route (score and remix) are gated as \`score\`.` Keep the existing lines in between that are not about credits.
- `getCreditQuotaVerdict(supabase, user, "score", CREDITS_PER_READING)` → `getCreditQuotaVerdict(supabase, user, "score")`.
- The refusal log: replace `...(quota.meter === "usd" ? { percentUsed: quota.percentUsed } : { used: quota.used, limit: quota.limit }),` with `percentUsed: quota.percentUsed,`.
- `quotaRefusalBody(quota, CREDITS_PER_READING)` → `quotaRefusalBody(quota)`.

`src/app/api/tools/chat/route.ts`:
- In `skillBilling.gate`, replace

```ts
      if (refusal) {
        const cost = creditCost(action);
        return {
          allowed: false,
          reason: quotaRefusalMessage(verdict, cost),
          tier: verdict.tier,
          // The same body the 402 carries, so the client can raise the SAME wall dialog. Rebuilt
          // rather than read off `refusal` (a Response whose body is a stream we would consume).
          quota: quotaRefusalBody(verdict, cost),
        };
      }
```

with

```ts
      if (refusal) {
        return {
          allowed: false,
          reason: quotaRefusalMessage(verdict),
          tier: verdict.tier,
          // The same body the 402 carries, so the client can raise the SAME wall dialog. Rebuilt
          // rather than read off `refusal` (a Response whose body is a stream we would consume).
          quota: quotaRefusalBody(verdict),
        };
      }
```

  and change the file's pricing import from `import { creditCost, type BillableAction } from "@/lib/pricing";` to `import type { BillableAction } from "@/lib/pricing";`. In the `skillBilling` doc comment, "the price, the admission rules and the refusal wording" → "the admission rules and the refusal wording".
- Replace the comment above `chatGate` with: `// ── Usage meter (spec 2026-12-08 rule 1) — a plain chat turn is metered like every skill, so it is admitted here, before the ask is saved or any model runs. An anonymous /go visitor is never gated.`

- [ ] **Step 6: Update the remaining tests to the new signatures and the one meter**

- `src/lib/billing/__tests__/quota-tier-read.test.ts`: replace the `describe.each([["credits (BILLING_METER unset)", ""], ["usd (BILLING_METER=usd)", "usd"]])("…", (_name, meter) => { … })` wrapper with a plain `describe("getCreditQuotaVerdict, a failed tier read", () => { … })` holding the same `beforeEach` (minus `vi.stubEnv("BILLING_METER", meter);`) and the same cases; delete the comment lines 52–53 about running under both values and "(BILLING_METER=usd)" in the line-4 comment. Drop the `cost` argument from every `getCreditQuotaVerdict(…)` call (`…, U1, "hooks", 1, NOW)` → `…, U1, "hooks", NOW)`; `…, ANON, DEMO_ACTION, 10, NOW)` → `…, ANON, DEMO_ACTION, NOW)`; `…, ANON, "ideas", 1, NOW)` → `…, ANON, "ideas", NOW)`). The assertions stay as they are; the file's `vi.mock("@/lib/supabase/service", …)` already answers the meter's spend read.
- `src/lib/billing/__tests__/activation-entitlement.test.ts`: delete `CREDIT_COSTS` from the `@/lib/pricing` import and the cost argument from every `checkCreditQuota(…)` call (`CREDIT_COSTS[ACTIVATION_ACTION]`, `CREDIT_COSTS.score`: the argument after the action). The assertions (`allowed`, `reason`, `seen`) stay. The trial case reaches the meter, whose spend read fails open in this file (no service mock): its assertion is only that `audiences` was not read, which still holds.
- `src/lib/billing/__tests__/route-wiring.test.ts`: `import type { BillableAction } from "@/lib/pricing";` instead of `CREDIT_COSTS`; replace every `keyof typeof CREDIT_COSTS` with `BillableAction`. The analyze assertion becomes `expect(src).toContain('getCreditQuotaVerdict(supabase, user, "score")');`. In the chat-turn case, delete the expectation `expect(src, "the chat turn itself must stay free").not.toMatch(/creditGate\(supabase, user, "/);` together with its comment lines about credits, and assert the gate instead: `expect(src, "the chat turn is metered through its own gate").toContain("chatGate(supabase, user, log)");`. Remove "credit" wording in the comments only where they describe the price list.
- `src/lib/billing/__tests__/usage-attribution.test.ts`: the `getCreditQuotaVerdict(gateDb(), { id: "user-1" }, gated)` call is unchanged. Rename the case `"the credit write is attempted before the cost ledger hears of the delivery"` to `"the ledger row is written before the cost ledger hears of the delivery"`.
- `src/app/api/subscription/__tests__/route.test.ts`: delete `describe("credits (the default) — unchanged", …)`. Rename `describe("usd", …)` → `describe("the usage block", …)` and delete its `beforeEach(() => vi.stubEnv("BILLING_METER", "usd"));`. Change the top-level `beforeEach` comment and line `vi.stubEnv("BILLING_METER", "");` to keep the stub (it proves the flag is gone) with the comment `// The flag no longer exists: unset, the meter still answers.`
- `src/app/api/subscription/__tests__/route-tier-read.test.ts`: replace the `describe.each([…credits…, …usd…])("GET /api/subscription, meter %s", (_name, meter) => { beforeEach(() => { vi.stubEnv("BILLING_METER", meter); }); …` wrapper with a plain `describe("GET /api/subscription, a failed tier read", () => { … })` holding the same cases; delete the comment line saying "(BILLING_METER=usd)".
- `src/app/api/analyze/__tests__/route-tier-read.test.ts`: delete `vi.stubEnv("BILLING_METER", "");` and its comment. The daily-ceiling bodies (`{ limit: 150, tier: "unknown" }`) are INFRA-01's own 402, not the meter's: unchanged.
- `src/app/api/tools/chat/__tests__/route-meter-gate.test.ts`: delete every `vi.stubEnv("BILLING_METER", "usd");`. Rename `describe("chat under BILLING_METER=usd", …)` → `describe("chat is metered", …)`. Replace `describe("chat under credits (the default)", …)` with:

```ts
describe("no flag", () => {
  it("with BILLING_METER unset, a Creator at the budget is still refused before the model runs", async () => {
    vi.stubEnv("BILLING_METER", "");
    spend = 999;
    script([textRound("Post the night-shift story.")]);
    const res = await post({ ask: "what should I post today?" });
    expect(res.status).toBe(402);
  });
});
```

  (This uses the file's existing `spend`, `script`, `textRound` and `post` helpers and its default Creator row; if the file's default row is not a paying tier, set it to `starter` the way the first case of the file does.)

- [ ] **Step 7: Type-check, then run the billing and route suites**

Run: `pnpm exec tsc --noEmit -p tsconfig.json; echo "tsc exit ${pipestatus[1]:-$?}"`
Expected: exit 0. Any error naming `meter`, `used`, `limit`, `renewsAt`, `periodStart`, `CreditQuotaVerdict`, `UsdQuotaVerdict`, `billingMeter`, `creditCost` or a wrong argument count in a `src/lib/billing`, `src/app/api` file is a call site this task missed: fix it the way Step 5 did (drop the `cost` argument, read `percentUsed`). Errors in client files (`src/components`, `src/hooks`, `src/lib/settings`) that only concern `CreditUsage` / `creditUsage` are NOT expected here, because the server still compiles against the client's unchanged types; if one appears, stop and report it.

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/billing src/app/api/subscription src/app/api/analyze src/app/api/tools/chat`
Expected: PASS. If a chat-route test that never mentioned the meter now gets a 402, it ran a signed-in turn for a free user with `BILLING_ENFORCE_QUOTA=true`: give its fake a `starter` row (that test predates the metered chat turn; its subject is not the wall).

- [ ] **Step 8: Stage (commit only on the owner's word)**

```bash
git add -A src/lib/billing src/app/api/subscription src/app/api/analyze src/app/api/tools/chat
git status --short
```

Commit message when allowed: `refactor(billing): the weekly usage meter is the only meter (phase 4, server)`.

---

### Task 2: The ledger row records the action, not a price

**Files:**
- Modify: `src/lib/billing/record-usage.ts` (whole file)
- Test: `src/lib/billing/__tests__/record-usage.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces: `interface RecordUsageInput { userId: string; action: BillableAction; analysisId?: string | null; tier?: NumenTier | null; billed?: boolean }` (no `credits`). Every row written carries `credits: 0`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/billing/__tests__/record-usage.test.ts`:
- Delete `import { CREDIT_COSTS } from "@/lib/pricing";`.
- Replace the top doc comment with:

```ts
/**
 * The ledger writer: one `reading_events` row per DELIVERED action — the entitlements count these rows (the demo's
 * one free Test, the activation card), and they are the action history. Since phase 4 there is no price: the
 * `credits` column (NOT NULL DEFAULT 10, from the credit meter) is written as 0, so a new row never reads as a
 * 10-credit Reading. Best-effort: a ledger failure never throws into the route.
 */
```

- Rename the describe to `"recordUsage — the delivered-action ledger"`.
- Replace the cases `"stamps the action's price from CREDIT_COSTS"`, `"a Reading costs 10 and carries its analysis id"`, `"honours a price override (explore that escalated to a live scrape)"` and `"retries WITHOUT the credits column when it does not exist yet (42703)"` with:

```ts
  it("writes one row per delivered action, with no price", async () => {
    const { client, inserts } = stubService([null]);
    await recordUsage(client, { userId: "u1", action: "hooks", tier: "pro" });
    expect(inserts).toEqual([{ user_id: "u1", analysis_id: null, mode: "hooks", tier: "pro", billed: true, credits: 0 }]);
  });

  it("a Reading carries its analysis id, and still no price", async () => {
    const { client, inserts } = stubService([null]);
    await recordUsage(client, { userId: "u1", action: "score", analysisId: "abc123def456", tier: "starter" });
    expect(inserts[0]).toMatchObject({ mode: "score", analysis_id: "abc123def456", credits: 0 });
  });

  it("writes once: a failed insert is logged, never retried with another shape", async () => {
    const { client, inserts } = stubService([{ code: "42703", message: "column credits does not exist" }]);
    const log = { warn: vi.fn() };
    await recordUsage(client, { userId: "u1", action: "score" }, log);
    expect(inserts).toHaveLength(1);
    expect(log.warn).toHaveBeenCalledWith("usage_event_write_failed", expect.objectContaining({ action: "score" }));
  });
```

- In `"writes unbilled comp rows too — …"`, the expectation becomes `toMatchObject({ billed: false, credits: 0 })`.

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/billing/__tests__/record-usage.test.ts`
Expected: FAIL — rows carry `credits: 1` / `10`, and the 42703 case inserts twice.

- [ ] **Step 2: Rewrite `record-usage.ts`**

Replace `src/lib/billing/record-usage.ts` with:

```ts
/**
 * RECORDING THE ACTION — one `reading_events` row per DELIVERED action.
 *
 * Called at the exact moment a paid action is DELIVERED: after the result is persisted, after the engine
 * succeeded. Never before. An action that was never delivered must never appear here: the entitlements count these
 * rows (`countActionRuns` in quota.ts — the demo's one free Test, the activation card), so a dead run would spend
 * a visitor's free Test.
 *
 * No price since phase 4 of the usage meter: what an action cost lives in `usage_costs` (cost-ledger.ts), in
 * dollars. The `credits` column is the credit meter's, `NOT NULL DEFAULT 10`; it is written as 0 so a new row never
 * reads as a 10-credit Reading. Nothing reads it any more.
 *
 * BEST-EFFORT, NEVER FATAL. A ledger write that fails must not take down a result the customer has already been
 * given. The failure is logged loudly instead.
 *
 * Writes with the SERVICE client: `reading_events` has no INSERT policy for users, by design.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { BillableAction } from "@/lib/pricing";
import { keepAlive } from "@/lib/server/keep-alive";
import type { NumenTier } from "@/lib/whop/config";

import { markDelivered } from "./cost-ledger";

/** Postgres: relation does not exist (the ledger migration not applied: nothing to write to). */
const UNDEFINED_TABLE = "42P01";

export interface RecordUsageInput {
  userId: string;
  /** The action delivered. Stored in the ledger's `mode` column ('score' and 'remix' predate this and keep their meaning). */
  action: BillableAction;
  /**
   * The delivered result's row id when the action has one (`analysis_results.id` for
   * Readings; thread-block ids are not ledger keys — null is fine).
   */
  analysisId?: string | null;
  /** The tier at the moment of delivery, so the history survives an upgrade. */
  tier?: NumenTier | null;
  /**
   * Does this action count toward an entitlement? Default true. `false` records a delivered-but-free action (a
   * comp) — still written, because an action that leaves no trace is unauditable.
   */
  billed?: boolean;
}

/** Minimal logger shape — the routes' scoped loggers satisfy it. */
interface Log {
  warn: (msg: string, meta?: Record<string, unknown>) => void;
}

export async function recordUsage(service: SupabaseClient, input: RecordUsageInput, log?: Log): Promise<void> {
  const { userId, action, analysisId = null, tier = null, billed = true } = input;

  const row = {
    user_id: userId,
    analysis_id: analysisId,
    mode: action,
    tier,
    billed,
    // The credit meter's column, NOT NULL DEFAULT 10: an explicit 0, so no new row reads as a 10-credit Reading.
    credits: 0,
  };

  try {
    const { error } = await service.from("reading_events").insert(row);
    if (!error || error.code === UNDEFINED_TABLE) return;
    log?.warn("usage_event_write_failed", { action, analysisId, error: error.message });
  } catch (err) {
    log?.warn("usage_event_write_failed", {
      action,
      analysisId,
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    // The usage ledger: this request's cost rows for `action` now count (cost-ledger.ts). AFTER the
    // ledger write, on every way out of it, so this write never depends on the cost ledger. Not
    // awaited (it waits for the request's pending cost writes, and a delivered result never waits on
    // our accounting), but kept alive past the response.
    keepAlive(markDelivered(action));
  }
}
```

- [ ] **Step 3: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/billing/__tests__/record-usage.test.ts src/lib/billing/__tests__/usage-attribution.test.ts`
Expected: PASS.

Run: `pnpm exec tsc --noEmit -p tsconfig.json; echo "tsc exit ${pipestatus[1]:-$?}"`
Expected: exit 0. A caller that passed `credits:` to `billUsage` / `recordUsage` fails here: delete that property.

- [ ] **Step 4: Stage (commit only on the owner's word)**

```bash
git add src/lib/billing/record-usage.ts src/lib/billing/__tests__/record-usage.test.ts
```

Commit message when allowed: `refactor(billing): the ledger row records the delivered action, credits 0 (phase 4)`.

---

### Task 3: The client reads one usage shape and one 402 shape

**Files:**
- Modify: `src/lib/billing/quota-error.ts:28-70`
- Modify: `src/lib/billing/free-build.ts:74-83`, `src/lib/funnel-next/ip-bucket.ts:19-33`, `src/lib/paywall/open.ts:143`
- Modify: `src/hooks/use-subscription.ts:6-51`
- Modify: `src/lib/settings/plan-view.ts:15-83`, `src/app/(app)/dev/settings/fixtures.ts:19-30`
- Modify: `src/components/app/reading-limit-dialog.tsx`, `src/components/app/credit-wall-listener.tsx`
- Modify: `src/components/app/home/composer.tsx:86-98`, `:600-627`, `:5300-5310`, `:5390-5405`, `:5759-5765`, `:5913-5914`; `src/components/app/home/composer-controls.tsx:163-183`
- Modify (old look, unreachable in production while `NEXT_PUBLIC_NEW_LOOK` is on): `src/components/app/settings/billing-section.tsx`
- Test: `src/components/app/__tests__/reading-limit-dialog.test.tsx`, `reading-limit-dialog.paid.test.tsx`; `src/lib/settings/__tests__/plan-view.test.ts`; `src/components/app/home/__tests__/composer-controls.test.tsx`, `composer-v8.test.tsx`, `composer-home.flag-on.test.tsx`; `src/components/thread-next/__tests__/thread-field.test.tsx`, `thread-field-home.test.tsx`; any 402 fixture `tsc` flags

**Interfaces:**
- Consumes: Task 1's 402 body: `{ error, message, tier, inTrial, reason, percentUsed, resetsAt }`.
- Produces:
  - `interface CreditQuotaExceeded { message: string; tier: NumenTier; inTrial: boolean; reason: "allowance" | "demo_used" | "trial_required" | "ip_daily_cap"; percentUsed?: number; resetsAt?: string | null }`. `percentUsed` / `resetsAt` stay optional: the funnel's walls (`ip_daily_cap`, the free build's `trial_required`, `openPaywall`'s) are built on the client or outside the meter and carry neither.
  - `interface UsageData { percentUsed: number; resetsAt: string | null; enforced: boolean; inTrial: boolean }` in `use-subscription.ts`. `CreditUsage`, `MeterUsage`, `isMeterUsage`, `creditUsage` no longer exist.
  - `SubscriptionInput.usage: { percentUsed: number; resetsAt: string | null; inTrial: boolean } | null`; `PlanView`'s plan variant is `{ kind: "plan"; name; price; state; on; meter?: PlanMeter }` (no `credits`). `PlanCredits` no longer exists.
  - `ReadingLimitDialogProps` has no `renewsAt`.
  - `composer-controls.tsx` no longer exports `MAX_BILLABLE_BY_TOOL` or `BILLABLE_BY_TOOL` (they existed only to look up credit prices).

- [ ] **Step 1: Make the 402 type the meter's, and watch the type-check fail**

In `src/lib/billing/quota-error.ts`:
- Header: replace the first paragraph ("The 402 — "you're out of credits" — …" through "…This carries the payload instead.") with:

```ts
/**
 * The 402 — "this week's usage is used", or one of the funnel's doors — as a thing the client can actually reason
 * about. Every paid route answers a refusal with `402 Payment Required` and this body; the client raises the wall
 * dialog with it (credit-wall.ts) instead of printing the slug.
```

- In `CreditQuotaExceeded`, delete the `used`, `limit` and `cost` properties with their doc comments; change the `inTrial` comment to `/** True = the trial's one pool is what was used, not a plan's week. */`; in `reason`, delete the `| "fair_use"` member and its `- \`fair_use\` …` doc line, and change the `allowance` doc line to `- \`allowance\`  — this week's usage (or the trial's) is used.`; change the `percentUsed` / `resetsAt` comments to drop "Under the weekly dollar meter:" (they are simply "0–100, floored; 100 = …" and "When the usage resets (ISO), or null with no plan or on a funnel door.").

Run: `pnpm exec tsc --noEmit -p tsconfig.json; echo "tsc exit ${pipestatus[1]:-$?}"`
Expected: FAIL in `free-build.ts`, `ip-bucket.ts`, `paywall/open.ts`, `reading-limit-dialog.tsx` and in test fixtures that still send `used` / `limit` / `cost` / `"fair_use"`.

- [ ] **Step 2: The three non-meter walls lose their credit fields**

- `src/lib/billing/free-build.ts`: in the returned body delete `used: 0,`, `limit: 0,` and `cost: 0,`.
- `src/lib/funnel-next/ip-bucket.ts`: in `PAY_FIRST_REFUSAL` delete `used: 0,`, `limit: 0,` and `cost: 0,`; in its doc comment, "the credit wall's body" → "the wall's 402 body".
- `src/lib/paywall/open.ts:143`: `raiseCreditWall({ message: trialRequiredMessage(), tier: "free", used: 0, limit: 0, inTrial: false, reason, cost: 0 })` → `raiseCreditWall({ message: trialRequiredMessage(), tier: "free", inTrial: false, reason })`.

- [ ] **Step 3: One usage shape in `use-subscription.ts` and `plan-view.ts`**

In `src/hooks/use-subscription.ts`, replace lines 6–51 (from the `CreditUsage` doc comment through `creditUsage`) with:

```ts
/**
 * `usage` from GET /api/subscription: the weekly usage meter (spec 2026-12-08 §2). A percentage and a reset time,
 * never dollars or credits.
 */
export interface UsageData {
  /** 0–100, floored; 100 exactly when the next metered action is refused. */
  percentUsed: number;
  /** When this usage resets (ISO): next Monday 00:00 UTC, or the trial's end. Null with no plan. */
  resetsAt: string | null;
  /** Whether hitting 100% would actually block (BILLING_ENFORCE_QUOTA). */
  enforced: boolean;
  /** The trial's one pool, not a plan's week. */
  inTrial: boolean;
}
```

(`SubscriptionData.usage: UsageData | null` and `toSubscriptionData` keep their lines; the comment on `toSubscriptionData`'s `usage` cast needs no change.)

In `src/lib/settings/plan-view.ts`:
- `SubscriptionInput.usage` becomes:

```ts
  /** The weekly usage meter's reading (hooks/use-subscription.ts), or null before it is read. */
  usage: { percentUsed: number; resetsAt: string | null; inTrial: boolean } | null;
```

- Delete `export type PlanCredits = …;` and, in `PlanView`, the `credits: PlanCredits;` member of the plan variant.
- Replace the end of `planViewOf` (from `const usage = sub.usage;` to the final `return`) with:

```ts
  const usage = sub.usage;
  const meter: PlanMeter = usage
    ? { percent: Math.min(100, Math.max(0, Math.floor(usage.percentUsed))), resetsAt: usage.resetsAt, inTrial: usage.inTrial }
    : null;
  return { kind: "plan", name: plan.name, price: `${plan.price} a month`, state, on, meter };
```

In `src/app/(app)/dev/settings/fixtures.ts`, delete `credits: null` from the `PAID`, `STUDIO`, `USAGE` and `USAGE_TRIAL` fixtures (keep each fixture's `meter` where it has one).

In `src/lib/settings/__tests__/plan-view.test.ts`:
- The `sub()` default `usage` becomes `{ percentUsed: 38, resetsAt: "2026-12-14T00:00:00.000Z", inTrial: false }`.
- `"paid, renewing: …, credits with their reset"` → rename to `"paid, renewing: Creator, $49 a month, renews on the period's end, with its meter"` and expect `meter: { percent: 38, resetsAt: "2026-12-14T00:00:00.000Z", inTrial: false }` in place of `credits: …`.
- In `"the weekly usage meter: …"`, delete `credits: null,`.
- `"in the $1 trial: …, the trial's credits"` → `"in the $1 trial: trial, on the trial's end, the trial's meter"`, with `usage: { percentUsed: 40, resetsAt: "2026-11-29T08:00:00.000Z", inTrial: true }` and `meter: { percent: 40, resetsAt: "2026-11-29T08:00:00.000Z", inTrial: true }` in place of `credits: …`.
- `"Studio: unlimited credits, $499 a month"` → `"Studio: its name and price, and its meter"`: `usage: { percentUsed: 0, resetsAt: "2026-12-14T00:00:00.000Z", inTrial: false }`, expecting `{ kind: "plan", name: "Studio", price: "$499 a month", state: "renews", on: "2 Dec", meter: { percent: 0, resetsAt: "2026-12-14T00:00:00.000Z", inTrial: false } }`.
- `"no usage read: no credits"` → `"no usage read: no meter"`, expecting `toMatchObject({ meter: null })`.
- Delete `"usage with no remaining count: 0 left"`.
- Add:

```ts
  it("a percentage out of range is held to 0–100 and floored", () => {
    expect(planViewOf(sub({ usage: { percentUsed: 104.7, resetsAt: null, inTrial: false } }), null, NOW)).toMatchObject({ meter: { percent: 100 } });
    expect(planViewOf(sub({ usage: { percentUsed: 73.9, resetsAt: null, inTrial: false } }), null, NOW)).toMatchObject({ meter: { percent: 73 } });
  });
```

- [ ] **Step 4: The wall dialog speaks usage only**

In `src/components/app/reading-limit-dialog.tsx`:
- Import line: `import { PLANS, TRIAL, getPlan, isPaidPlanId, usageVsCreator, type PaidPlanId } from "@/lib/pricing";` (no `creditsLabel`).
- `ReadingLimitDialogProps`: delete `renewsAt` and its comment. Function signature: `export function ReadingLimitDialog({ quota, open, onClose }: ReadingLimitDialogProps)`. Delete `formatDate`.
- Delete `const fairUse = quota.reason === "fair_use";`. `upgrade` becomes `const upgrade = quota.inTrial ? null : nextPlanUp(quota.tier);` and its comment `// No upsell inside a trial (they already paid): that wall ends in a date, never a checkout. Studio has no plan above it.`
- Replace the `meter` / `resetAt` lines and their comment with:

```ts
  // When this usage resets, read from the refusal itself, in the viewer's time. A funnel door (the demo, the trial
  // wall, the per-IP cap) carries none.
  const resetAt = localWhen(quota.resetsAt);
```

- In `justActivated`, delete `!fairUse &&`.
- `title` becomes:

```ts
  const title = quota.inTrial
    ? "You've used your trial's usage"
    : trialRequired
      ? "That one needs the trial"
      : demo
        ? "That's your free test used"
        : justActivated
          ? // Their audience, their numbers. "9 more people" is literally true — the card
            // they just read was written for one of the ten, and the other nine are sitting
            // there uncalibrated-for. It also answers "what do I get" with something they
            // have already seen working, rather than with a feature list.
            personaCount > 1
            ? `${personaCount - 1} more people to write for`
            : "Your audience is ready"
          : noPlan
            ? "You don't have a plan yet"
            : "You've hit this week's limit";
```

- Replace the two blocks `{meter && (resetAt || upgrade) && ( … )}` and `{!meter && ((renewsAt && !fairUse) || upgrade) && ( … )}` with the first block's body under the new condition:

```tsx
          {/* px-6 to sit on DialogHeader's own p-6 gutter — without it these lines run to the
              dialog's edge while the description above them stays inset. */}
          {(resetAt || upgrade) && (
            <div className="space-y-1 px-6 text-sm text-foreground-secondary">
              {resetAt && (
                <p>{quota.inTrial ? <>Your {plan ? plan.name : "plan"} plan starts {resetAt}.</> : <>Resets {resetAt}.</>}</p>
              )}
              {upgrade && (
                <p>
                  {getPlan(upgrade).name} gives you {usageVsCreator(getPlan(upgrade))} for {getPlan(upgrade).price}
                  {getPlan(upgrade).priceSuffix}.
                </p>
              )}
            </div>
          )}
```

- In the module's top doc comment, "what a customer sees when their credits are spent" → "what a customer sees when this week's usage is used, or a funnel door".

In `src/components/app/credit-wall-listener.tsx`: delete `import { creditUsage, useSubscription } from "@/hooks/use-subscription";`, the `const { usage } = useSubscription();` line and the `renewsAt={…}` prop. In its comment, "receives the credit 402" → "receives the wall's 402".

In `src/components/app/__tests__/reading-limit-dialog.test.tsx`:
- The `wall()` default becomes the meter's wall:

```ts
const wall = (over: Partial<CreditQuotaExceeded> = {}): CreditQuotaExceeded => ({
  message: "Upgrade to keep going now, or wait for the reset.",
  tier: "starter",
  inTrial: false,
  reason: "allowance",
  percentUsed: 100,
  resetsAt: "2026-12-14T00:00:00.000Z",
  ...over,
});
```

- In `"shows the server's human message, never the slug"`, change `screen.getByText(/used all 500 credits/i)` to `screen.getByText("Upgrade to keep going now, or wait for the reset.")`; keep its `credit_quota_exceeded` absence check. Delete `"offers a spent Creator the next plan up, and says when theirs resets"` (the meter describe's first case covers it) and `"gives a Studio team at the fair-use ceiling a TIME — …"` (the fair-use wall no longer exists).
- In every remaining case, delete the `used:` / `limit:` / `cost:` properties and every `renewsAt="…"` prop. Messages that name credits take the server's current sentences: the trial wall `"Your plan's weekly usage starts when the trial ends."`, the demo `"That was your free test. $1 unlocks the whole platform for 3 days — the simulation verdict included."`, the trial door `"$1 unlocks the whole platform for 3 days — every skill."`, the no-plan wall `"Start a plan — the $1 trial unlocks every skill for 3 days."`. Free-tier and demo fixtures also set `percentUsed: 100, resetsAt: null`.
- `"offers a TRIAL customer a date, not a second purchase"`: give it `resetsAt: "2026-12-10T17:12:00.000Z"` and expect `screen.getByText(/^Your Creator plan starts /)` and no upgrade or start button.
- In the meter describe's trial case, delete the `renewsAt="2026-07-16T11:00:00.000Z"` prop and the `queryByText(/July 16/)` line with its comment.
- Add to the meter describe:

```ts
  it("a funnel door without a reset says no date at all", () => {
    render(<ReadingLimitDialog open quota={usdWall({ tier: "free", reason: "ip_daily_cap", percentUsed: undefined, resetsAt: undefined, message: "Today's free builds from this connection are used." })} onClose={vi.fn()} />);
    expect(screen.queryByText(/^Resets /)).toBeNull();
    expect(screen.queryByText(/gives you/)).toBeNull();
  });
```

In `src/components/app/__tests__/reading-limit-dialog.paid.test.tsx`: delete `used: 0,` and `limit: 0,` from the two server-402 fixtures (around lines 329 and 353).

- [ ] **Step 5: The composer loses its credit line and its credit price tag**

In `src/components/app/home/composer.tsx`:
- Delete the import `import { creditUsage, useSubscription } from "@/hooks/use-subscription";` and `import { isPaidPlanId, creditsRemainingLabel, creditCost } from "@/lib/pricing";`, and `MAX_BILLABLE_BY_TOOL,` from the `composer-controls` import.
- Delete lines 597–627: the comment about the balance, `const { usage, isTrial, tier: billingTier, refetch: refetchBalance } = useSubscription();`, the refetch effect, and `creditBalance` / `readingsBalanceLabel` / `remainingReadings` / `readingsBalanceTone` with their comments (nothing else in the file reads them; the `useSubscription` call existed only for this balance).
- In the legacy model chip (around line 5300), delete the `price={…}` prop and change the comment above it from "carries the armed Max skill's real price from CREDIT_COSTS — never a typed figure. QUIET variant" to "QUIET variant" (no skill shows a price since the usage meter, spec §2).
- Delete the balance paragraph block `{readingsBalanceLabel && ( … )}` and its comment (around line 5394).
- On `<ReadingLimitDialog … />` (around line 5761) delete `renewsAt={creditBalance?.renewsAt ?? null}`.
- In the comment around line 5913, delete the two lines "A balance only where it means something: a paid plan or a trial pool with a countable / limit (`readingsBalanceLabel`'s rule). An account with no plan still runs its skills."

In `src/components/app/home/composer-controls.tsx`, delete `MAX_BILLABLE_BY_TOOL` and `BILLABLE_BY_TOOL` with their comments (lines 163–183), and the `BillableAction` import if nothing else in the file uses it.

Tests:
- `src/components/app/home/__tests__/composer-controls.test.tsx`: delete the import `import { creditCost } from "@/lib/pricing";`, `BILLABLE_BY_TOOL` / `MAX_BILLABLE_BY_TOOL` from the `composer-controls` import, the case `"maps only shipped Max skills to a real billable action"` and the whole `describe("BILLABLE_BY_TOOL (the price each skill shows in the new field)", …)`. The `SimModelSelector` price-tag cases stay (the component still accepts a `price` prop).
- `src/components/app/home/__tests__/composer-v8.test.tsx`: delete `import { CREDIT_COSTS } from "@/lib/pricing";` and replace the case `"arming the Max Test puts the real price on the model chip"` with:

```ts
  it("arming the Max Test puts no price on the model chip (no skill shows a price since the usage meter)", async () => {
    renderWithClient(<Composer />);
    fireEvent.click(await screen.findByTestId("composer-skill-pill"));
    fireEvent.click(screen.getByText("A real video"));
    fireEvent.click(screen.getByRole("button", { name: "Use" }));
    await waitFor(() => {
      expect(screen.getByTestId("composer-armed-skill")).toHaveAttribute("data-skill", "test");
    });
    expect(screen.getByTestId("sim-model-selector").textContent).not.toMatch(/\bcr\b|·/);
  });
```

  (If the armed-skill test id or its `data-skill` value differ for the Test in this file, use the same assertion the file's previous case uses to wait for arming.)
- `src/components/app/home/__tests__/composer-home.flag-on.test.tsx`: delete the case `"A4, since the weekly usage meter: a paid plan shows no balance on Home (credit meter)"`, and change the fixture at line 734 to `usage: { percentUsed: 100, resetsAt: null, enforced: false, inTrial: false }`.
- `src/components/thread-next/__tests__/thread-field.test.tsx` and `thread-field-home.test.tsx`: replace the imports of `BILLABLE_BY_TOOL` and `creditCost` and the `priceOf` helper with `import type { ToolId } from "@/components/app/home/composer-controls";` and `const priceOf = (_tool: ToolId): number | null => null;` (the field shows no price; these tests already pass numbers on `picked.price` directly where they test that none is drawn).

- [ ] **Step 6: The old-look Settings billing section (unreachable in production) drops its credit card**

In `src/components/app/settings/billing-section.tsx`:
- Imports: `import { useSubscription } from "@/hooks/use-subscription";` and from `@/lib/pricing`: `PLANS, TRIAL, getPlan, isPaidPlanId, usageLabel, type PaidPlanId` (no `creditsLabel`, `creditsRemainingLabel`).
- Delete `const usage = creditUsage(anyUsage);` and `const hasBalance = …;` with their comments, the `{hasBalance && usage && <UsageCard … />}` line with its comment, and the whole `UsageCard` function with its doc comment (and `formatDate` if nothing else uses it). If `anyUsage` is now unused, remove it from the `useSubscription()` destructure.
- `"Your plan, and the credits it buys."` → `"Your plan, and its usage."`
- `Start any plan for {TRIAL.price} — {TRIAL.credits} credits over {TRIAL.days} days.` → `Start any plan for {TRIAL.price} for {TRIAL.days} days.`
- `{creditsLabel(p)}` → `{usageLabel(p)}`; the comment "Plans — the meter is the headline" stays.

Run: `pnpm exec tsc --noEmit -p tsconfig.json; echo "tsc exit ${pipestatus[1]:-$?}"`
Expected: exit 0. Any remaining error is a test fixture typed as `CreditQuotaExceeded` (or a `UsageData`) that still has `used` / `limit` / `remaining` / `cost` / `renewsAt` / `periodStart` / `"fair_use"`: delete those properties; if the fixture stands for an allowance wall, give it `percentUsed: 100, resetsAt: null`; if it stands for a usage reading, `{ percentUsed: <n>, resetsAt: null, enforced: <as before>, inTrial: <as before> }`.

- [ ] **Step 7: Run the client suites**

Run, one at a time:
`NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/components/app src/lib/settings src/hooks src/lib/paywall src/lib/funnel-next src/lib/billing`
`NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/components/thread-next src/components/settings-next src/components/shell "src/app/(app)/dev"`
Expected: PASS. A failure that asserts a credit word, a `used` / `limit` number or a `renewsAt` date on a wall is asserting the deleted meter: change it to the usage words above, or delete it when the meter-shaped case already covers it. Report any other failure.

- [ ] **Step 8: Stage (commit only on the owner's word)**

```bash
git add -A src/lib/billing src/lib/funnel-next src/lib/paywall src/hooks src/lib/settings "src/app/(app)/dev/settings" src/components
```

Commit message when allowed: `refactor(billing): one usage shape and one 402 shape on the client (phase 4)`.

---

### Task 4: The legacy analysis chat is gated and metered

Spec §10, "Known, accepted for now": "`/api/analyze/[id]/chat` (legacy UI) is neither metered nor gated. Retire it or gate it in phase 4." Its only caller is the old-look Reading page (`use-expert-chat.ts` ← `reading-chat.tsx` ← `reading.tsx`), which redirects while the new look is on, but the POST answers any signed-in user who calls it: free model calls, unmetered. Gated and metered here rather than retired, so the old look keeps working and the endpoint costs what every chat turn costs.

**Files:**
- Modify: `src/app/api/analyze/[id]/chat/route.ts`
- Test: `src/app/api/analyze/[id]/chat/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `chatGate(supabase, user, log?)` (Task 1); `metered(handler)` from `@/lib/billing/usage-context`; `markDelivered(action)` from `@/lib/billing/cost-ledger`; `keepAlive(promise)` from `@/lib/server/keep-alive`.
- Produces: `POST` = `metered(handlePost)`; a refused turn answers the usual 402 before the user turn is saved or the model is called.

- [ ] **Step 1: Write the failing test**

In `src/app/api/analyze/[id]/chat/__tests__/route.test.ts`:
- Add `subscription?: Record<string, unknown> | null;` to `createSupabaseMock`'s `overrides` type, and before the final `return {};` in its `from` add:

```ts
      if (table === "user_subscriptions") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({ maybeSingle: vi.fn().mockResolvedValue({ data: overrides.subscription ?? null, error: null }) })),
          })),
        };
      }
```

- Add, inside `describe("POST /api/analyze/[id]/chat", …)`:

```ts
  it("a signed-in user with no plan is refused with the wall's 402 before anything is saved or asked", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
    mockGetUser.mockResolvedValue({ data: { user: TEST_USER } });
    const res = await POST(makePostRequest({ message: "Why did it flop?" }), makeParams());
    vi.unstubAllEnvs();
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ error: "credit_quota_exceeded", reason: "allowance", percentUsed: 100 });
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });
```

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run "src/app/api/analyze/[id]/chat"`
Expected: FAIL — the route answers 200 and streams.

- [ ] **Step 2: Gate and meter the POST**

In `src/app/api/analyze/[id]/chat/route.ts`:
- Imports, after the existing ones:

```ts
import { chatGate } from "@/lib/billing/credit-gate";
import { markDelivered } from "@/lib/billing/cost-ledger";
import { metered } from "@/lib/billing/usage-context";
import { keepAlive } from "@/lib/server/keep-alive";
```

- Add to the module's "Security mitigations" list: ` *   - Metered like every chat turn: gated before anything is saved (spec 2026-12-08 rule 1), its model calls attributed and delivered on the saved answer`.
- `export async function POST(` → `async function handlePost(`, and after the `// ── Auth` block (right after the 401 return) add:

```ts
  // ── Usage meter — a chat turn like any other (spec 2026-12-08 rule 1): admitted before anything is saved or asked.
  const walled = await chatGate(supabase, user);
  if (walled) return walled;
```

- In the stream, right after the assistant turn's `await supabase.from("analysis_chats").insert({ … role: "assistant" … });`, add:

```ts
        // The answer is saved: this turn's model cost now counts toward the user's week (cost-ledger.ts).
        keepAlive(markDelivered("chat"));
```

- At the end of the file:

```ts
export const POST = metered(handlePost);
```

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run "src/app/api/analyze/[id]/chat"`
Expected: PASS, the existing cases included (their fake has no subscription row and enforcement is off, so the gate lets them through).

Run: `pnpm exec tsc --noEmit -p tsconfig.json; echo "tsc exit ${pipestatus[1]:-$?}"`
Expected: exit 0.

- [ ] **Step 3: Stage (commit only on the owner's word)**

```bash
git add "src/app/api/analyze/[id]/chat"
```

Commit message when allowed: `fix(billing): the legacy analysis chat is gated and metered like every chat turn (phase 4)`.

---

### Task 5: The landing's price words are built without credits

`priceWords()` runs on the live landing (close, handle-start, offer, questions, start-link, top-bar) and still reads `CREDIT_COSTS` and `UNLIMITED_DAILY_CREDIT_CEILING` to build plan cards (`plans`) and a trial line (`trialLine`, `trialCredits`, `trialTests`) that nothing renders. This task removes those outputs and their inputs, so Task 6 can delete the credit exports.

**Files:**
- Modify: `src/components/marketing/attila/price-words.ts`
- Modify: `src/components/marketing/attila/words.ts:203-263` (`WORDS.offer.plans`)
- Test: `src/components/marketing/attila/__tests__/price-words.test.ts`, `offer.test.tsx`

**Interfaces:**
- Consumes: `pricing.TRIAL` (`price`, `days`), `pricing.PLANS` (`id`, `name`, `price`, `monthlyPriceUsd`, `badge`, `highlighted`, `offered`), `pricing.USAGE_MULTIPLE`.
- Produces: `type PricingSource = { TRIAL: { price: string; days: number }; PLANS: readonly { id: string; name: string; price: string; monthlyPriceUsd: number; badge?: string; highlighted?: boolean; offered?: boolean }[]; OFFERED_PLANS?: readonly { id: string }[] }`; `type PriceWords = { trialPrice; trialDays; monthly; headerAction; barAction; offerTitle; offerTitleEnd; reminder; costLast; afterTrialQuestion; afterTrialAnswer; card }`. `buildPriceWords(src)` takes no options. Removed: `Allowance`, `MixPart`, `PlanCard`, `PriceWords.plans` / `trialLine` / `trialCredits` / `trialTests`, `PricingSource.CREDIT_COSTS` / `UNLIMITED_DAILY_CREDIT_CEILING` / `ANNUAL` / `TRIAL.credits` / `PLANS[].creditsPerMonth` / `PLANS[].seats`.

- [ ] **Step 1: Point the tests at the reduced words, and watch them fail**

In `src/components/marketing/attila/__tests__/price-words.test.ts` and `offer.test.tsx`:
- Remove `credits` from every `TRIAL` fixture, `creditsPerMonth` and `seats` from every plan fixture, and the `CREDIT_COSTS`, `UNLIMITED_DAILY_CREDIT_CEILING` and `ANNUAL` keys from every `PricingSource` fixture (`MAIN`, `BILLING` and the inline ones).
- Delete every case whose subject is `plans`, `allowance`, `mix`, `trialLine`, `trialCredits`, `trialTests`, the yearly card, the unlimited plan's day, seats or `TEAM_SEATS_LIVE` (they test the credit cards nothing renders). Keep every case on `card`, `headerAction`, `barAction`, `offerTitle*`, `costLast`, `afterTrial*`, `reminder`, `monthly`, `startHref`, `firstPick`, `USAGE_MULTIPLE` and the offered-plans filter.
- Add:

```ts
describe("no credits behind the page", () => {
  it("the words are built from the trial, the plans and the usage multiples alone", () => {
    const w = buildPriceWords(MAIN);
    expect(Object.keys(w).sort()).toEqual(
      ["afterTrialAnswer", "afterTrialQuestion", "barAction", "card", "costLast", "headerAction", "monthly", "offerTitle", "offerTitleEnd", "reminder", "trialDays", "trialPrice"].sort(),
    );
    expect(JSON.stringify(w)).not.toMatch(/credit/i);
  });
  it("the live words say no credit either", () => {
    expect(JSON.stringify(priceWords())).not.toMatch(/credit/i);
  });
});
```

(import `priceWords` alongside `buildPriceWords` if the file does not already.)

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/components/marketing/attila`
Expected: FAIL — `buildPriceWords` still returns `plans`, `trialLine`, `trialCredits` and `trialTests`, and `trialLine` says "credits".

- [ ] **Step 2: Reduce `price-words.ts`**

In `src/components/marketing/attila/price-words.ts`:
- Delete `TEAM_SEATS_LIVE` and its comment only if nothing outside this file imports it (`git grep -n TEAM_SEATS_LIVE -- src ':!*__tests__*'`); otherwise keep the constant and drop only its use here.
- Replace `PricingSource` with:

```ts
/** What the landing's prices are built from: `@/lib/pricing` (see priceWords), or a fixture in a test. */
export type PricingSource = {
  TRIAL: { price: string; days: number };
  PLANS: readonly {
    id: string; name: string; price: string; monthlyPriceUsd: number;
    badge?: string; highlighted?: boolean; offered?: boolean;
  }[];
  /** Billing (#589) adds this; main does not have it yet. */
  OFFERED_PLANS?: readonly { id: string }[];
};
```

- Delete the types `MixPart`, `Allowance`, `PlanCard`, the constant `MIX_TENTHS` and the helpers `num` / `usd` if nothing left uses them.
- In `PriceWords`, delete `trialCredits`, `trialTests` (and its comment), `trialLine` (and its comment), `plans` (and its comment).
- `buildPriceWords` becomes `export function buildPriceWords(src: PricingSource): PriceWords {`. Inside it:
  - `const { TRIAL } = src;` and `const { plans: pw } = WORDS.offer;`
  - delete `testsOf`, `trialTests`, `mixOf`, `allowanceOf`, `everyPlan`, `plusOf`, `cards`, and the whole yearly block (from `// The year:` through its closing `}`);
  - keep `creator`, `monthly`, `headerAction`, `barAction`, `offered`, `shown`, `planPrices`, `paidOnly`, `cw2`, `lead`, `everyCard`, `support`, `card`;
  - the returned object drops `trialCredits: TRIAL.credits,`, `trialTests,`, `trialLine: …,` and `plans: cards,`.
- Update the doc comment above `buildPriceWords` to: `/** Every word on the landing that carries a price or a trial term, from \`src\` alone. No credits: the plans are sold in usage multiples (USAGE_MULTIPLE). */`
- `priceWords()` becomes:

```ts
/**
 * The live page's price words, from `@/lib/pricing`. OFFERED_PLANS is read off the module at run time: main does not
 * export it yet, and the page drops what is not offered by itself once billing (#589) merges.
 */
export function priceWords(): PriceWords {
  const mod = pricing as Record<string, unknown>;
  return buildPriceWords({
    TRIAL: pricing.TRIAL,
    PLANS: pricing.PLANS,
    OFFERED_PLANS: mod.OFFERED_PLANS as PricingSource["OFFERED_PLANS"],
  });
}
```

- In the `TEAM_SEATS_LIVE` comment (if kept), "a teammate's credits are read off their own subscription" → "a teammate's usage is read off their own subscription".

- [ ] **Step 3: Delete the words only the credit cards used**

In `src/components/marketing/attila/words.ts`, `WORDS.offer.plans` keeps only `per`, `prioritySupport` and `dedicatedSupport`. Delete `who`, `afterTrial`, `tested`, `unlimited`, `testedUpTo`, `credits`, `creditsADay`, `mixMonth`, `mixDay`, `mix`, `terms`, `includedTitle`, `plusTitle`, `everyPlan`, `moreTimes`, `moreTests`, `noLimitVs`, `noLimit`, `seats` and `yearly`, with their comments. If `WORDS.offer.cancel` is no longer read anywhere (`git grep -n "offer.cancel\|cancel }" -- src/components/marketing`), delete it too.

Run: `pnpm exec tsc --noEmit -p tsconfig.json; echo "tsc exit ${pipestatus[1]:-$?}"`
Expected: exit 0. An error naming one of the deleted keys means it still has a reader: put that one key back and say which file reads it in the task report.

- [ ] **Step 4: Run the landing tests and look at the page**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/components/marketing src/app/__tests__`
Expected: PASS.

Visual check (needs `.env.local` in the worktree; never read it): start `pnpm exec next dev -H 127.0.0.1 --port 3041`, open `http://localhost:3041/` at 393×852 (its own browser context) and at 1440×900, screenshot the offer, the questions and the top bar, and compare with the live attilalabs.com at the same widths: the words must be identical. Stop the dev server afterwards.

- [ ] **Step 5: Stage (commit only on the owner's word)**

```bash
git add src/components/marketing/attila
```

Commit message when allowed: `refactor(landing): price words without credits (phase 4)`.

---

### Task 6: `pricing.ts` keeps the action list and the plans, without a credit number

**Files:**
- Modify: `src/lib/pricing.ts`
- Modify (old look, unreachable in production while `NEXT_PUBLIC_NEW_LOOK` is on; compile fixes only): `src/components/landing/sections/pricing.tsx:1,22,141`, `src/components/marketing/pricing/pricing-teaser.tsx:27-28`
- Modify: `src/lib/billing/budgets.ts` (comment only), `src/lib/billing/__tests__/meter.test.ts` (if it reads a deleted export)
- Test: `src/lib/__tests__/pricing.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks except that no non-test code imports a credit export any more (Tasks 1–5).
- Produces: `export const BILLABLE_ACTIONS = ["score", "remix", "script", "predict", "simulate", "profile", "hooks", "ideas", "develop", "read", "react", "refine", "explore", "explore_scrape", "account", "discover"] as const;` and `export type BillableAction = (typeof BILLABLE_ACTIONS)[number];`. `Plan` has no `creditsPerMonth`; `TRIAL` has no `credits`. Deleted: `CREDIT_COSTS`, `creditCost`, `CREDITS_PER_READING`, `UNLIMITED_DAILY_CREDIT_CEILING`, `DEMO_CREDITS`, `ACTIVATION_CREDITS`, `creditsLabel`, `CreditBalance`, `creditsRemainingLabel`, `shownBalance`, `creditAllowance`, `creditAllowanceFor`.

- [ ] **Step 1: Write the failing tests**

In `src/lib/__tests__/pricing.test.ts`:
- The import keeps only what still exists: `BILLABLE_ACTIONS`, `DEMO_ACTION`, `DEMO_RUNS`, `ACTIVATION_ACTION`, `ACTIVATION_RUNS`, `PLANS`, `TRIAL`, `getPlan`, `isPaidPlanId`, `usageLabel`, `usageVsCreator`, `USAGE_MULTIPLE` (whichever of these the file already uses, plus `BILLABLE_ACTIONS`).
- Delete every case that asserts a credit number or credit label: `creditsPerMonth`, `CREDITS_PER_READING`, `TRIAL.credits`, `UNLIMITED_DAILY_CREDIT_CEILING`, `creditAllowance`, `creditAllowanceFor`, `creditsLabel`, `creditsRemainingLabel`, and the whole `describe("shownBalance: …")`.
- Replace the case asserting `plan.bullets[0]` contains "credits" with:

```ts
  it("every plan's first bullet is its usage, never credits", () => {
    for (const plan of PLANS) {
      expect(plan.bullets[0]).toBe(usageLabel(plan));
      expect(plan.bullets.join(" ")).not.toMatch(/credit|unlimited/i);
    }
  });
```

- Add:

```ts
describe("the billable actions (the ledger's `mode` values)", () => {
  it("lists every action a paid route records, once", () => {
    expect(new Set(BILLABLE_ACTIONS).size).toBe(BILLABLE_ACTIONS.length);
    expect(BILLABLE_ACTIONS).toEqual(
      expect.arrayContaining(["score", "remix", "hooks", "ideas", "script", "react", "explore", "explore_scrape", "account", "discover"]),
    );
  });
  it("the entitlements name billable actions", () => {
    expect(BILLABLE_ACTIONS).toContain(DEMO_ACTION);
    expect(BILLABLE_ACTIONS).toContain(ACTIVATION_ACTION);
  });
  it("no credit export is left", async () => {
    const mod = (await import("@/lib/pricing")) as Record<string, unknown>;
    for (const gone of ["CREDIT_COSTS", "creditCost", "CREDITS_PER_READING", "UNLIMITED_DAILY_CREDIT_CEILING", "DEMO_CREDITS", "ACTIVATION_CREDITS", "creditsLabel", "creditsRemainingLabel", "shownBalance", "creditAllowance", "creditAllowanceFor"]) {
      expect(mod, gone).not.toHaveProperty(gone);
    }
    expect(TRIAL).not.toHaveProperty("credits");
    for (const plan of PLANS) expect(plan).not.toHaveProperty("creditsPerMonth");
  });
});
```

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/__tests__/pricing.test.ts`
Expected: FAIL — `BILLABLE_ACTIONS` is undefined and the credit exports exist.

- [ ] **Step 2: Rewrite the credit parts of `pricing.ts`**

In `src/lib/pricing.ts`:
- Module header (lines 1–30): replace the paragraphs about credits ("…the meter is CREDITS. One pool per plan …", the plan list with credit counts, "WHY CREDITS …") with:

```ts
 * THE PLANS AND WHAT THEY SELL — client-safe (it ships in the bundle). Three plans, every one starting with the
 * $1 / 3-day trial: Creator $49, Pro $99, Studio $499 a month. They are sold in USAGE: Creator's weekly usage, Pro
 * 5× and Studio 20× it (USAGE_MULTIPLE). The budgets behind those multiples are dollars and live server-side only
 * (lib/billing/budgets.ts); a user sees a percentage, never dollars or credits (spec
 * docs/superpowers/specs/2026-12-08-usage-meter-design.md). Credits were the meter until phase 4 of that spec.
```

  (keep any later header lines that are not about credits).
- Replace the `CREDIT_COSTS` block (its doc comment "THE PRICE LIST — …" and the object) with the action list. Keep, as comments on the list, the per-action notes that say WHAT the action is and when it was found unmetered (the `react`, `account` and `discover` histories); drop every number and every sentence about a price:

```ts
/**
 * THE BILLABLE ACTIONS — the ledger's `mode` values (reading_events.mode): one per action a paid route gates and
 * records on delivery. Not a price list any more: what an action cost is measured in dollars (usage_costs) and drawn
 * from the user's weekly budget (lib/billing/meter.ts).
 *
 *   score          a full Reading — score mode on /api/analyze
 *   remix          a remix decode — /api/analyze mode=remix and /api/tools/remix/run
 *   script         one generated script
 *   predict        a Predict verb run
 *   simulate       a Simulate verb run
 *   profile        a Profile read (evidence → profile)
 *   hooks          a hooks pack
 *   ideas          an ideas pack
 *   develop        develop-this-idea (anchored hooks run)
 *   read           a concept Read against the selected audience
 *   react          a room reaction (/api/tools/react): its own key so the ledger tells it from `read`; free until
 *                  2026-07-28
 *   refine         a scoped card refine
 *   explore        explore from the cached corpus
 *   explore_scrape explore that triggers a LIVE outlier scrape (Apify spend)
 *   account        a Read on the creator's own account (/api/account-read): two Apify runs, no model call; it ran
 *                  unmetered until 2026-07-29
 *   discover       a Discover pull (POST /api/discover) on a cache miss: one Apify scrape; ran unmetered until
 *                  2026-08-02. Cache hits stay free and ungated.
 */
export const BILLABLE_ACTIONS = [
  "score",
  "remix",
  "script",
  "predict",
  "simulate",
  "profile",
  "hooks",
  "ideas",
  "develop",
  "read",
  "react",
  "refine",
  "explore",
  "explore_scrape",
  "account",
  "discover",
] as const;

export type BillableAction = (typeof BILLABLE_ACTIONS)[number];
```

- Delete `creditCost`, `CREDITS_PER_READING` and `UNLIMITED_DAILY_CREDIT_CEILING` with their comments.
- `DEMO_ACTION` / `DEMO_RUNS`: delete `DEMO_CREDITS` and its comment ("The demo's credit-equivalent — …"). In the DEMO note above, replace the sentences about the old 10-credit wallet with: "It is an ENTITLEMENT, counted in delivered runs (quota.ts `demoVerdict`), never a balance."
- `ACTIVATION_ACTION` / `ACTIVATION_RUNS`: delete `ACTIVATION_CREDITS` and its comment. In the activation note, delete the sentences comparing it with "two Apify scrapes at 5 credits" and "a credit-shaped check lets any other 1-credit action consume the…" and keep the reasoning about an entitlement keyed on calibration.
- `TRIAL`: delete the `credits: 50,` member and its "THE TRIAL POOL" doc comment. Add to `microcopy`'s comment nothing; keep `price`, `days`, `badge`, `microcopy`.
- `Plan`: delete `creditsPerMonth` and its doc comment ("THE METER. Credits per billing month …"). The `bullets` comment becomes `/** 3–4 bullets. The first is always the plan's usage (usageLabel): that is what they're buying. */`.
- `PLANS`: delete each `creditsPerMonth:` line, and replace each first bullet:
  - Creator: `"500 credits a month — about 50 full Readings"` → `"1× usage"`
  - Pro: `"1,500 credits a month — about 150 full Readings"` → `"5× more usage than Creator"`
  - Studio: `"Unlimited credits (fair use)"` → `"20× more usage than Creator"`
- Delete `creditsLabel`, `CreditBalance`, `creditsRemainingLabel`, `shownBalance`, `creditAllowance`, `creditAllowanceFor` with their comments.

In `src/lib/billing/budgets.ts`, nothing changes but the reference in its comment to "the plan cards sell 1×/5×/20×" if it names credits (leave it otherwise).

In the old-look files (compile fixes; their static copy otherwise stays as it is until the old look is deleted):
- `src/components/landing/sections/pricing.tsx`: import `usageLabel` instead of `creditsLabel`; `{creditsLabel(plan)}` → `{usageLabel(plan)}`; the trial bullet `` `${TRIAL.credits} credits — enough for 5 full video reads` `` → `"Every skill, on your own videos"`.
- `src/components/marketing/pricing/pricing-teaser.tsx:27-28`: `Every plan starts at {TRIAL.price} for {TRIAL.days} days — {TRIAL.credits}{" "}credits to judge it…` → `Every plan starts at {TRIAL.price} for {TRIAL.days} days, to judge it…` keeping the rest of that sentence as it is.

Run: `pnpm exec tsc --noEmit -p tsconfig.json; echo "tsc exit ${pipestatus[1]:-$?}"`
Expected: exit 0. Remaining errors are imports of deleted names: in non-test code that means a reader Tasks 1–5 missed (fix it the way those tasks did and name it in the report); in a test, delete the credit assertion or the import.

- [ ] **Step 3: Run the suites that read pricing**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/__tests__/pricing.test.ts src/lib/billing src/components/marketing src/components/landing src/components/offer src/components/settings-next`
Expected: PASS. A failure in an old-look test (`src/components/landing`, `src/components/marketing/pricing`, `src/components/offer`) that asserts a credit count is asserting the deleted meter: change it to the new words or delete the assertion.

- [ ] **Step 4: Stage (commit only on the owner's word)**

```bash
git add -A src/lib src/components
```

Commit message when allowed: `refactor(pricing): the action list and the plans, without credits (phase 4)`.

---

### Task 7: Whole-branch checks, the local live check, the record, and the release steps

**Files:**
- Modify: `docs/superpowers/specs/2026-12-08-usage-meter-design.md` (add §12)
- No code.

- [ ] **Step 1: Nothing that runs still says "credit" where it means the meter**

Run:

```bash
git grep -n -E "BILLING_METER|billingMeter|CREDIT_COSTS|creditCost|creditsPerMonth|TRIAL\.credits|UNLIMITED_DAILY_CREDIT_CEILING|creditsRemainingLabel|creditsLabel|shownBalance|creditAllowance|CreditUsage|creditUsage|isMeterUsage|countCreditsSince|credits_used_since|fair_use" -- src ':!*__tests__*' ':!*.test.*'
```

Expected: no output, except `src/lib/billing/meter.test`-style mentions in comments that explain history (allowed only in comments; fix any code hit). Then list the remaining user-visible strings with "credit" in reachable code:

```bash
git grep -n -i -E "\"[^\"]*credits?[^\"]*\"|'[^']*credits?[^']*'|\`[^\`]*credits?[^\`]*\`|>[^<]*credits?[^<]*<" -- src ':!*__tests__*' ':!*.test.*'
```

Expected: hits only in old-look files that production never renders (`src/components/landing/**`, `src/components/offer/**`, `src/components/marketing/{faq,pricing,cta}/**`, `src/app/(app)/feed/discover/discover-client.tsx`, `src/components/discover/discover-hub.tsx`), in the D meaning (licence credit, "credit card", `CreditCard` icon, earn's "credited", `credit-wall` / `credit_quota_exceeded` identifiers), and the two dev notes in `src/app/(app)/dev/cards/page.tsx` (~1740 and ~1846). Change those two dev notes to say "usage" instead of credits (the /dev pages are open in production). List the old-look hits in the task report; they go when the old look is deleted.

- [ ] **Step 2: Type-check, lint, the whole suite, the production build**

Run, one at a time (never two suites at once):

```bash
pnpm exec tsc --noEmit -p tsconfig.json; echo "tsc exit ${pipestatus[1]:-$?}"
pnpm exec eslint src --max-warnings=0; echo "eslint exit ${pipestatus[1]:-$?}"
NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run --testTimeout 30000; echo "vitest exit ${pipestatus[1]:-$?}"
pnpm build; echo "build exit ${pipestatus[1]:-$?}"
```

Expected: all four exit 0. If the full suite fails, re-run each failing file alone with `--testTimeout 30000` before calling it red; a file that fails alone is a real failure: fix it or report it with its output. If the repo's lint script is not `eslint src`, use `pnpm lint` and say so.

- [ ] **Step 3: The live check, locally, against the real database (needs `.env.local` in the worktree; never read it)**

Start: `pnpm exec next dev -H 127.0.0.1 --port 3041` (in the same command as the checks, or stopped right after them). Sign in as the e2e account (`e2e-test@virtuna.local`, password in the 2026-08 handoff docs and `scripts/mint-auth-state.mjs`) at `http://localhost:3041/login` ("Sign in with a password instead"). Local reads and writes `local` rows only (spec D2).

1. `GET http://localhost:3041/api/subscription` (signed in): `usage` is exactly `{ percentUsed: 100, resetsAt: null, enforced: <true if .env.local enforces>, inTrial: false }` with **no `BILLING_METER` set anywhere**.
2. Read e2e's `local` spend this week first (Supabase MCP `execute_sql`, read-only): `select public.usage_usd_since(<e2e id>, '<this Monday>T00:00:00Z', 'local')`. Restart the dev server with `BILLING_ENFORCE_QUOTA=true USAGE_BUDGET_OVERRIDE_USD=<that spend + 0.05> pnpm exec next dev -H 127.0.0.1 --port 3041` (the override replaces every budget off production, `free` included). Run one Hooks pack on /home: it answers, and writes `local` rows in `usage_costs` plus one `reading_events` row with `credits = 0`. Check: `select mode, credits, billed from reading_events where user_id = <e2e id> order by created_at desc limit 3` and `select action, env, delivered, usd from usage_costs where env = 'local' order by created_at desc limit 5`.
3. Send plain chat turns until the wall opens (at most two or three at ~2¢ each). The wall opens with "You've hit this week's limit" (e2e has no plan, so the no-plan title "You don't have a plan yet" with "Start for $1" is also right), the 402 body has `percentUsed: 100` and no `used` / `limit` / `cost`, the typed text stays in the field, and nothing is saved for the refused turn.
4. Screenshot /settings and the wall at 393×852 (its own mobile browser context) and 1440×900; no console errors but the expected 402.
5. Stop the dev server (`lsof -nP -iTCP:3041 -sTCP:LISTEN`, kill that pid only).

Report every result, with the numbers read. Any step not run is said as not run.

- [ ] **Step 4: Record what was built in the spec**

Append to `docs/superpowers/specs/2026-12-08-usage-meter-design.md`:

```markdown
## 12. Phase 4 as built (2026-12-10)

Plan: `docs/superpowers/plans/2026-12-10-usage-meter-phase-4.md`. The weekly dollar meter is the only meter;
`BILLING_METER` is read nowhere (an env value left in Vercel is ignored).

- **Server:** `QuotaVerdict` is one shape (`percentUsed`, `resetsAt`, no `meter` / `periodStart` / credit fields);
  `checkCreditQuota` / `getCreditQuotaVerdict` / `creditGate` / `quotaRefusalBody` lost their `cost` parameters;
  the credit sums, the billing-period anchor and the fair-use day are deleted; `chatGate` gates every signed-in turn.
- **Ledger:** `reading_events` still gets one row per delivered action (the entitlements count them), with
  `credits = 0` (the column is `NOT NULL DEFAULT 10`). The column and `credits_used_since` are left in the database,
  unused; dropping them is a later step on the owner's word.
- **Client:** one `usage` shape, one 402 shape (no `used` / `limit` / `cost`, no `fair_use`); the wall, Settings and
  the old-look billing section speak usage only; no skill shows a price.
- **Pricing:** `BILLABLE_ACTIONS` replaces `CREDIT_COSTS`; plans carry no credit count; their first bullet is
  `usageLabel`. The landing's price words no longer build the unused credit cards.
- **Legacy analysis chat** (`/api/analyze/[id]/chat`) is gated and metered like every chat turn (§10's open item).
- **Not done here:** the old look's static copy that still names credits (unreachable in production while
  `NEXT_PUBLIC_NEW_LOOK` is on) goes with the old look; renaming the `credit*` identifiers is not planned.
- **Off production:** previews and local dev now meter in dollars too (they counted credits while the flag was
  unset). A preview or local account with no plan is walled on chat when enforcement is on; use
  `USAGE_BUDGET_OVERRIDE_USD` (ignored in production) for a test budget.
```

Stage it with the branch's other changes.

- [ ] **Step 5: Release steps (each needs the owner's word, in this order)**

1. **Commit and push** this branch (`git -c core.hooksPath=/dev/null commit` per task if he wants commits without a push; the push opens the way to a PR). Re-check `git rev-list --count HEAD..origin/main` and merge main in if it moved; re-run Task 7 Step 2 after any merge.
2. **Open the PR** with the spec §12 summary, the checks' outputs and the local live check's numbers.
3. **Merge = production deploy** (~4 min). Nothing needs to change in Vercel first: production already runs the dollar meter, and the new code reads no flag.
4. **Live probe after the deploy** (signed in as e2e, as on 2026-12-09/10): `/api/subscription` usage is the four fields; then the paid row and the wall, as on 2026-12-10: a temporary `starter` row on e2e with no Whop membership id (the 06:00 UTC `sync-whop` cron reads only rows with one), `/settings` shows "This week · Resets Monday 1:00 AM · N% used"; a temporary delivered `usage_costs` row of $1.75 for e2e (env `production`) brings the 402 wall; then delete both rows and re-probe (`free`, 100%, null). One new `reading_events` row from a real delivered action shows `credits = 0`.
5. **Clean up Vercel:** delete `BILLING_METER` from the `maven` project's production env (nothing reads it). No redeploy needed for that.
6. **Later, separately:** dropping `reading_events.credits` and `public.credits_used_since` (SQL editor, not `supabase db push`), once he says so.

---

## Self-review notes (for the executor)

- Spec §6 phase 4: `CREDIT_COSTS` semantics → Task 6; `UNLIMITED_DAILY_CREDIT_CEILING` → Tasks 1 and 6; the `BILLING_METER` flag → Task 1; the credit paths in `quota.ts` → Task 1; `reading_events` writes kept → Task 2. §10's open item (`/api/analyze/[id]/chat`) → Task 4. §11's "legacy flag-off screens and the credit meter's own sentences" → Tasks 1 (sentences), 3 (old-look billing section, composer), 6 (old-look landing compile fixes); their static copy is left, listed in Task 7.
- Order matters: Task 1 changes the server types while the client's stay; Task 3 changes the client's; Task 6 deletes the credit exports last, after Tasks 1–5 removed every non-test reader. Each task ends with `tsc` at exit 0.
- The `cost` parameter is removed everywhere in one task (1), so no call passes a number into a `trial` slot: `tsc` catches every positional call left behind (a `number` where a `TrialWindow` or a `Date` is expected).


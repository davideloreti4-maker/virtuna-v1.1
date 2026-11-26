# Billing: $1 / 7-day trial, annual plan, one membership — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The app sells $1 for 7 days (100 credits), a Creator annual plan at $399 paid at once, never Studio, and never a second membership; every word follows.

**Architecture:** One source (`src/lib/pricing.ts`: `TRIAL`, `OFFERED_PLANS`, `ANNUAL`) feeds the Whop mapping (`src/lib/whop/config.ts`), the checkout route, the subscription read and every screen. The webhook and quota already read `TRIAL`, so the trial window and cap follow without logic changes.

**Tech Stack:** Next.js 15, TypeScript, Supabase, Whop API, Vitest + Testing Library.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-11-26-billing-trial-annual-design.md` — binding for every value and word. Read sections 1–6 before any task.
- Values: trial `$1`, `7` days, `100` credits; annual `$399` a year (`$33 a month`, `32%` off), Creator (`starter`) only, no trial; Studio (`studio`) never offered, still a valid tier.
- Env var for the annual plan: `WHOP_ANNUAL_PLAN_ID_STARTER` (read in `src/lib/whop/config.ts` only).
- Flag off renders as before except for words that state the trial (7 days / 100 credits) and Studio leaving price lists.
- Tests: mocks only at boundaries (Supabase clients, `fetch`, env, the flag module); never the unit under test. The repository is public: no real ids, emails or keys.
- Run tests with `NODE_OPTIONS=--no-experimental-webstorage pnpm exec vitest run <paths> --testTimeout 30000`; then `pnpm exec tsc --noEmit` and eslint on touched files. Never the whole suite or a build inside a task.
- Commits: `git -c core.hooksPath=/dev/null commit` (the hook pushes), message `type(scope): description` + the session's two attribution lines. Never push.

## File Structure

| File | Task |
|---|---|
| `src/lib/pricing.ts` (TRIAL, `offered`, `OFFERED_PLANS`, `ANNUAL`, `BillingCycle`) | 1 |
| `src/lib/whop/config.ts` (annual ids, `resolveWhopPlanId` billing, `mapWhopProductToTier`, `billingCycleOf`) | 1 |
| `src/app/api/whop/checkout/route.ts` (billing, studio refused, 409 `plan_running`) | 1 |
| `src/app/api/subscription/route.ts`, `src/hooks/use-subscription.ts` (`billing`, `trialAvailable`) | 1 |
| `src/lib/billing/credit-gate.ts` (402 words from `TRIAL`), webhook/quota comments | 1 |
| `src/lib/settings/plan-view.ts`, `src/components/settings-next/*` (annual line, cancel row, plans sheet, billing to checkout) | 2 |
| `src/components/app/checkout-modal.tsx` (passes `billing`), `src/components/app/settings/billing-section.tsx`, `src/components/app/reading-limit-dialog.tsx` (OFFERED_PLANS, no "Switch to" while running) | 2 |
| public copy: `src/app/(marketing)/pricing/*`, `src/components/marketing/**`, `src/components/landing/**`, `src/components/offer/**`, `src/app/(landing)/**`, `src/components/onboarding/sealed-wall-cta.tsx` (trial facts, Studio out of price lists) + a guard test | 3 |

---

### Task 1: The billing core

**Interfaces (produces):**

```ts
// src/lib/pricing.ts
export const TRIAL: { price: "$1"; days: 7; credits: 100; badge: "$1 for 7 days"; microcopy: "$1 for 7 days · 100 credits, then the plan price — cancel anytime" };
export interface Plan { /* existing fields */ offered: boolean }
export const OFFERED_PLANS: readonly Plan[]; // Creator, Pro
export type BillingCycle = "monthly" | "annual";
export const ANNUAL: { planId: "starter"; price: "$399"; priceSuffix: "/yr"; yearlyPriceUsd: 399; perMonth: "$33"; saving: "32%"; label: "$399 a year" };

// src/lib/whop/config.ts
export const WHOP_ANNUAL_PLAN_IDS: Partial<Record<PaidPlanId, string | undefined>>; // { starter: env.WHOP_ANNUAL_PLAN_ID_STARTER }
export function resolveWhopPlanId(planId: PaidPlanId, opts?: { trial?: boolean; billing?: BillingCycle }): string | undefined;
export function billingCycleOf(productId: string | null | undefined): BillingCycle;
// mapWhopProductToTier(annualId) === "starter"

// POST /api/whop/checkout body: { planId, trial?, billing?: BillingCycle (default "monthly"), funnel? }
//   400 { error: "plan_not_offered" } for studio; 400 { error: "annual_unavailable" } for annual on a plan without one
//   409 { error: "plan_running" } when the caller's row has whop_membership_id and status "active" | "past_due"
//   200 adds { billing }
// GET /api/subscription adds { billing: BillingCycle, trialAvailable: boolean }
// useSubscription().data adds billing ("monthly" default) and trialAvailable (false default)
```

Rules: spec sections 2, 3, 4, 5, 6 (first bullet). `trialAvailable = tier === "free" && !trialUsed && !isTrial`. In the checkout, the `plan_running` check runs before any Whop call, after auth and body validation; read the row with the service client by the caller's `user_id` (find how the route reads `user_subscriptions` today and reuse it). The 402 sentences in `credit-gate.ts` must interpolate `TRIAL.price`, `TRIAL.days`, `TRIAL.credits` (e.g. "$1 unlocks the whole platform for 7 days — every skill, 100 credits."). Update comments in pricing.ts, whop config, webhook and quota that state 3 days / 50 credits / 5 Readings.

- [ ] Step 1: tests first — `src/lib/__tests__/pricing*.test.ts` (find the existing pricing tests; extend): TRIAL values, `OFFERED_PLANS` ids `["starter","pro"]`, `ANNUAL`. `src/lib/whop/__tests__/config*.test.ts`: `resolveWhopPlanId` with each option and unset env, `mapWhopProductToTier`/`billingCycleOf` for the annual id (stub env with `vi.stubEnv` + module reload). Checkout route test: studio 400, annual on pro 400, annual on starter resolves the annual id and ignores `trial`, 409 for active and past_due rows (and no fetch to Whop), passes for cancelled/expired/no row, `billing` in the response. Subscription route test: `billing` and `trialAvailable` for no row, trial row, annual row. `credit-gate` words. Run; expect failures.
- [ ] Step 2: implement; run all touched tests plus existing tests of `src/lib/billing`, `src/app/api/webhooks/whop`, `src/app/api/whop`, `src/app/api/subscription`, `src/hooks`; fix any test that pinned 3 days / 50 credits to the new values (they are spec changes, not regressions). tsc, eslint. Commit `feat(billing): the $1 / 7-day trial, a Creator annual plan, one membership at a time`.

---

### Task 1b: `trial_required` for a signed-in user without a trial or plan

**Files:** `src/lib/billing/quota.ts`, `src/lib/billing/credit-gate.ts` (sentence), their tests.
**Interfaces:** the 402 body's `reason` becomes `"trial_required"` for a signed-in (not anonymous) user with `tier === "free"` and not in a trial, after the activation entitlement is checked; `used: 0`, `limit: 0`; sentence from `TRIAL`. Spec 6a.

- [ ] Tests first in the quota and credit-gate tests: signed-in free user, any paid action → `trial_required`; the activation pack still allowed once; a trial user and a paid user unchanged; an anonymous visitor unchanged (demo / trial_required as today); a user with trial used and no plan → `trial_required`. Run, expect failures; implement; run `src/lib/billing` and the credit-gate route tests; tsc; eslint. Commit `feat(billing): a user without a trial is asked for one, on every paid action`.

---

### Task 2: The app's billing words and offers

**Interfaces:**
- Consumes (Task 1): `TRIAL`, `OFFERED_PLANS`, `ANNUAL`, `BillingCycle`; `useSubscription().data.billing` and `.trialAvailable`; checkout body `billing`; 409 `plan_running`.
- Produces: `SettingsScreenProps.onStartPlan(planId: PaidPlanId, trial: boolean, billing: BillingCycle): void`; `CheckoutModal` prop `billing?: BillingCycle` sent in its request.

What (spec 6, Settings and Legacy bullets):
- `plan-view.ts`: `SubscriptionInput` gains `billing: BillingCycle`; annual → `price` = `ANNUAL.label` ("$399 a year"). Tests.
- Settings plan card: the "Cancel your plan" row (spec words exactly) for states renews / pastDue / trial; not for cancelled or none. Plans sheet: Creator, Creator yearly, Pro (from `OFFERED_PLANS` + `ANNUAL`); button and line per spec; picking yearly → `onStartPlan("starter", false, "annual")`. Container passes `billing` into `CheckoutModal`; a 409 `plan_running` from the checkout shows the modal's error text "You already have a plan. Change it on Whop." (put the words in `settings-words.ts` and the modal's own words; keep the modal flag-neutral).
- Legacy Billing tab: plans from `OFFERED_PLANS`; no "Switch to …" buttons while `tier !== "free"` and the plan runs (show nothing in their place); words from `TRIAL`. Legacy wall dialog: `nextPlanUp` over `OFFERED_PLANS` (Studio never). Keep flag-off rendering otherwise unchanged.
- Tests for each (existing tests that assert Studio cards or "3 days" words are updated to the spec).

- [ ] Step 1: tests first; run, expect failures. Step 2: implement; run `src/lib/settings`, `src/components/settings-next`, `src/app/(app)/settings`, `src/app/(app)/dev/settings`, `src/components/app` tests; tsc; eslint. Commit `feat(billing): plans, annual and cancel in the app's words`.

---

### Task 3: Public copy

**Interfaces:** consumes `TRIAL`, `OFFERED_PLANS`, `ANNUAL` (Task 1).

What (spec 6, last bullet): in the listed public files, every sentence that states the trial says 7 days / 100 credits (prefer reading `TRIAL`; where copy is hand-written prose keep its wording and change only the facts: "3 days" → "7 days", "three days" → "seven days", "50 credits" → "100 credits", "5 full Readings" → "10 full Readings"). Studio leaves every price list and comparison table (cards, rows, "5 seats", "API access" rows become two columns). `TRIAL_MICROCOPY` in `src/components/landing/cta.tsx` reads `TRIAL.microcopy`. Do not rewrite anything else (the funnel part owns the landing's words).

Guard test `src/app/__tests__/trial-words.test.ts`: reads every `.ts`/`.tsx` under `src` (not tests, not `src/app/(app)/dev`) and fails on `/\b3[- ]day|three days|50 credits|50-credit|5 full Readings/i` in lines that mention trial, $1 or credits — list each hit with file:line.

- [ ] Step 1: write the guard test; run (it lists today's hits). Step 2: change the copy and the price lists; update the pricing page's tests; run the guard, `src/app/(marketing)`, `src/components/marketing`, `src/components/landing`, `src/components/offer`, `src/app/(landing)` tests; tsc; eslint. Commit `feat(billing): the public pages say $1 for 7 days and drop Studio`.

---

### After the tasks (controller)

Final review (opus); whole suite; both builds; flag-off comparison (expected differences: trial words only); a browser look at `/pricing`, Settings plans sheet, the legacy wall; the owner's Whop dashboard changes before or with the deploy.

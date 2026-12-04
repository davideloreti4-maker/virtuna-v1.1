# Billing: the $1 / 7-day trial, the annual plan, one membership (design)

Date 2026-11-26. Billing only: the paywall screen and `openPaywall({ reason, context })` belong to the
funnel part (another session's plan, landing → onboarding → paywall). This part gives that paywall what
it sells and the server rules behind it.

## 1. Rulings

Owner, 2026-11-26 (this session and relayed by the funnel session):
1. Trial: **$1 for 7 days**, card at the start (a Whop trial plan that renews into the monthly plan),
   **100 credits** (the 16 Nov ruling's pool). No platform access without a trial or a plan (the gate on
   screens is the funnel part's; the server already refuses every paid action without one).
2. **Studio is hidden**: not offered anywhere. Existing Studio memberships keep working.
3. **Annual = Creator only, $399 a year**, offered next to $49 a month. **Paid at once, no $1 trial.**
4. When the 100 trial credits run out before day 7: **no second checkout**; the plan starts on its date.
5. Any connected account counts for the trial (no posting check) — the funnel part's gate.
6. The day-5 reminder email is not in this part (no mail sender exists; needs his provider and domain).
7. A German-law cancel path: a clearly named "Cancel your plan" link on the Settings plan card.

## 2. Pricing (`src/lib/pricing.ts`)

- `TRIAL`: `price "$1"`, `days 7`, `credits 100`, `badge "$1 for 7 days"`, `microcopy "$1 for 7 days ·
  100 credits, then the plan price — cancel anytime"`. Comments updated (no "3-day", "50 credits", "5
  Readings" left in the file).
- `Plan` gains `offered: boolean`: Creator and Pro `true`, Studio `false`. `OFFERED_PLANS` =
  `PLANS.filter(p => p.offered)`. Every place that lists plans to buy reads `OFFERED_PLANS` (2.1).
- `ANNUAL` (new, Creator only): `{ planId: "starter", price: "$399", priceSuffix: "/yr", yearlyPriceUsd:
  399, perMonth: "$33", saving: "32%", label: "$399 a year" }`. Credits on annual: the same 500 a month
  (the allowance resets monthly from the membership's day, as today).
- `BillingCycle = "monthly" | "annual"`.

### 2.1 Where plans are offered

`OFFERED_PLANS` replaces `PLANS` in: the public `/pricing` page cards and its comparison table (Studio
column gone), the legacy Billing tab's plans card, the legacy wall dialog's "next plan up" (`nextPlanUp`
never returns Studio), the new Settings "Choose a plan" sheet. Studio stays in `PLANS` (tier names,
existing subscribers' plan card, quotas).

## 3. Whop

- `src/lib/whop/config.ts`: `WHOP_ANNUAL_PLAN_IDS: { starter: process.env.WHOP_ANNUAL_PLAN_ID_STARTER }`.
  `resolveWhopPlanId(planId, { trial?, billing? })`: `billing: "annual"` → the annual id (no trial; an unset
  id → undefined = checkout unavailable); else as today. `mapWhopProductToTier` maps the annual id to
  `starter`. `billingCycleOf(productId): BillingCycle` (annual id → "annual", else "monthly").
  `isTrialPlanId` unchanged (the annual plan is never a trial).
- The owner sets in Whop's dashboard (not code): the three trial plans to **7 days at $1**, and a new
  **Creator annual plan at $399 / year**; then the env var `WHOP_ANNUAL_PLAN_ID_STARTER` on Vercel.
  Until the trial plans are changed in Whop, a trial bought there still lasts Whop's 3 days while Maven's
  window says 7: **the owner must change Whop first, or on the same day as the deploy.**

### 3.1 The webhook (`src/app/api/webhooks/whop/route.ts`)

The trial window already reads `TRIAL.days` and the cap `TRIAL.credits`: no logic change. Its comments are
updated (7 days, 100 credits). The annual plan is a full-price plan (no window). Nothing else.

## 4. Checkout (`POST /api/whop/checkout`)

Body `{ planId, trial?, billing?: "monthly" | "annual", funnel? }` (zod; `billing` defaults to "monthly").
- `billing: "annual"` only for `planId "starter"` (else 400 `{ error: "annual_unavailable" }`); `trial` is
  ignored for annual.
- `planId "studio"` is refused (400 `{ error: "plan_not_offered" }`): Studio is not sold.
- **One membership at a time:** when the caller's `user_subscriptions` row has a `whop_membership_id`
  and its stored state is running (`status` "active" or "past_due") → 409 `{ error: "plan_running" }`,
  no checkout configuration is made. (This ends today's double billing from "Switch to …". A running plan
  is changed on Whop.) A stored "cancelled"/"expired" row may buy again.
- Response adds `billing`. Everything else as today (trial dropped when used, affiliate code, redirect).

## 5. What the app reads (`GET /api/subscription`)

Adds `billing: BillingCycle` (from the row's `whop_product_id` via `billingCycleOf`; "monthly" with no row)
and `trialAvailable: boolean` (= `tier === "free" && !trialUsed && !isTrial`). Nothing removed.
`useSubscription` maps both (defaults "monthly", false).

## 6. Words

- Server 402 sentences (`src/lib/billing/credit-gate.ts`): built from `TRIAL` (price, days, credits), never
  literal "3 days" / "50 credits".
- Settings (new look, `src/lib/settings/plan-view.ts` + `src/components/settings-next/`):
  - the plan view carries the cycle: annual → price `"$399 a year"`; the line "$399 a year · renews 14 Nov".
  - trial line from `TRIAL` ("$1 for 7 days. Becomes Creator, $49 a month, on … unless you cancel.").
  - a new row on the plan card, after "Manage on Whop", for any running paid plan or trial: **"Cancel your
    plan"**, line "On Whop, in two taps", link `https://whop.com/hub/memberships` (new tab, accessible
    name "Cancel your plan, opens Whop in a new tab"). Hidden for "cancelled" (nothing to cancel) and no plan.
  - "Choose a plan" sheet: Creator, then **Creator yearly $399** ("$33 a month, billed yearly"), then Pro;
    Studio gone. Creator monthly with the trial available: "Start Creator for $1"; yearly: "Start Creator ·
    $399 a year"; the line under it from `TRIAL` / "Billed yearly by Whop. Cancel any time." Picking yearly
    calls `onStartPlan("starter", false, "annual")`; the container passes `billing` to the checkout.
- Legacy (flag off) Billing tab and wall dialog: Studio not offered; "Switch to …" buttons removed while a
  plan runs (they double-bill); words come from `TRIAL`.
- Public pages (`(marketing)`, `(landing)`, `components/offer`, `components/landing`,
  `components/marketing`): every hand-written "3 days" / "three days" / "50 credits" / "5 Readings" that
  states the trial becomes 7 days / 100 credits (or reads `TRIAL`); Studio removed from price lists. Copy
  is otherwise untouched (the funnel part owns the landing's words).

## 6a. The refusal a paywall catches (owner, 2026-11-26, relayed by the funnel session)

The paywall sits in the platform on the first action: a signed-in user with no trial and no plan may load
the app read-only; every paid action is refused with **402 reason `trial_required`**, which the funnel's
`openPaywall({ reason: "trial_required", context })` catches. Today such a user gets reason `allowance`
(a zero balance), and only an anonymous visitor gets `trial_required`. In `getCreditQuotaVerdict`
(`src/lib/billing/quota.ts`): a signed-in user with `tier === "free"` and not in a trial, after the
activation check, is refused with `reason: "trial_required"`, `used: 0`, `limit: 0`, whatever the action
costs; the 402 sentence is the trial's ("$1 unlocks the whole platform for 7 days — every skill, 100
credits."). A user whose trial ended (trial used, no plan) gets the same reason — the paywall then offers
the plans, not the trial (`trialAvailable` false). Enforcement stays as it is (`BILLING_ENFORCE_QUOTA`).

Not changed here (the funnel part's call): routes with no credit check (open chat, channel ingest,
audience calibration) stay ungated on the server; the one free ideas pack after calibration (`ACTIVATION_*`)
and the anonymous demo stay.

## 7. Not in this part

The paywall screen and `openPaywall`; the screen-level access gate; the onboarding; the day-5 email; the
demo and activation allowances (`DEMO_*`, `ACTIVATION_*` in pricing.ts) — the funnel part decides whether
they stay; Pro annual; the Whop dashboard changes (the owner's).

## 8. Done when

- Unit tests: `TRIAL` values; `OFFERED_PLANS`; `resolveWhopPlanId` with `billing`; `mapWhopProductToTier`
  and `billingCycleOf` for the annual id; the checkout's 400s, 409 `plan_running` (active, past_due) and
  its pass for cancelled/expired; the subscription route's `billing` and `trialAvailable`; the 402 words;
  the Settings plan card's annual line, cancel row and sheet.
- No "3 days", "3-day", "50 credits" stating the trial left in `src` (a test greps the public copy files).
- Flag off: the accepted baseline comparison changes only where trial words changed (listed).
- Types, the whole suite, lint, both production builds.

# Weekly usage meter: credits become a hidden dollar budget

**Owner decision, 2026-12-08.** The credit price list goes. Each plan gets a hidden **dollar budget per
week**, drawn down by what each action really costs us (Qwen tokens and Apify runs). Users never see
dollars or credits, only a Claude-style row: **"This week · Resets Monday 1:00 AM · 74% used"**. Our
margin is fixed by the budget, whatever the models cost. Option A of three: a test count ("≈ N tests
left") was set aside for now and can be added later as a pure UI change (§8).

## 1. Budgets (owner-locked 2026-12-08)

| Stage | Price | Budget | Resets | Most it can cost us |
|---|---|---|---|---|
| Trial | $1 / 3 days | **$0.75**, one pool for the whole trial | never | 75% of the $1 |
| Creator (`starter`) | $49/mo | **$1.75 / week** (~$7.60/mo), 1× | weekly | ~15% of price |
| Pro (`pro`) | $99/mo | **$8.75 / week** (~$38/mo), 5× Creator | weekly | ~38% |
| Studio (`studio`) | $499/mo | **$35 / week** (~$150/mo), 20× Creator | weekly | ~30% |

**Reset 2026-12-08 (phase 3):** first locked at $2.50 / $7 / $35 (1 : 2.8 : 14). The plan cards sell 1× / 5× / 20×
(owner ruling on #707), so the budgets now keep that ratio, anchored on Studio's $35. `USAGE_MULTIPLE` in
`src/lib/pricing.ts` is the one source of the multiples; a test in `meter.test.ts` holds the budgets to it.
| Lapsed / never paid (`free`) | — | **$0** | — | — |

"Most it can cost us" is a user who spends every cent, every week, before payment fees. Most users
spend a fraction, so real costs run well below. The numbers are a **starting point**: phase 1 (§6)
records a week of real costs and the owner re-checks them before enforcement switches over.

**Studio stops being "unlimited".** Its weekly budget replaces the 300-credit daily fair-use
ceiling (`UNLIMITED_DAILY_CREDIT_CEILING`).

**The budgets are server-only.** They live in a new `src/lib/billing/budgets.ts` with
`import "server-only"`, never in `src/lib/pricing.ts`, which client components import. A dollar figure
in the client bundle would be readable by anyone who opens the JS.

### What a dollar buys (grounds the numbers above)

| Action | Cost per use | How we know |
|---|---|---|
| Video test (full Reading) | ~1.3¢ average, 4¢ max | measured, `analysis_results.cost_cents`, 32 runs Nov–Dec 2026; a floor, since omni audio input is billed at $0.40/M in `cost.ts` against a $3.00/M list price |
| Apify-backed action (account read, live scrape, Discover pull) | ~$0.01–0.15 | measured in earlier runs (memory: ~$0.11 a live outlier search, ~$0.05–0.15 a calibration) |
| Chat turn on qwen4-max | ~2–6¢, worst ~30¢ | **estimate**: list price × the 27K-character system prompt × up to 4–6 rounds; never measured |

So $2.50 a week holds roughly 50 chat turns plus about 10 tests and a couple of scrapes. Chat, not
video tests, will dominate the spend of a heavy user.

## 2. What the user sees

- **Settings → Usage**: one row as in the reference screenshot. Left: "This week" over "Resets Monday
  1:00 AM" (the reset instant in the viewer's local time). Middle: a thin bar. Right: "74% used". In
  the trial: "Your trial" over "Ends Thursday 6:12 PM".
- **The bar is cream (`--color-action` family) on a 6% track, never accent.** Accent dosage forbids
  colour on bars. At 100% the bar stays cream; the words carry the state.
- **No plan (`free`) shows the plans, never a bar at 100%**, as today's "free sees plans, never 0 of 0".
- **The side-nav and drawer credit tags go.** No number in the chrome. (A small "90% used" tag at or
  above 80% is allowed later if the owner asks; not in this spec.)
- **Per-skill credit prices go** from the slash menu, the "more" sheet, the composer and every "10
  credits" label.
- **The wall at 100%**: "You've used this week's usage. It resets Monday 1:00 AM." with the upgrade
  plans (Creator → Pro → Studio). In the trial: "You've used your trial's usage." with the date the
  plan starts. The anonymous demo wall and the `trial_required` wall are unchanged.
- **Pricing page and plan cards** sell multiples, never dollars or credits: Creator "Weekly usage
  for testing and writing", Pro "Nearly 3× Creator's usage", Studio "14× Creator's usage". Final
  wording is the owner's call in phase 3.

## 3. Rules

1. **What is metered:** every Qwen call and every Apify run made while serving a signed-in, non-anonymous
   user, **plain chat turns included**. Chat was free and only rate-limited; it is now on the meter
   like every skill.
2. **The gate:** an action may **start** if this window's spend is **below** the budget. Its real cost
   is debited when it finishes. A single action can push a user past 100%; the overshoot is bounded by
   one action (a few cents, or one Apify run). Parallel requests at 99% can each pass; the existing
   rate limits bound that.
3. **Undelivered work is never charged.** As today (#267), a failed or abandoned action costs the user
   nothing: its cost rows stay `delivered = false`, the meter never counts them, and we absorb them.
4. **The window:** one global week, **Monday 00:00 UTC → next Monday 00:00 UTC**, for everyone.
   Shown in local time. No per-account anchor, so no migration column.
5. **The trial:** one $0.75 pool from `trial_started_at` to `trial_ends_at`, no weekly reset inside it.
   After conversion, the paid week counts only spend since `max(week start, trial_ends_at)`, so trial
   spend never eats the first paid week.
6. **Plan changes:** the budget follows the current tier immediately. An upgrade lowers the percentage
   at once; a downgrade can leave a user above 100% until Monday.
7. **Lapsed / never paid, signed in:** budget $0, so every metered action, chat included, reaches the
   wall. (There is no free plan; this matches today's `limit: 0` on `free`.)
8. **Outside the meter, unchanged, still logged** (attributed to the user, never counted: the user has
   no budget yet, and a trial's window starts after them): the
   anonymous demo Test (`DEMO_RUNS`), the activation ideas card (`ACTIVATION_RUNS`), the free audience
   build (`FREE_AUDIENCE_BUILDS`), and anonymous `/go` chat (unbound turns on qwen3.7-flash, rate-limited).
   These stay entitlements counted in runs, as now.
9. **Unattributed work** (a call made outside any metered route: crons, corpus jobs, scripts, routes not
   yet wrapped) is logged with `user_id = null`, `action = 'unattributed'`, so total spend is visible in
   one table and the phase-1 report shows how much is not yet attributed.
10. **Fail open, as now.** If the meter cannot be read, the action runs. A broken meter never blocks a
    paying customer.
11. **`BILLING_ENFORCE_QUOTA` keeps its meaning:** when not `"true"`, nothing is blocked, but usage is
    still recorded and shown.

## 4. Architecture

Five units, each testable on its own.

### 4.1 Rates: `src/lib/engine/qwen/cost.ts` (extend)

- Add a per-modality input rate where DashScope bills one: `qwen3.5-omni-flash` audio input $3.00/M.
  Read the modality split from the response's `usage.prompt_tokens_details` (audio / image / video /
  text). **Verify that field on one live omni call** before relying on it.
- `qwen3-asr-flash` bills per second of audio, not tokens. Phase 1 logs it as `estimated`; it gets a
  per-second rate only if the report shows ASR is a material share of spend.
- Add the context-cache discount only if the response reports cached tokens; otherwise leave it.
- Keep the unknown-model fallback, but mark such rows `estimated = true`.
- Return **USD as a decimal** for the ledger (the existing cents API stays for its four callers).

### 4.2 Usage scope: `src/lib/billing/usage-context.ts` (new)

`AsyncLocalStorage<UsageScope>`, where a scope is `{ requestId, userId, action, delivered: Set, writes[] }`.

- **`metered(handler)`** wraps a route's exported handler: `export const POST = metered(handlePost)`.
  It opens a scope with a fresh `requestId`, no user yet and action `unattributed`. Work started inside
  the handler, including a streaming body's `start()`, inherits the scope.
- **`noteUsageUser(userId, action)`** fills in who and what. `getCreditQuotaVerdict` calls it, so every
  route that gates (and `/api/analyze`, which reads the verdict directly) is attributed with no extra
  line. The first action set wins; the chat route sets `chat` first.
- **`withUsageAction(action, fn)`** runs `fn` in a child scope that shares the request's id, user,
  delivered set and write list. The chat loop wraps a dispatched skill's run in it, so a skill's calls
  are tagged with the skill, not `chat`.
- **Each call is written as it finishes** (one row per call), via the service client, kept alive past
  the response with the existing `keepAlive()` (`after()`), and tracked in the scope's write list.
- **`markDelivered(action)`** adds the action to the delivered set, waits for the scope's pending
  writes, then sets `delivered = true` on this request's rows for that action. `recordUsage()` calls
  it, so every route that already records a delivered action needs no new call. The chat route calls
  it for `chat` when the turn ends with an answer. Rows written after delivery are stored delivered.
- No scope → the row is written as `unattributed` (rule 9).

### 4.3 Metered clients

- **Qwen.** All three `new OpenAI(...)` constructions point at DashScope (`engine/qwen/client.ts`, and
  the legacy-named `lib/ai/deepseek.ts` and `lib/ai/gemini.ts`). Each passes the SDK's `fetch` option
  a **`meteredFetch()`**, so every call through any of them is metered however the caller uses the SDK.
  For a chat-completions response it reads `usage` (JSON) or the last usage seen in the SSE stream.
  For `stream: true` it adds `stream_options: { include_usage: true }` and **removes the extra
  usage-only chunk (`choices: []`) from what the caller sees**, so code that reads `choices[0]` never
  meets an empty chunk. **No call in the repo asks for usage on a stream today**, so the ten streaming
  files currently report nothing. A stream that ends or is cancelled without usage writes an
  `estimated` row. **Verify DashScope compatible mode honours `include_usage`** on one live streamed
  call.
- **Apify.** Builds on PR #685, which routes every user-serving run through `startRun` / `runActor`
  in `src/lib/scraping/apify-run.ts`. A new `recordRunCost(client, runId, actorId)` reads the run once
  it is over (or aborted) and writes its `usageTotalUsd`; a run that reports none (or whose read fails)
  is written at $0 with `estimated = true`, so the report shows how often that happens.
  `runActor` calls it in its `finally`; `apify-provider.ts`'s `runWithPartials` (its own wait loop)
  calls it in a `finally` too.
- **Guard test:** every `new OpenAI(` in `src/` passes `fetch: meteredFetch(`; Apify runs are started
  (`.actor(...).start(` / `.call(`) only in `apify-run.ts`, the unscheduled `scrape-trending` cron and
  the offline corpus jobs (allowlisted, unmetered by decision); and every billing route exports its
  handler through `metered(`.

### 4.4 Ledger: new table `usage_costs`

```sql
create table public.usage_costs (
  id                 bigint generated always as identity primary key,
  user_id            uuid references auth.users(id) on delete set null,
  action             text not null,         -- BillableAction key, 'chat', 'calibrate' or 'unattributed'
  request_id         uuid,
  provider           text not null check (provider in ('qwen','apify')),
  model              text not null,         -- model id or actor id
  provider_ref       text,                  -- Apify run id
  input_tokens       integer,
  output_tokens      integer,
  audio_input_tokens integer,
  usd                numeric(12,6) not null check (usd >= 0),
  estimated          boolean not null default false,
  delivered          boolean not null default false,
  env                text not null default 'local',  -- VERCEL_ENV of the writer: production / preview / development; 'local' off Vercel
  created_at         timestamptz not null default now()
);
create index usage_costs_user_time on public.usage_costs (user_id, created_at) where delivered;
create index usage_costs_request on public.usage_costs (request_id, action);
alter table public.usage_costs enable row level security;  -- service-role writes only; no user policy
```

One row per call. Writes are best-effort and never fatal, like `recordUsage`. Apply via the SQL
editor, not `supabase db push` (ledger drift). Dev and prod share this database, so every row says
which environment wrote it (`env`, owner ruling 2026-12-08); only `production` rows are ever a user's
spend.

`reading_events` stays: it still records **which** action was delivered, and the demo, activation and
free-build entitlements count runs there. Its `credits` column becomes historical.

### 4.5 Meter: `src/lib/billing/meter.ts` (new)

Pure functions plus one query.

- `weekWindow(now) → { start, end }` (Monday 00:00 UTC).
- `budgetFor({ tier, inTrial }) → usd` from `budgets.ts`.
- `spentUsd(userId, since)` = `sum(usd) where delivered and env = 'production' and created_at >= since`.
- `usageVerdict(user, now) → { enforced, allowed, percentUsed, resetsAt, inTrial, tier, reason }`.
  `allowed = spent < budget`. `percentUsed = min(100, round(spent / budget × 100))`; budget 0 →
  100.
- `creditGate()` keeps its signature and its 402 contract (`credit_quota_exceeded`, so existing client
  wall code keeps working) and switches internals on `BILLING_METER=usd` (default `credits` until
  phase 2). The 402 body gains `percentUsed` and `resetsAt`; `used` / `limit` stop being sent under
  `usd`.
- `/api/subscription` returns `usage: { percentUsed, resetsAt, enforced, inTrial }`. **Never dollars.**

## 5. Error handling

| Failure | Behaviour |
|---|---|
| Response has no `usage` | Fallback token estimate (existing constants), `estimated = true` |
| Apify run has no `usageTotalUsd`, or its read fails | Written at $0, `estimated = true` |
| Ledger write fails | Log loudly, never fail the delivered result (as `recordUsage`) |
| Meter read fails | Fail open: the action runs (rule 10) |
| A row write is lost (function killed mid-write) | That call goes unrecorded. Undercounting is the user-friendly direction |
| A stream ends or is cancelled before its usage chunk | Row written with fallback tokens, `estimated = true`; the report shows the share |

## 6. Phases (one PR each)

1. **Shadow cost log.** Rates (4.1), usage scope (4.2), metered clients (4.3), table (4.4), guard test,
   and the chat turn calling `markDelivered()` (so chat spend shows as delivered in the report). Credits
   stay the meter; nothing changes for users. After about a week: a report of USD per action
   (avg, p90, max), per user-week spend, and the share of `estimated` rows. **The owner re-checks the
   budgets against it** before phase 2.
2. **Meter switch.** `meter.ts`, `budgets.ts`, `creditGate` behind `BILLING_METER=usd`, the chat turn
   gated, `/api/subscription` percent. Flip the flag in prod only after a
   signed-in probe of `/api/subscription` shows sane percentages for the e2e account.
3. **UI and copy.** Settings usage row, wall copy, removal of every credit price and balance tag,
   pricing page and plan cards in multiples, trial microcopy ("$1 for 3 days, then the plan price").
   Owner signs off the words.
4. **Remove credits.** Delete `CREDIT_COSTS` pricing semantics, `UNLIMITED_DAILY_CREDIT_CEILING`, the
   `BILLING_METER` flag and the credit paths in `quota.ts`. Keep `reading_events` writes (entitlements
   and action history).

## 7. Testing

- **Pure units, no mocks:** `weekWindow` across DST and year edges, trial→paid boundary, percent
  rounding, budget 0, plan change mid-week.
- **Metered client against a local HTTP stub of the DashScope endpoint** (an I/O boundary): non-stream
  and stream calls each produce one context entry with the stub's token counts; a throwing call still
  records an undelivered row.
- **Ledger and meter against the real database** in dev: a metered request writes the expected
  rows; `spentUsd` sums only `delivered` rows in the window.
- **Live checks before each merge:** one real streamed qwen4-max chat turn in dev writes a row whose
  tokens match the provider's reported usage; one real Apify run writes a row whose `usd` matches the
  run's `usageTotalUsd` on Apify; at phase 2, a test account with a $0.01 override budget gets the 402
  wall on its second action and `/api/subscription` reads 100%.

## 8. Later, not in this spec

- **Test count ("≈ N tests left")**: remaining budget ÷ the user's own average cost per Reading from
  `usage_costs`. Pure UI; no data change needed.
- Top-ups, annual plans, Studio seats, a short-window (5-hour) limit.

## 9. Verify before building

- DashScope compatible mode: `stream_options.include_usage` on a streamed call, and
  `prompt_tokens_details` modality split on an omni call.
- `AsyncLocalStorage` propagation into the SSE stream bodies and `keepAlive()` work on Vercel's Node
  runtime (checked live in phase 1).
- **Apify is on free accounts with a $5/month hard cap for the whole platform.** No budget is real
  until the account is paid; the owner has said it is going paid.
- **PR #685 must merge first**: phase 1's Apify metering hooks its `runActor` / `startRun`.

## 10. Phase 2 as built (2026-12-08)

Plan: `docs/superpowers/plans/2026-12-08-usage-meter-phase-2.md`. Built behind `BILLING_METER=usd`
(default `credits`, under which nothing changes and no new database read happens).

**Owner decisions, this phase:**

| # | Decision |
|---|---|
| D1 | Under `usd`, `/api/subscription`'s `usage` is only `{ percentUsed, resetsAt, enforced, inTrial }`. **The flag is flipped in prod in the same window phase 3's UI lands**: today's credit UI cannot read that shape. |
| D2 | The meter sums rows of **its own deployment's `env`**. Production sums production rows only (§4.4 unchanged); local and preview count their own, so tests never read or move a customer's meter. `USAGE_METER_ENV` lets a local server read production rows for the pre-flip probe. Production ignores it. |
| D3 | Spend is one aggregate in Postgres: `public.usage_usd_since(user, since, env)`, `security invoker`, executable by `service_role` only (applied 2026-12-08). A row fetch would truncate at PostgREST's 1,000-row page. |
| D4 | `percentUsed` is **floored and capped at 99 while allowed**: 100 appears exactly when the next action is refused (the spec said "round"). |

**How it decides.** The demo and activation entitlements run first and count runs in both meters. Every
other verdict comes from `meter.ts`: budget by tier (`budgets.ts`, server-only), the window (§3 rules 4–5),
`allowed = spent < budget`, fail open on any read error. An anonymous session that bought a trial is
metered on skills and always enforced; its chat is never gated (it already runs unbound on the cheap model,
rate-limited), but its rows still count toward the trial pool. The 402 keeps `credit_quota_exceeded`, drops
`used` / `limit` / `cost`, adds `percentUsed` / `resetsAt`, and its interim sentences never name credits or
dollars (phase 3 owns the final words). A plain chat turn is gated before anything is saved or spent.

**Off-production knobs** (ignored when `VERCEL_ENV=production`): `USAGE_BUDGET_OVERRIDE_USD` replaces every
budget (the live check); `USAGE_METER_ENV` picks whose rows count.

**Live check, 2026-12-08** (local dev, e2e account, `BILLING_METER=usd`, `BILLING_ENFORCE_QUOTA=true`, budget
overridden to its local spend + $0.01):
- `/api/subscription` read 83%, then one chat turn answered.
- That turn wrote 4 delivered `local` rows, totalling 6.8¢: the model ran two web searches, so 3 rounds of ~13K input tokens, plus the summary fold.
- The second turn got the 402 in 0.5 s (`percentUsed: 100`), with no message row and no cost row written.
- `/api/subscription` then read 100%.

**Before the flip:**
1. **Fix the tier read first** (found in passing, separate PR). `getCreditQuotaVerdict` and `/api/subscription` ignore the `error` supabase-js returns on `user_subscriptions`, so a DB blip reads as tier `free`, which means a $0 budget and the wall. That is already wrong under credits. Under `usd` it also walls chat.
2. Phase 3's client reads the `usd` shapes (`UsageData`, the wall's `resetsAt` in local time, the trial microcopy), and ships in the same deploy as the flip.
3. Phase 3 also fixes two gaps:
   - The main chat drops a fresh ask refused with a 402 (the drawer puts it back).
   - A refused drawer retry leaves an unanswered turn.
4. Run a signed-in `/api/subscription` probe on prod after the flip. Set the env value without quotes, because a quoted `"usd"` stays on credits.
5. Prefer flipping on a Monday: delivered spend since this week's Monday counts from the moment the flag turns on.

**Known, accepted for now:**
- A full-price upgrade in the middle of a trial clears the trial window (Whop webhook), so up to $0.75 of trial spend counts in that first paid week.
- A stopped or cut-off chat turn is never charged (rule 3).
- `/api/analyze/[id]/chat` (legacy UI) is neither metered nor gated. Retire it or gate it in phase 4.
- A tool-using chat turn costs roughly 3× a plain one. Weigh this in the week-1 budget review.

## 11. Phase 3 as built (2026-12-08)

Branch `claude/usage-meter-phase3`. Ships in the same deploy as the flip (D1). The words were decided in the session
(the owner's handoff left the calls to it); the record of each word is the Claude Doc "Usage meter phase 3: words for
sign-off".

- **Budgets** follow the cards' 1 : 5 : 20, $1.75 / $8.75 / $35 a week (§1). Trial stays $0.75.
- **Client reads both shapes.** `UsageData = CreditUsage | MeterUsage` (`hooks/use-subscription.ts`), told apart by
  `percentUsed` (`isMeterUsage`, `creditUsage`). Legacy flag-off readers take `creditUsage()` and show nothing under `usd`.
- **Chrome:** the credit tag is gone from the sidebar, the phone drawer (and its `/api/subscription` read on open) and
  the phone Home badge, under either meter.
- **Settings:** under `usd` the plan card shows one row: "This week" / "Resets Monday 1:00 AM" (viewer's time,
  `lib/billing/local-when.ts`) / ink bar on the quiet track / "74% used"; the trial "Your trial" / "Ends …". Payment
  failed: the words, no bar. A cancelled plan's row says no reset. Plans sheet: "1× usage" / "5× more usage than
  Creator" / "20× …". No credit words in the no-plan line, the past-due line, the $1 line or the delete sheet.
- **Wall:** under `usd` (the 402 carries `percentUsed`) "You've hit this week's limit" / "You've used your trial's
  usage", "Resets Monday 1:00 AM." from the 402's own `resetsAt`, "Pro gives you 5× Creator's usage for $99/mo.";
  server sentences in `credit-gate.ts` `usageRefusalMessage`. Under credits the old words stay until phase 4.
- **Trial microcopy** `TRIAL.microcopy`, `trialRequiredMessage`, `trialOfferMessage`, `/pricing`, the sealed-visitor
  wall and the claim dialog: no credits. The chat agent's visible strings say "needs a plan" / "You've hit this week's limit".
- **Chat gaps fixed:** a plain chat ask refused with the 402 goes back into the field and the turn before it comes back
  (`chat.start` resolves `'refused'`); a refused drawer retry removes its unanswered turn and puts the question back.
- **Dev:** `/dev/settings?state=usage|usage-trial|usage-full`.
- **Not done here:** legacy flag-off screens and the credit meter's own sentences (phase 4); a refused main-chat
  *Retry* of a failed turn still drops that live turn (pre-existing, noted by the fix's author).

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
- **Legacy analysis chat** (`/api/analyze/[id]/chat`) is gated and metered like every chat turn (§10's open item),
  and walls a sealed anonymous visitor with 403 `verdict_sealed` (as react and discover do); a turn counts only when
  its answer is saved.
- **Not done here:** the old look's static copy that still names credits (unreachable in production while
  `NEXT_PUBLIC_NEW_LOOK` is on) goes with the old look; renaming the `credit*` identifiers is not planned.
  - Raised by the final review and left: the per-tier daily Reading ceilings in `/api/analyze` (Creator 50, Pro 150 a
    day) were sized for the credit meter and can now bind before the weekly budget (a 429, not the wall): the owner's
    call; the always-null `priceOf` / `picked.price` props in the new-look field (thread-field, slash-menu, composer
    `NO_PRICE`) are left for a later cleanup.
- **Off production:** previews and local dev now meter in dollars too (they counted credits while the flag was
  unset). A preview or local account with no plan is walled on chat when enforcement is on; use
  `USAGE_BUDGET_OVERRIDE_USD` (ignored in production) for a test budget.

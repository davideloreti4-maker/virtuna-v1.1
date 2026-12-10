# Funnel v3, part 2 (the first run after paying) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After the $1, the buyer lands on Home at once; their audience builds on the server (a row, a runner, a cron that recovers it), Home shows the build on a ring round their face with a status line, the first Test of their latest post runs in the browser the moment the audience is ready, and the email is confirmed later without ever blocking anything.

**Architecture:** The calibrate pipeline moves out of its route into `runCalibration(db, userId, request, onEvent)`; the route keeps its stream, and a new internal runner (`POST /api/builds/run`, `CRON_SECRET`) claims an `audience_builds` row in one SQL statement and runs it with the service client, writing progress to the row at most once a second. Home reads one route, `GET /api/funnel/first-run`, polled by a provider mounted in the new-look shell; the provider runs the first Test with today's `runFirstTest`, holds any other Test until the audience is ready, and drives the toasts, the build sheet and the confirm line. Paid anonymous users are unsealed at the product's guards only.

**Tech Stack:** Next.js 16 app router, React 19, TypeScript, Tailwind v4 (new look tokens), Supabase (Postgres, RLS, anonymous auth, admin `generateLink`), `@supabase/ssr`, TanStack Query, Resend (part 1's sender), Vitest (happy-dom for components), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-10-funnel-v3-first-run-design.md` (approved 2026-12-10, D4 = the browser runs the first Test). Part 1: `docs/superpowers/specs/2026-12-10-funnel-v3-checkout-design.md`, planned in `docs/superpowers/plans/2026-12-10-funnel-v3-checkout.md`. **Every task here assumes part 1's plan is merged into this branch first** (its `funnel_leads`, `lead.ts`, `events.ts`, `server-event.ts`, `on-trial-started.ts`, `src/lib/email/*`, `cron-jobs.ts`, the `FUNNEL_V3` switch, `AccountScreen`).

## Spec deviations (the spec against the code, 2026-12-10, origin/main `33981de1`)

1. **The result's headline is the app's own sentence** (`verdictOf(audience).sentence`, e.g. "A third leave by 0:03."), not the prototype's "8 in 10 swiped away by 0:02". No function in the app writes that form, and the result page the card opens says `verdictOf`'s sentence; two different sentences for one run would disagree. The number stays the spec's: "Attila said 20% watch to the end" (`headlineOf`), and the mini ring's coral wedges are the ten-wedge reading of the same number.
2. **`funnel_leads` gains a sixth column, `first_result_seen_at`.** The spec's five columns cannot say "the first result has been opened", which ends the first-run state and starts the confirm line, on a second device too.
3. **`first_result_id` is `text` with no foreign key.** Older migrations reference `analysis_results.id` both as `uuid` and as `text` (`20260526000000_outcomes_and_filmstrips.sql`, `20260713160000_reading_events.sql`); the read checks ownership itself (`user_id`).
4. **Settings shows nothing to an anonymous session today** (`src/app/(app)/settings/page.tsx:48`, an account site that stays anonymous-only). For an anonymous user who pays and gave a lead email, Settings renders two things only: the confirm line (spec: "The same line sits in Settings") and the trial's cancel row, "Manage on Whop" (the same `https://whop.com/hub/memberships` link `billing-section.tsx:155` uses) with "Cancel anytime on Whop: sign in there with {email}." Part 1 promises "Cancel anytime in Settings" on the checkout and in the reminder mail (`/settings?tab=billing`), so an unconfirmed buyer must find the cancel there too (lead's review, 2026-12-10). The rest of Settings stays closed to them.
5. **"Thin" covers the unreadable account too.** Part 2 builds an own account with `nicheFallback: false` (part 1's rule), and the pipeline then reports a thin or private account as `error` + `unreadable: true`, never as `fallback`; both land as `status = 'thin'`, which is the spec's row ("Own account private, unknown, no posts, too few").
6. **"Queued older than 2 minutes" is measured on `heartbeat_at`**, which every queue (first, re-queue by the runner, re-queue by recovery) sets to `now()`; the table has no `queued_at`. So a re-queued row waits its own 2 minutes.
7. **Words the spec does not give** (each the smallest line that fits, listed in `FIRST_RUN_WORDS` and open to the owner): the no-account status before the niche ("Add your niche to build your audience"), a described build that found too little ("Attila couldn't find enough videos for that niche. Try other words."), the sheet when a no-account audience is ready ("Add your first video on Home to play it to them."), the taken-email note's second line, and a held video's result toast ("Your video's result is in" · Library).
8. **Choices the spec leaves open:** one held Test per browser (a newer one replaces it, kept 20 h, under the orphan sweep's 24 h); at most `FIRST_RUN_BUILD_CAP = 4` builds per buyer through the first-run actions (each is a paid scrape; "Use a different @" could loop); the done runner sets the new audience as the one new chats use (`user_settings.last_audience_id`), as the guided build does in the browser today.
9. **The read's shape is the spec's, wrapped and widened:** `{ userId, firstRun, confirm }`, where `firstRun` carries the spec's `plan`, `build { status, step, videosRead, avatarUrl, displayName, coverUrl }`, `test { status, resultId, headline, completion, views }` and `email { confirmed, pending }`, plus what the browser needs to act without a second request (the build's `id`, `kind`, `audienceId`, `handle`, `retrying`; the Test's `subject` and `postedAt` for "so far"; the goal, platform and `noAccount`; the email's address). `confirm` is the confirm line, which outlives the first run.

## Global Constraints

- **Commit locally only; do not push** (the repo auto-pushes to a PUBLIC remote; the owner says when). Never `git add -A`; add the files the task names.
- Never open, print or source any `.env*` file. Env vars are named (`CRON_SECRET`, `NEXT_PUBLIC_APP_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `E2E_USER_EMAIL`, `E2E_USER_PASSWORD`), never read from disk.
- Dev or production servers: `-H 127.0.0.1 -p 30XX` on a free port (`lsof -ti:30XX -sTCP:LISTEN` first); stop every server you start before the task ends.
- Tests: `NODE_OPTIONS=--no-experimental-webstorage npx vitest run <path>` (Node 25). Never `pkill -f vitest`. Real logic in tests; stand-ins only at the network / database / third-party edges (the Supabase client, Apify + model calls inside `calibrateFromScrape`, Resend, `fetch`). Never run two whole suites at once.
- Migrations: a file in `supabase/migrations/`, applied by the owner (or on his word) in the Supabase SQL editor, never `supabase db push`. Each comes with a `supabase/checks/*.sql` that runs inside `begin; … rollback;`.
- The first-run state shows only with v3 on for the request (`useFunnelV3On()` true in the browser). With v3 off, Home is exactly as today.
- Copy: the spec's words verbatim, all in `src/lib/funnel-v3/first-run-words.ts` (`FIRST_RUN_WORDS`). "Test" for actions and objects; "simulated" only as a descriptor; no "Simulate" / "simulate" in any new string.
- Never the price on Home. No accent colour on buttons; coral only for who left (`--color-below`). Matte new-look tokens; `shadow-[var(--shadow-float)]` / `shadow-[var(--shadow-rest)]`, never `shadow-float`.
- Phone: Home stays one screen that does not scroll (`home-screen.tsx:44-47`); never `h-screen` on a frame. Inputs ≥ 16 px.
- Server writes for the first run use the service client and name `user_id` themselves; `funnel_leads` and `audience_builds` are never written by a user session (part 1's and this migration's RLS).
- Constants: `BUILD_MAX_ATTEMPTS = 2`, `BUILD_STALE_MS = 6 min`, `BUILD_QUEUED_GRACE_MS = 2 min`, `READY_MAIL_QUIET_MS = 2 min`, `FIRST_RUN_DAYS = 3`, progress writes ≤ 1 per second, heartbeat every 30 s, polls 3 s (building) / 10 s (Test running).

## File structure

| File | Responsibility |
|---|---|
| `supabase/migrations/20261210130000_funnel_v3_builds.sql` | `audience_builds`, its index and RLS, three SQL functions, six `funnel_leads` columns |
| `supabase/checks/20261210_funnel_v3_builds_check.sql` | proves the migration, rolled back |
| `src/types/database.types.ts` (modify) | `audience_builds`; the new `funnel_leads` columns |
| `src/lib/funnel-v3/builds.ts` | the build row's type and constants |
| `src/test/fake-db.ts` | in-memory Supabase stand-in for multi-table server tests |
| `src/lib/audience/audience-repo.ts` (modify) | `listAudiencesOf`, `createAudienceAs`, `updateAudienceAs` (writes that name their user) |
| `src/lib/audience-next/run-calibration.ts` | the calibrate pipeline, out of the route |
| `src/app/api/audiences/calibrate/route.ts` (modify) | auth, body, gates, the stream around `runCalibration` |
| `src/lib/funnel-v3/build-progress.ts` | the row's progress from the run's events; the ≤ 1/s writer |
| `src/lib/funnel-v3/first-run-words.ts` | `FIRST_RUN_WORDS` |
| `src/lib/funnel-v3/events.ts`, `lead.ts` (modify) | part 2's step names; the lead's new columns |
| `src/lib/funnel-v3/server-steps.ts` | `recordStep` (server `funnel_step` events) |
| `src/lib/funnel-v3/build-queue.ts` | `queueBuild`, `queueBuildFromLead`, `kickBuild`, `kickBuildLater` |
| `src/lib/funnel-v3/on-trial-started.ts` (modify) | queues the build |
| `src/lib/funnel-v3/ready-mail.ts` | the ready mail: content, link, sender, cron job |
| `src/lib/funnel-v3/build-runner.ts` | claim + run + finish |
| `src/app/api/builds/run/route.ts` | the internal runner endpoint |
| `src/lib/funnel-v3/build-recovery.ts` | the cron's recovery job |
| `src/lib/funnel-v3/cron-jobs.ts` (modify) | registers both jobs |
| `src/lib/funnel-v3/first-run-types.ts` | the read model's types (shared by server and browser) |
| `src/lib/funnel-v3/first-run-read.ts` | `readFirstRun` |
| `src/lib/funnel-v3/first-run-actions.ts` | the browser's writes (`POST` actions) |
| `src/app/api/funnel/first-run/route.ts` | `GET` the read, `POST` an action |
| `src/lib/onboarding/product-seal.ts` | `isProductSealed` (anonymous and no plan) |
| 11 product route files (modify) | the seal with the plan |
| `src/app/auth/confirm/route.ts` | `verifyOtp` by token hash, session cookie, redirect |
| `src/lib/supabase/middleware.ts` (modify) | `/auth/confirm` public |
| `src/lib/funnel-v3/paid-return.ts`, `src/app/(app)/home/page.tsx` (modify) | Whop's failed/canceled return |
| `src/lib/funnel-v3/first-run-state.ts` | the view: ring, status line, card, upload row, sheet, polls, "It got" |
| `src/lib/funnel-v3/held-test.ts` | the held Test (browser store) and the hold switch |
| `src/components/app/home/composer.tsx` (modify) | the field's Test held while a first-run build is active |
| `src/lib/funnel-next/claim-sent.ts`, `src/lib/funnel-v3/claim-once.ts` | the code on its way; the claim code sent once |
| `src/components/funnel-next/cards/account-card.tsx` (modify) | `initialEmail`, `bare` |
| `src/lib/funnel-next/restore.ts` (modify) | `PLAN_MOVE_READY = true` |
| `src/lib/funnel-v3/confirm-pending.ts`, `src/app/(app)/settings/page.tsx` (modify) | the confirm line in Settings |
| `src/lib/paywall/use-plan-landed.ts`, `src/components/funnel-next/cards/unlocking-card.tsx` (modify) | the plan wait as a hook |
| `src/components/home-next/first-run/*` | provider, read hook, ten-arc ring, face and status line, cards, build sheet, confirm line and sheet |
| `src/components/audience-next/building-view.tsx` (modify) | exports `BuildingRing` (with `centre`), `StepMark`, `EvidenceCard` |
| `src/components/home-next/home-screen.tsx`, `home-next.tsx`, `src/components/shell/next-shell.tsx`, `side-nav.tsx` (modify) | the first run on Home, the shell and the sidebar |
| `e2e/funnel-v3-first-run.spec.ts` | the first run in a real browser |

---

### Task 1: `audience_builds`, the first-run columns, the three SQL functions

**Files:**
- Create: `supabase/migrations/20261210130000_funnel_v3_builds.sql`, `supabase/checks/20261210_funnel_v3_builds_check.sql`, `src/lib/funnel-v3/builds.ts`
- Modify: `src/types/database.types.ts`

**Interfaces:**
- Consumes: part 1's `public.funnel_leads` (migration `20261210120000_funnel_v3_leads.sql`).
- Produces: table `public.audience_builds` (one active row per user); `funnel_leads.build_id`, `first_test_started_at`, `first_result_id` (text), `first_result_seen_at`, `ready_mail_at`, `last_seen_at`; SQL `claim_audience_build(p_id uuid) returns setof audience_builds`, `recover_stale_audience_builds(p_stale_before timestamptz) returns setof audience_builds`, `pick_ready_mails(p_seen_before timestamptz, p_user uuid default null) returns table(user_id uuid, email text, handle text, no_account boolean, funnel_session_id uuid, build_id uuid)` (service role only). TS (`src/lib/funnel-v3/builds.ts`): `type BuildKind = "account" | "described"`, `type BuildStatus = "queued" | "running" | "done" | "thin" | "failed"`, `type BuildGoal = "grow" | "sell"`, `interface AudienceBuildRow`, `BUILD_MAX_ATTEMPTS = 2`, `BUILD_STALE_MS`, `BUILD_QUEUED_GRACE_MS`, `ACTIVE_BUILD_STATUSES`.

- [ ] **Step 1: Write the check first** (`supabase/checks/20261210_funnel_v3_builds_check.sql`)

```sql
-- Proves 20261210130000_funnel_v3_builds.sql on the real schema. Everything is rolled back.
-- Run on the owner's word in the Supabase SQL editor, after 20261210120000_funnel_v3_leads.sql.
begin;

insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values
  ('00000000-0000-4000-8000-00000000b101', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-00000000b102', 'authenticated', 'authenticated', 'other@example.com', false, now(), now());

insert into public.funnel_leads (user_id, goal, platform, handle, email, paid_at)
values ('00000000-0000-4000-8000-00000000b101', 'grow', 'tiktok', 'sierra', 'buyer@example.com', now());

-- 1. One active build per user; the inputs match the kind.
insert into public.audience_builds (id, user_id, kind, platform, handle, goal)
values ('00000000-0000-4000-8000-00000000c101', '00000000-0000-4000-8000-00000000b101', 'account', 'tiktok', 'sierra', 'grow');

do $$
begin
  begin
    insert into public.audience_builds (user_id, kind, platform, handle, goal)
    values ('00000000-0000-4000-8000-00000000b101', 'account', 'tiktok', 'sierra', 'grow');
    assert false, 'a second active build for the same user must be refused';
  exception when unique_violation then null;
  end;
  begin
    insert into public.audience_builds (user_id, kind, platform, handle, description, goal)
    values ('00000000-0000-4000-8000-00000000b102', 'account', 'tiktok', 'x', 'both', 'grow');
    assert false, 'an account build carries no description';
  exception when check_violation then null;
  end;
end $$;

-- 2. The claim: the first caller takes the row, the second takes nothing.
do $$
declare n int;
begin
  select count(*) into n from public.claim_audience_build('00000000-0000-4000-8000-00000000c101');
  assert n = 1, 'the first claim takes the queued row';
  select count(*) into n from public.claim_audience_build('00000000-0000-4000-8000-00000000c101');
  assert n = 0, 'a second claim finds it running and takes nothing';
  assert (select attempts from public.audience_builds where id = '00000000-0000-4000-8000-00000000c101') = 1, 'one attempt';
  assert (select status from public.audience_builds where id = '00000000-0000-4000-8000-00000000c101') = 'running', 'running';
end $$;

-- 3. Recovery: silent for 6 minutes, back to the queue once; silent again, failed.
update public.audience_builds set heartbeat_at = now() - interval '7 minutes'
 where id = '00000000-0000-4000-8000-00000000c101';
do $$
declare r public.audience_builds;
begin
  select * into r from public.recover_stale_audience_builds(now() - interval '6 minutes');
  assert r.status = 'queued' and r.error = 'stalled' and r.heartbeat_at > now() - interval '1 minute', 'first stall: queued again';
  perform public.claim_audience_build(r.id);
  update public.audience_builds set heartbeat_at = now() - interval '7 minutes' where id = r.id;
  select * into r from public.recover_stale_audience_builds(now() - interval '6 minutes');
  assert r.status = 'failed' and r.attempts = 2 and r.finished_at is not null, 'second stall: failed';
end $$;

-- 4. The ready mail: picked once, only when Home was not seen in the last 2 minutes, only the named user's.
insert into public.audience_builds (id, user_id, kind, platform, handle, goal, status, step, finished_at)
values ('00000000-0000-4000-8000-00000000c102', '00000000-0000-4000-8000-00000000b101', 'account', 'tiktok', 'sierra', 'grow', 'done', 3, now());
update public.funnel_leads
   set build_id = '00000000-0000-4000-8000-00000000c102', last_seen_at = now() - interval '30 seconds'
 where user_id = '00000000-0000-4000-8000-00000000b101';
do $$
declare n int;
begin
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', null);
  assert n = 0, 'Home seen 30 s ago: no mail (the toast says it)';
  update public.funnel_leads set last_seen_at = now() - interval '3 minutes'
   where user_id = '00000000-0000-4000-8000-00000000b101';
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', '00000000-0000-4000-8000-00000000b102');
  assert n = 0, 'another user''s pick takes nothing';
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', '00000000-0000-4000-8000-00000000b101');
  assert n = 1, 'not seen for 3 minutes: one mail';
  select count(*) into n from public.pick_ready_mails(now() - interval '2 minutes', null);
  assert n = 0, 'never twice';
end $$;

-- 5. What the runner writes with the service role (here: the editor's role, which bypasses RLS as the service role
--    does) lands on the buyer and on no one else, as each user's own session reads it.
insert into public.connected_accounts (id, user_id, platform, handle)
values ('00000000-0000-4000-8000-00000000d101', '00000000-0000-4000-8000-00000000b101', 'tiktok', 'sierra');
insert into public.audiences (id, user_id, name, type, platform, mode, is_general, is_preset, source_account_id, signature)
values ('00000000-0000-4000-8000-00000000e101', '00000000-0000-4000-8000-00000000b101', '@sierra', 'personal', 'tiktok',
        'socials', false, false, '00000000-0000-4000-8000-00000000d101', '{}'::jsonb);
insert into public.account_posts (account_id, user_id, platform, handle, post_id, posted_at, is_pinned, views)
values ('00000000-0000-4000-8000-00000000d101', '00000000-0000-4000-8000-00000000b101', 'tiktok', 'sierra', '7391',
        now() - interval '1 day', false, 604);
update public.audience_builds set audience_id = '00000000-0000-4000-8000-00000000e101'
 where id = '00000000-0000-4000-8000-00000000c102';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000b101","role":"authenticated","is_anonymous":true}', true);
do $$
begin
  assert (select count(*) from public.audience_builds) = 2, 'the buyer reads their two builds';
  assert (select count(*) from public.audiences where id = '00000000-0000-4000-8000-00000000e101') = 1, 'the audience is theirs';
  assert (select count(*) from public.connected_accounts where id = '00000000-0000-4000-8000-00000000d101') = 1, 'the account is theirs';
  assert (select views from public.account_posts where post_id = '7391') = 604, 'the post is theirs';
  assert (select build_id from public.funnel_leads) = '00000000-0000-4000-8000-00000000c102', 'their lead points at the done build';
  begin
    update public.audience_builds set status = 'done';
    assert false, 'a user never writes a build';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000b102","role":"authenticated"}', true);
do $$
begin
  assert (select count(*) from public.audience_builds) = 0, 'another user sees no build';
  assert (select count(*) from public.audiences where id = '00000000-0000-4000-8000-00000000e101') = 0, 'nor the audience';
  assert (select count(*) from public.account_posts where post_id = '7391') = 0, 'nor the post';
  begin
    perform public.claim_audience_build('00000000-0000-4000-8000-00000000c101');
    assert false, 'a user never claims a build';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
```

- [ ] **Step 2: Know it fails before the migration.** Read the check against the current schema: `public.audience_builds` does not exist, so its first `insert` fails with `relation "public.audience_builds" does not exist`. (It is run for real only in Step 7, after the migration; nothing here touches the database.)

- [ ] **Step 3: Write the migration** (`supabase/migrations/20261210130000_funnel_v3_builds.sql`)

```sql
-- Funnel v3, part 2 (spec docs/superpowers/specs/2026-12-10-funnel-v3-first-run-design.md, "The build runs on the
-- server"): the buyer's audience build as a row the server runs, and the first run's columns on funnel_leads.
-- Apply once in the Supabase SQL editor after 20261210120000_funnel_v3_leads.sql. Never `supabase db push`.

create table if not exists public.audience_builds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('account', 'described')),
  platform text not null check (platform in ('tiktok', 'instagram', 'custom')),
  handle text check (handle is null or handle ~ '^[a-z0-9._]{1,50}$'),
  description text check (description is null or char_length(description) between 1 and 500),
  goal text not null default 'grow' check (goal in ('grow', 'sell')),
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'thin', 'failed')),
  step smallint not null default 0 check (step between 0 and 3),
  videos_read integer not null default 0 check (videos_read >= 0),
  avatar_url text check (avatar_url is null or avatar_url like 'https://%'),
  display_name text check (display_name is null or char_length(display_name) <= 100),
  latest_cover_url text check (latest_cover_url is null or latest_cover_url like 'https://%'),
  audience_id uuid references public.audiences (id) on delete set null,
  error text,
  attempts smallint not null default 0 check (attempts between 0 and 2),
  heartbeat_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  constraint audience_builds_inputs check (
    (kind = 'account' and handle is not null and platform in ('tiktok', 'instagram') and description is null)
    or (kind = 'described' and description is not null and platform = 'custom' and handle is null)
  )
);

-- One active build per user: a second queue meets this index and takes the existing row (build-queue.ts).
create unique index if not exists audience_builds_one_active
  on public.audience_builds (user_id) where status in ('queued', 'running');
-- The cron's two reads: queued rows by their last touch, running rows by their heartbeat.
create index if not exists audience_builds_status_heartbeat_idx on public.audience_builds (status, heartbeat_at);

alter table public.audience_builds enable row level security;
drop policy if exists "audience_builds: own rows" on public.audience_builds;
create policy "audience_builds: own rows" on public.audience_builds
  for select to authenticated using (user_id = (select auth.uid()));
-- Reads only for a user; the service role writes.
revoke all on table public.audience_builds from anon;
revoke all on table public.audience_builds from authenticated;
grant select on table public.audience_builds to authenticated;

alter table public.funnel_leads
  add column if not exists build_id uuid references public.audience_builds (id) on delete set null,
  add column if not exists first_test_started_at timestamptz,
  -- text, no foreign key: analysis_results.id is referenced as uuid and as text in older migrations.
  add column if not exists first_result_id text,
  add column if not exists first_result_seen_at timestamptz,
  add column if not exists ready_mail_at timestamptz,
  add column if not exists last_seen_at timestamptz;

-- The claim: one statement, so two callers never run one build twice. A second UPDATE waits on the row lock and
-- then re-checks `status = 'queued'`, which no longer holds.
create or replace function public.claim_audience_build(p_id uuid)
returns setof public.audience_builds
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.audience_builds
     set status = 'running', attempts = attempts + 1, started_at = now(), heartbeat_at = now()
   where id = p_id and status = 'queued'
  returning *;
$$;

-- A running build whose heartbeat stopped: queued once more while it has an attempt left, else failed.
create or replace function public.recover_stale_audience_builds(p_stale_before timestamptz)
returns setof public.audience_builds
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.audience_builds
     set status = case when attempts < 2 then 'queued' else 'failed' end,
         error = 'stalled',
         heartbeat_at = now(),
         finished_at = case when attempts < 2 then null else now() end
   where status = 'running' and heartbeat_at < p_stale_before
  returning *;
$$;

-- The ready mail's pick and stamp in one statement: a done build, Home not seen since p_seen_before, never sent,
-- not unsubscribed. p_user null: every due lead (the cron); else that user's (the runner).
create or replace function public.pick_ready_mails(p_seen_before timestamptz, p_user uuid default null)
returns table (user_id uuid, email text, handle text, no_account boolean, funnel_session_id uuid, build_id uuid)
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.funnel_leads l
     set ready_mail_at = now(), updated_at = now()
    from public.audience_builds b
   where b.id = l.build_id
     and b.status = 'done'
     and l.ready_mail_at is null
     and l.unsubscribed_at is null
     and l.email is not null
     and (l.last_seen_at is null or l.last_seen_at < p_seen_before)
     and (p_user is null or l.user_id = p_user)
  returning l.user_id, l.email, l.handle, l.no_account, l.funnel_session_id, l.build_id;
$$;

revoke all on function public.claim_audience_build(uuid) from public, anon, authenticated;
grant execute on function public.claim_audience_build(uuid) to service_role;
revoke all on function public.recover_stale_audience_builds(timestamptz) from public, anon, authenticated;
grant execute on function public.recover_stale_audience_builds(timestamptz) to service_role;
revoke all on function public.pick_ready_mails(timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.pick_ready_mails(timestamptz, uuid) to service_role;
```

- [ ] **Step 4: Write `src/lib/funnel-v3/builds.ts`**

```ts
/**
 * builds.ts — the server-run audience build (spec 2026-12-10 part 2, "The build runs on the server"): the
 * `audience_builds` row as the code reads it (migration 20261210130000) and its timing rules.
 */

export type BuildKind = "account" | "described";
export type BuildStatus = "queued" | "running" | "done" | "thin" | "failed";
export type BuildGoal = "grow" | "sell";

export interface AudienceBuildRow {
  id: string;
  user_id: string;
  kind: BuildKind;
  platform: "tiktok" | "instagram" | "custom";
  handle: string | null;
  description: string | null;
  goal: BuildGoal;
  status: BuildStatus;
  /** Steps of the three done: 0 to 3. */
  step: number;
  videos_read: number;
  avatar_url: string | null;
  display_name: string | null;
  latest_cover_url: string | null;
  audience_id: string | null;
  error: string | null;
  attempts: number;
  heartbeat_at: string;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

/** A build is run at most twice (the claim counts; the cron and the runner re-queue only below this). */
export const BUILD_MAX_ATTEMPTS = 2;
/** A running build silent this long is stalled (the cron's rule). */
export const BUILD_STALE_MS = 6 * 60_000;
/** A queued build not started this long after its last queue is started by the cron. */
export const BUILD_QUEUED_GRACE_MS = 2 * 60_000;
/** The statuses the one-active-build index covers. */
export const ACTIVE_BUILD_STATUSES: readonly BuildStatus[] = ["queued", "running"];
```

- [ ] **Step 5: Add the types** to `src/types/database.types.ts`, in `public.Tables`, keeping the file's alphabetical order (`audience_builds` goes right after the `audiences` entry), in the file's own formatting:

```ts
      audience_builds: {
        Row: {
          attempts: number
          audience_id: string | null
          avatar_url: string | null
          created_at: string
          description: string | null
          display_name: string | null
          error: string | null
          finished_at: string | null
          goal: string
          handle: string | null
          heartbeat_at: string
          id: string
          kind: string
          latest_cover_url: string | null
          platform: string
          started_at: string | null
          status: string
          step: number
          user_id: string
          videos_read: number
        }
        Insert: {
          attempts?: number
          audience_id?: string | null
          avatar_url?: string | null
          created_at?: string
          description?: string | null
          display_name?: string | null
          error?: string | null
          finished_at?: string | null
          goal?: string
          handle?: string | null
          heartbeat_at?: string
          id?: string
          kind: string
          latest_cover_url?: string | null
          platform: string
          started_at?: string | null
          status?: string
          step?: number
          user_id: string
          videos_read?: number
        }
        Update: {
          attempts?: number
          audience_id?: string | null
          avatar_url?: string | null
          created_at?: string
          description?: string | null
          display_name?: string | null
          error?: string | null
          finished_at?: string | null
          goal?: string
          handle?: string | null
          heartbeat_at?: string
          id?: string
          kind?: string
          latest_cover_url?: string | null
          platform?: string
          started_at?: string | null
          status?: string
          step?: number
          user_id?: string
          videos_read?: number
        }
        Relationships: [
          {
            foreignKeyName: "audience_builds_audience_id_fkey"
            columns: ["audience_id"]
            isOneToOne: false
            referencedRelation: "audiences"
            referencedColumns: ["id"]
          },
        ]
      }
```

In the `funnel_leads` entry part 1 added, add these to `Row` (`T | null`), `Insert` (`?: T | null`) and `Update` (`?: T | null`), in alphabetical place: `build_id: string`, `first_result_id: string`, `first_result_seen_at: string`, `first_test_started_at: string`, `last_seen_at: string`, `ready_mail_at: string`. The three SQL functions are called through an untyped client (as `move_paid_anonymous_plan` is, `src/app/api/funnel/restore/route.ts:74`), so `Functions` is not changed.

- [ ] **Step 6: Type-check** — `npx tsc --noEmit -p .` → no errors.

- [ ] **Step 7: Owner gate (not a code step).** On the owner's word, in the Supabase SQL editor (production; never `supabase db push`): the migration, then the check. Expected: the check ends with `ROLLBACK` and no assertion error. Record the date in the progress notes. Every later task's code tolerates the table being absent only in tests; nothing ships before this gate.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/20261210130000_funnel_v3_builds.sql supabase/checks/20261210_funnel_v3_builds_check.sql src/lib/funnel-v3/builds.ts src/types/database.types.ts
git commit -m "feat(funnel-v3): audience_builds, the first-run columns and their claim, recovery and mail functions"
```

---

### Task 2: Audience writes that name their user (and the in-memory database for server tests)

**Files:**
- Create: `src/test/fake-db.ts`, `src/lib/audience/__tests__/audience-repo-as.test.ts`
- Modify: `src/lib/audience/audience-repo.ts` (add three functions; `createAudience` and `updateAudience` delegate to them)

**Interfaces:**
- Produces: `listAudiencesOf(db: SupabaseClient, userId: string): Promise<Audience[]>` (the virtual audiences first, then that user's rows, as `listAudiences`); `createAudienceAs(db, userId, input: Partial<Audience>): Promise<Audience>`; `updateAudienceAs(db, userId, id: string, input: Partial<Audience>): Promise<Audience>`. None of them reads a session, so the build runner's service client can call them. `fakeDb(seed?, opts?)` → `{ client: SupabaseClient; rows(table): Row[]; calls }` (see the file).

- [ ] **Step 1: Write the in-memory database** (`src/test/fake-db.ts`; test infrastructure, used from Task 2 on)

```ts
/**
 * fake-db.ts — a small in-memory stand-in for the Supabase client, for tests of server code that reads and writes
 * several tables (the first run's build, read and mails). It keeps the parts of PostgREST that code relies on:
 * filters (eq, neq, is, not-is-null, in, lt, lte, gt, gte), order (nulls where Postgres puts them), limit,
 * single / maybeSingle, insert / upsert / update returning rows, `count` with `head`, and errors as values (never
 * thrown). Unique rules and SQL functions are given per test (`uniques`, `rpc`), so a test says which database rule
 * it leans on. Not a database: no RLS, no joins, no column checks. The real rules are proven by the SQL checks in
 * supabase/checks/.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type Row = Record<string, unknown>;
export type DbError = { code?: string; message: string };
type Answer = { data: unknown; error: DbError | null; count?: number | null };

export interface FakeDbOptions {
  /** A unique rule per table: true when `row` may not join `rows` (answered as Postgres's 23505). */
  uniques?: Record<string, (row: Row, rows: Row[]) => boolean>;
  /** SQL functions, by name: given the call's arguments and the live tables; a throw is answered as an error. */
  rpc?: Record<string, (args: Row, tables: Map<string, Row[]>) => unknown>;
  /** `auth` as the test needs it (`getUser`, `admin.getUserById`, `admin.generateLink`). */
  auth?: Record<string, unknown>;
  /** Every call on these tables answers this error. */
  failOn?: Record<string, DbError>;
}

export interface FakeCall {
  table: string;
  op: "select" | "insert" | "upsert" | "update" | "delete";
  values?: unknown;
  filters: string[];
}

export interface FakeDb {
  client: SupabaseClient;
  rows(table: string): Row[];
  calls: FakeCall[];
}

const ISO = /^\d{4}-\d{2}-\d{2}T/;
const comparable = (v: unknown): unknown => (typeof v === "string" && ISO.test(v) ? Date.parse(v) : v);
const less = (a: unknown, b: unknown) => (comparable(a) as number) < (comparable(b) as number);

export function fakeDb(seed: Record<string, Row[]> = {}, opts: FakeDbOptions = {}): FakeDb {
  const tables = new Map<string, Row[]>(Object.entries(seed).map(([t, rs]) => [t, rs.map((r) => ({ ...r }))]));
  const tableOf = (t: string): Row[] => {
    if (!tables.has(t)) tables.set(t, []);
    return tables.get(t)!;
  };
  const calls: FakeCall[] = [];

  function from(table: string) {
    const call: FakeCall = { table, op: "select", filters: [] };
    calls.push(call);
    let payload: Row | Row[] = {};
    let onConflict: string[] = [];
    let head = false;
    const filters: Array<(r: Row) => boolean> = [];
    const orders: Array<{ column: string; ascending: boolean; nullsFirst: boolean }> = [];
    let limit: number | null = null;
    const filter = (name: string, f: (r: Row) => boolean) => {
      call.filters.push(name);
      filters.push(f);
      return builder;
    };

    const run = (): Answer => {
      const failed = opts.failOn?.[table];
      if (failed) return { data: null, error: failed };
      const rows = tableOf(table);
      if (call.op === "insert" || call.op === "upsert") {
        const out: Row[] = [];
        for (const p of Array.isArray(payload) ? payload : [payload]) {
          if (call.op === "upsert" && onConflict.length) {
            const hit = rows.find((r) => onConflict.every((c) => r[c] === p[c]));
            if (hit) {
              Object.assign(hit, p);
              out.push(hit);
              continue;
            }
          }
          const row: Row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...p };
          if (opts.uniques?.[table]?.(row, rows)) {
            return { data: null, error: { code: "23505", message: `duplicate key value violates unique constraint on ${table}` } };
          }
          rows.push(row);
          out.push(row);
        }
        return { data: out.map((r) => ({ ...r })), error: null };
      }
      let hit = rows.filter((r) => filters.every((f) => f(r)));
      if (call.op === "update") for (const r of hit) Object.assign(r, payload);
      if (call.op === "delete") for (const r of hit) rows.splice(rows.indexOf(r), 1);
      hit = [...hit].sort((a, b) => {
        for (const o of orders) {
          const av = a[o.column] ?? null;
          const bv = b[o.column] ?? null;
          if (av === bv) continue;
          if (av === null) return o.nullsFirst ? -1 : 1;
          if (bv === null) return o.nullsFirst ? 1 : -1;
          return (less(av, bv) ? -1 : 1) * (o.ascending ? 1 : -1);
        }
        return 0;
      });
      const count = hit.length;
      if (limit !== null) hit = hit.slice(0, limit);
      return head ? { data: null, error: null, count } : { data: hit.map((r) => ({ ...r })), error: null, count };
    };

    const builder = {
      select(_columns?: string, o?: { count?: string; head?: boolean }) {
        if (o?.head) head = true;
        return builder;
      },
      insert(p: Row | Row[]) {
        call.op = "insert";
        call.values = p;
        payload = p;
        return builder;
      },
      upsert(p: Row | Row[], o?: { onConflict?: string }) {
        call.op = "upsert";
        call.values = p;
        payload = p;
        onConflict = o?.onConflict ? o.onConflict.split(",").map((c) => c.trim()) : [];
        return builder;
      },
      update(p: Row) {
        call.op = "update";
        call.values = p;
        payload = p;
        return builder;
      },
      delete() {
        call.op = "delete";
        return builder;
      },
      eq: (c: string, v: unknown) => filter(`eq:${c}`, (r) => (r[c] ?? null) === v),
      neq: (c: string, v: unknown) => filter(`neq:${c}`, (r) => (r[c] ?? null) !== v),
      is: (c: string, v: null) => filter(`is:${c}`, (r) => (r[c] ?? null) === v),
      not: (c: string, op: string, v: unknown) => {
        if (op !== "is" || v !== null) throw new Error(`fake-db: no not.${op}.${String(v)}`);
        return filter(`not-null:${c}`, (r) => (r[c] ?? null) !== null);
      },
      in: (c: string, vs: readonly unknown[]) => filter(`in:${c}`, (r) => vs.includes(r[c] ?? null)),
      lt: (c: string, v: unknown) => filter(`lt:${c}`, (r) => r[c] != null && less(r[c], v)),
      lte: (c: string, v: unknown) => filter(`lte:${c}`, (r) => r[c] != null && !less(v, r[c])),
      gt: (c: string, v: unknown) => filter(`gt:${c}`, (r) => r[c] != null && less(v, r[c])),
      gte: (c: string, v: unknown) => filter(`gte:${c}`, (r) => r[c] != null && !less(r[c], v)),
      order(column: string, o: { ascending?: boolean; nullsFirst?: boolean } = {}) {
        const ascending = o.ascending ?? true;
        orders.push({ column, ascending, nullsFirst: o.nullsFirst ?? !ascending });
        return builder;
      },
      limit(n: number) {
        limit = n;
        return builder;
      },
      async single() {
        const a = run();
        if (a.error) return { data: null, error: a.error };
        const list = a.data as Row[];
        if (list.length !== 1) return { data: null, error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" } };
        return { data: list[0], error: null };
      },
      async maybeSingle() {
        const a = run();
        if (a.error) return { data: null, error: a.error };
        const list = a.data as Row[];
        if (list.length > 1) return { data: null, error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" } };
        return { data: list[0] ?? null, error: null };
      },
      then<T>(ok: (a: Answer) => T, bad?: (e: unknown) => T) {
        return Promise.resolve().then(run).then(ok, bad);
      },
    };
    return builder;
  }

  async function rpc(name: string, args: Row = {}): Promise<Answer> {
    const fn = opts.rpc?.[name];
    if (!fn) return { data: null, error: { message: `function public.${name} does not exist` } };
    try {
      return { data: fn(args, tables), error: null };
    } catch (e) {
      return { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
    }
  }

  const auth = {
    getUser: async () => ({ data: { user: null }, error: { message: "Auth session missing!" } }),
    ...opts.auth,
  };
  const storage = {
    from: () => ({
      upload: async () => ({ data: null, error: { message: "fake-db: no storage" } }),
      getPublicUrl: (p: string) => ({ data: { publicUrl: `https://fake.storage/${p}` } }),
    }),
  };
  return { client: { from, rpc, auth, storage } as unknown as SupabaseClient, rows: tableOf, calls };
}
```

- [ ] **Step 2: Write the failing test** (`src/lib/audience/__tests__/audience-repo-as.test.ts`)

```ts
/**
 * The audience writes that name their user (spec 2026-12-10 part 2: the build runner writes with the service
 * client, which has no session and no RLS). Real: the repository. Stood in for: the database (`fakeDb`), whose
 * `auth.getUser` throws here, so a function that still asked the session would fail.
 */
import { describe, expect, it } from "vitest";

import { fakeDb } from "@/test/fake-db";

import { createAudience, createAudienceAs, listAudiencesOf, updateAudienceAs } from "../audience-repo";

const BUYER = "00000000-0000-4000-8000-0000000000b1";
const OTHER = "00000000-0000-4000-8000-0000000000c1";
const NO_SESSION = { getUser: async () => { throw new Error("the service client has no session"); } };
const INPUT = { name: "@sierra", type: "personal" as const, platform: "tiktok" as const, mode: "socials" as const };

describe("createAudienceAs", () => {
  it("writes the row for the named user and never asks the session", async () => {
    const db = fakeDb({}, { auth: NO_SESSION });
    const made = await createAudienceAs(db.client, BUYER, INPUT);
    expect(made.user_id).toBe(BUYER);
    expect(db.rows("audiences")).toHaveLength(1);
    expect(db.rows("audiences")[0]!.user_id).toBe(BUYER);
  });

  it("refuses an input the schema refuses, before any write", async () => {
    const db = fakeDb({}, { auth: NO_SESSION });
    await expect(createAudienceAs(db.client, BUYER, { ...INPUT, name: "" })).rejects.toThrow(/invalid audience input/);
    expect(db.rows("audiences")).toHaveLength(0);
  });
});

describe("updateAudienceAs", () => {
  it("updates the named user's row", async () => {
    const db = fakeDb({ audiences: [{ id: "a1", user_id: BUYER, ...INPUT }] }, { auth: NO_SESSION });
    await updateAudienceAs(db.client, BUYER, "a1", { name: "@sierra.new" });
    expect(db.rows("audiences")[0]!.name).toBe("@sierra.new");
    expect(db.rows("audiences")[0]!.user_id).toBe(BUYER);
  });

  it("never touches another user's row, even by its id", async () => {
    const db = fakeDb({ audiences: [{ id: "a1", user_id: OTHER, ...INPUT }] }, { auth: NO_SESSION });
    await expect(updateAudienceAs(db.client, BUYER, "a1", { name: "taken" })).rejects.toThrow(/audiences update failed/);
    expect(db.rows("audiences")[0]!.name).toBe("@sierra");
  });
});

describe("listAudiencesOf", () => {
  it("the virtual audiences, then the named user's rows only", async () => {
    const db = fakeDb(
      { audiences: [{ id: "mine", user_id: BUYER, ...INPUT }, { id: "theirs", user_id: OTHER, ...INPUT }] },
      { auth: NO_SESSION },
    );
    const ids = (await listAudiencesOf(db.client, BUYER)).map((a) => a.id);
    expect(ids).toContain("general");
    expect(ids).toContain("mine");
    expect(ids).not.toContain("theirs");
  });
});

describe("createAudience (a user's session)", () => {
  it("still takes the user from the session, never from the input", async () => {
    const db = fakeDb({}, { auth: { getUser: async () => ({ data: { user: { id: BUYER } }, error: null }) } });
    await createAudience(db.client, { ...INPUT, user_id: OTHER } as never);
    expect(db.rows("audiences")[0]!.user_id).toBe(BUYER);
  });
});
```

- [ ] **Step 3: Run it, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/audience/__tests__/audience-repo-as.test.ts` → FAIL: `createAudienceAs` / `listAudiencesOf` / `updateAudienceAs` are not exported.

- [ ] **Step 4: Implement** in `src/lib/audience/audience-repo.ts`.

After `listAudiences` (ends at line 426), add:

```ts
/**
 * `listAudiences` for a user the caller names: the server's own work (the build runner's service client, which no
 * RLS scopes, would otherwise list every user's rows). The same list, the named user's rows only.
 */
export async function listAudiencesOf(supabase: SupabaseClient, userId: string): Promise<Audience[]> {
  const { data, error } = await supabase
    .from("audiences")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(`audiences list failed: ${error.message}`);
  }

  const userRows: Audience[] = ((data ?? []) as AudienceRow[])
    .filter((row) => !SENTINEL_IDS.has(row.id))
    .map(rowToAudience);

  return [GENERAL_AUDIENCE, ...PRESET_AUDIENCES, ...GENERAL_TEMPLATES, ...userRows];
}
```

Replace the body of `createAudience` (lines 465-489) so it asks the session and hands on, and add `createAudienceAs` after it:

```ts
export async function createAudience(
  supabase: SupabaseClient,
  input: Partial<Audience>,
): Promise<Audience> {
  // CR-01: derive user_id from session, NEVER from input
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("unauthenticated");
  return createAudienceAs(supabase, user.id, input);
}

/**
 * Create an audience row for `userId`, which the caller has already established (a route from its session, the
 * build runner from the claimed build's row). Never reads a session. Validates the writable shape first.
 */
export async function createAudienceAs(
  supabase: SupabaseClient,
  userId: string,
  input: Partial<Audience>,
): Promise<Audience> {
  const parsed = WritableAudienceSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(`invalid audience input: ${parsed.error.message}`);
  }

  const { data, error } = await supabase
    .from("audiences")
    .insert(audienceToRow(input, userId))
    .select("*")
    .single();

  if (error) {
    throw new Error(`audiences create failed: ${error.message}`);
  }

  return rowToAudience(data as AudienceRow);
}
```

Note the order changes for `createAudience`: the session is read before validation now. Validation still runs before any write.

Replace the body of `updateAudience` (lines 574-605) the same way and add `updateAudienceAs` after it:

```ts
export async function updateAudience(
  supabase: SupabaseClient,
  id: string,
  input: Partial<Audience>,
): Promise<Audience> {
  // CR-01: derive user_id from session, NEVER from input
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("unauthenticated");
  return updateAudienceAs(supabase, user.id, id, input);
}

/** Update `userId`'s audience `id` (see `createAudienceAs`). A row of another user is not found: an error. */
export async function updateAudienceAs(
  supabase: SupabaseClient,
  userId: string,
  id: string,
  input: Partial<Audience>,
): Promise<Audience> {
  const parsed = WritableAudienceSchema.partial().safeParse(input);
  if (!parsed.success) {
    throw new Error(`invalid audience update: ${parsed.error.message}`);
  }

  const rowPayload = audienceToRow(input, userId);
  delete rowPayload.user_id; // do NOT overwrite user_id on update
  // No DB trigger maintains updated_at — stamp it here or the row lies about its freshness.
  rowPayload.updated_at = new Date().toISOString();

  const { data, error } = await supabase
    .from("audiences")
    .update(rowPayload)
    .eq("id", id)
    .eq("user_id", userId) // ownership: the service client bypasses RLS, so this filter is the boundary there
    .select("*")
    .single();

  if (error) {
    throw new Error(`audiences update failed: ${error.message}`);
  }

  return rowToAudience(data as AudienceRow);
}
```

- [ ] **Step 5: Run the new test and the repository's existing tests, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/audience/__tests__/audience-repo-as.test.ts src/lib/audience/__tests__` → all green. If an existing test asserted that an invalid input is refused before `getUser` is called, update that one assertion to the new order (session first, then validation) and say so in the commit body.

- [ ] **Step 6: Commit**

```bash
git add src/test/fake-db.ts src/lib/audience/audience-repo.ts src/lib/audience/__tests__/audience-repo-as.test.ts
git commit -m "feat(audience): audience writes that name their user, for the service-client build runner"
```

---

### Task 3: `runCalibration` — the pipeline out of the calibrate route

**Files:**
- Create: `src/lib/audience-next/run-calibration.ts`, `src/lib/audience-next/__tests__/run-calibration.test.ts`
- Modify: `src/app/api/audiences/calibrate/route.ts` (whole file below), `src/app/api/audiences/calibrate/__tests__/route.test.ts:29-34,55,66-68,377`

**Interfaces:**
- Consumes: `createAudienceAs`, `updateAudienceAs`, `listAudiencesOf` (Task 2); `fakeDb` (Task 2).
- Produces:
  - `interface CalibrationRequest { audienceId?: string; handle?: string; type: "personal" | "target"; platform: "tiktok" | "instagram" | "youtube" | "custom"; goalIntent: "grow" | "sell" | "authority" | "nurture"; name: string; description?: string; nicheFallback?: boolean }`
  - `type CalibrationEvent = { event: "status"; data: { message: string } } | { event: "stage"; data: { name: string; status: "active" | "done" } } | { event: "evidence"; data: CalibrationEvidence } | { event: "fallback"; data: { reason: "thin"; message: string } } | { event: "error"; data: { message: string; retry: boolean; unreadable?: true } } | { event: "done"; data: { audience: Audience; reveal: unknown } }`
  - `type CalibrationOutcome = { kind: "done"; audience: Audience } | { kind: "thin" } | { kind: "error"; retry: boolean; unreadable: boolean }`
  - `runCalibration(db: SupabaseClient, userId: string, request: CalibrationRequest, onEvent: (e: CalibrationEvent) => void): Promise<CalibrationOutcome>`

What moves, call by call (route.ts on `33981de1`), and how each names the user once the client may be the service client:

| Route line | Call | In `runCalibration` |
|---|---|---|
| 243-264 | `calibrateFromScrape(…)` with `onStage` / `onEvidence` / `onBundle` | unchanged (no database) |
| 336 | `getOrCreateConnectedAccount(supabase, { userId: user.id, … })` | `(db, { userId, … })`: already names the user |
| 351 | `persistAccountAvatar(createServiceClient(), account, url, supabase)` | `(createServiceClient(), account, url, db)`: by account id |
| 384 | `listAudiences(supabase)` (RLS-scoped only; unscoped on the service client) | `listAudiencesOf(db, userId)` |
| 398 | `updateAudience(supabase, id, input)` (reads the session) | `updateAudienceAs(db, userId, id, input)` |
| 399 | `createAudience(supabase, input)` (reads the session) | `createAudienceAs(db, userId, input)` |
| 424 | `setAudienceAvatar(supabase, id, user.id, url)` | `(db, id, userId, url)`: already names the user |
| 438 | `upsertAccountPosts(supabase, accountId, user.id, …)` | `(db, accountId, userId, …)` |
| 464 | `fillProfileFromBuild(supabase, user.id, …)` | `(db, userId, …)` |
| 479 | `upsertAccountSnapshot(supabase, { userId: user.id, … })` | `(db, { userId, … })` |
| 496 | `touchAccountSynced(supabase, accountId)` | `(db, accountId)`: by account id |
| 507 | `clusterPillarsForAccount(supabase, user.id, accountId)` | `(db, userId, accountId)` |

The route keeps: auth (`getUser`), `noteUsageUser`, the body schema, the free-build gate (:199), the per-IP bucket (:206-212), `metered`, and the SSE stream; its stream sends exactly the events it sent before, in the same order.

- [ ] **Step 1: Write the failing test** (`src/lib/audience-next/__tests__/run-calibration.test.ts`)

```ts
/**
 * runCalibration with the SERVICE client (spec 2026-12-10 part 2, "The pipeline moves out of the route"): every row a
 * build writes lands on the buyer named by the caller, never on a session's user and never on another user, and the
 * events are the ones the calibrate route streams. Real: runCalibration and every repository it calls. Stood in for:
 * the database (`fakeDb`, with no session: `auth.getUser` throws), the scrape + model call (`calibrateFromScrape`,
 * Apify and the LLM), and pillar clustering (a model call).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type FakeDb, type Row } from "@/test/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => h.db.client }));
vi.mock("@/lib/audience/calibration", () => ({ calibrateFromScrape: vi.fn() }));
vi.mock("@/lib/content-pillars/cluster", () => ({ clusterPillarsForAccount: vi.fn(async () => ({ status: "clustered" })) }));

import { calibrateFromScrape } from "@/lib/audience/calibration";

import { runCalibration, type CalibrationEvent } from "../run-calibration";

const calibrate = calibrateFromScrape as unknown as ReturnType<typeof vi.fn>;
const BUYER = "00000000-0000-4000-8000-0000000000b1";
const OTHER = "00000000-0000-4000-8000-0000000000c1";
const NO_SESSION = { getUser: async () => { throw new Error("the service client has no session"); } };
/** A uuid: the audience schema refuses any other `source_account_id`. */
const ACCOUNT_ID = "00000000-0000-4000-8000-0000000000a1";
const ACCOUNT: Row = { id: ACCOUNT_ID, user_id: BUYER, platform: "tiktok", handle: "sierra", display_name: "Sierra", is_primary: true };
const REQUEST = { handle: "sierra", type: "personal" as const, platform: "tiktok" as const, goalIntent: "grow" as const, name: "@sierra", nicheFallback: false };

const bundle = {
  profile: { handle: "sierra", displayName: "Sierra Lane", bio: "", avatarUrl: "", verified: false, followerCount: 1200, followingCount: 10, heartCount: 5000, videoCount: 40 },
  videos: [0, 1, 2].map((i) => ({
    platformVideoId: `739100000000000000${i}`,
    videoUrl: `https://www.tiktok.com/@sierra/video/739100000000000000${i}`,
    caption: `meal prep ${i}`,
    views: 604 + i,
    likes: 10,
    comments: 1,
    shares: 1,
    saves: 1,
    hashtags: ["mealprep"],
    durationSeconds: 20,
    postedAt: new Date(`2026-12-0${i + 1}T10:00:00Z`),
  })),
  subCoverage: "3/3",
};
const EVIDENCE = {
  handle: "sierra", displayName: "Sierra Lane", avatarUrl: "https://cdn.example/s.jpg", followerCount: 1200, heartCount: 5000,
  videoCount: 40, videos: [{ coverUrl: "https://cdn.example/c0.jpg", views: 604 }],
};

function succeeds() {
  calibrate.mockImplementation(async (_input, hooks) => {
    hooks.onStage("scraping");
    hooks.onEvidence(EVIDENCE);
    hooks.onBundle(bundle);
    hooks.onStage("watching");
    hooks.onStage("synthesizing");
    return {
      audience: { name: "@sierra", type: "personal", platform: "tiktok", mode: "socials", signature: { audience: { interest_tags: ["meal prep"] } } },
      reveal: { profile: bundle.profile, posts: [] },
    };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.db = fakeDb({ connected_accounts: [ACCOUNT] }, { auth: NO_SESSION });
});

describe("runCalibration with the service client", () => {
  it("writes the audience, the posts and the snapshot on the buyer it was given", async () => {
    succeeds();
    const outcome = await runCalibration(h.db.client, BUYER, REQUEST, () => {});
    expect(outcome.kind).toBe("done");
    const audiences = h.db.rows("audiences");
    expect(audiences).toHaveLength(1);
    expect(audiences[0]).toMatchObject({ user_id: BUYER, source_account_id: ACCOUNT_ID });
    expect(h.db.rows("account_posts").map((r) => r.user_id)).toEqual([BUYER, BUYER, BUYER]);
    expect(h.db.rows("account_snapshots").map((r) => r.user_id)).toEqual([BUYER]);
    expect(outcome.kind === "done" && outcome.audience.id).toBe(audiences[0]!.id);
  });

  it("never picks up another user's audience as the canonical one, whatever it points at", async () => {
    succeeds();
    h.db = fakeDb(
      {
        connected_accounts: [ACCOUNT],
        audiences: [{ id: "aud-other", user_id: OTHER, name: "@sierra", type: "personal", platform: "tiktok", mode: "socials", is_general: false, is_preset: false, source_account_id: ACCOUNT_ID }],
      },
      { auth: NO_SESSION },
    );
    const outcome = await runCalibration(h.db.client, BUYER, REQUEST, () => {});
    expect(outcome.kind).toBe("done");
    const rows = h.db.rows("audiences");
    expect(rows.find((r) => r.id === "aud-other")).toMatchObject({ user_id: OTHER, name: "@sierra" });
    expect(rows.filter((r) => r.user_id === BUYER)).toHaveLength(1);
  });

  it("emits the route's events in the route's order", async () => {
    succeeds();
    const events: CalibrationEvent[] = [];
    await runCalibration(h.db.client, BUYER, REQUEST, (e) => events.push(e));
    expect(events.map((e) => (e.event === "stage" ? `stage:${e.data.name}:${e.data.status}` : e.event))).toEqual([
      "status",
      "stage:Reading your followers:active",
      "evidence",
      "status",
      "stage:Reading your followers:done",
      "stage:Watching your videos:active",
      "status",
      "stage:Watching your videos:done",
      "stage:Building your audience profile:active",
      "stage:Building your audience profile:done",
      "done",
    ]);
  });

  it("a thin own account with nicheFallback false is an unreadable error, and nothing is written", async () => {
    calibrate.mockResolvedValue({ fallback: "general", reason: "thin" });
    const events: CalibrationEvent[] = [];
    const outcome = await runCalibration(h.db.client, BUYER, REQUEST, (e) => events.push(e));
    expect(outcome).toEqual({ kind: "error", retry: true, unreadable: true });
    expect(events.at(-1)).toEqual({
      event: "error",
      data: { message: "We couldn't read enough from @sierra to build an audience from it.", retry: true, unreadable: true },
    });
    expect(h.db.rows("audiences")).toHaveLength(0);
  });

  it("a thin read with the niche fallback allowed is a fallback (thin)", async () => {
    calibrate.mockResolvedValue({ fallback: "general", reason: "thin" });
    const outcome = await runCalibration(h.db.client, BUYER, { ...REQUEST, nicheFallback: undefined }, () => {});
    expect(outcome).toEqual({ kind: "thin" });
  });

  it("a scrape failure on our side is a retryable error that does not blame the handle", async () => {
    calibrate.mockResolvedValue({ error: "scrape_failed", message: "Apify run timed out" });
    const events: CalibrationEvent[] = [];
    const outcome = await runCalibration(h.db.client, BUYER, REQUEST, (e) => events.push(e));
    expect(outcome).toEqual({ kind: "error", retry: true, unreadable: false });
    expect(events.at(-1)?.event).toBe("error");
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/audience-next/__tests__/run-calibration.test.ts` → FAIL: cannot find module `../run-calibration`.

- [ ] **Step 3: Implement `src/lib/audience-next/run-calibration.ts`**

```ts
/**
 * run-calibration.ts — the audience build's pipeline (spec 2026-12-10 part 2, "The pipeline moves out of the
 * route"): one scrape, the audience row, the account's posts, its snapshot and pillars, as `POST
 * /api/audiences/calibrate` ran them inside its stream until now.
 *
 * Two callers: the calibrate route (a user's session client; `onEvent` writes its SSE frames, unchanged) and the
 * build runner (the SERVICE client; `onEvent` writes progress to `audience_builds`). So every write here names
 * `userId` itself: never a session read (`createAudienceAs`, not `createAudience`) and never a read that only RLS
 * scopes (`listAudiencesOf`, not `listAudiences`).
 *
 * Events, in order, as the route has always streamed them: `status` + `stage` per phase as it begins, `evidence`
 * when the account is in hand, then one of `error`, `fallback`, or the last `stage` done + `done`. After `done`
 * the best-effort work (profile fill, snapshot, sync stamp, pillars) runs before this resolves.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { audienceForAccount } from "@/components/audience/audience-display";
import { upsertAccountSnapshot } from "@/lib/account-metrics/account-metrics-repo";
import { upsertAccountPosts } from "@/lib/account-metrics/account-posts-repo";
import { createAudienceAs, listAudiencesOf, setAudienceAvatar, updateAudienceAs } from "@/lib/audience/audience-repo";
import type { Audience } from "@/lib/audience/audience-types";
import { calibrateFromScrape, type CalibrationEvidence, type CalibrationStage } from "@/lib/audience/calibration";
import { calibrationVocabulary } from "@/lib/audience/calibration-stages";
import { persistAccountAvatar } from "@/lib/connected-accounts/account-media";
import {
  getOrCreateConnectedAccount,
  touchAccountSynced,
  type ConnectedAccount,
} from "@/lib/connected-accounts/connected-accounts-repo";
import { clusterPillarsForAccount } from "@/lib/content-pillars/cluster";
import { fillProfileFromBuild } from "@/lib/guide/profile-from-build";
import { createLogger } from "@/lib/logger";
import { UPSTREAM_LIMIT_MESSAGE } from "@/lib/net/run-failure";
import { apifyFailureKind, type ApifyFailureKind } from "@/lib/scraping/apify-provider";
import { rehostAccountAvatar } from "@/lib/scraping/rehost-cover";
import type { ProfileBundle } from "@/lib/scraping/types";
import { createServiceClient } from "@/lib/supabase/service";

const log = createLogger({ module: "audience.calibrate" });

export interface CalibrationRequest {
  /** A7: the draft audience the form already created; calibration UPDATEs it instead of inserting a second one. */
  audienceId?: string;
  handle?: string;
  type: "personal" | "target";
  platform: "tiktok" | "instagram" | "youtube" | "custom";
  goalIntent: "grow" | "sell" | "authority" | "nurture";
  name: string;
  description?: string;
  /** false: a thin account is unreadable (the funnels), never the niche fallback. */
  nicheFallback?: boolean;
}

export type CalibrationEvent =
  | { event: "status"; data: { message: string } }
  | { event: "stage"; data: { name: string; status: "active" | "done" } }
  | { event: "evidence"; data: CalibrationEvidence }
  | { event: "fallback"; data: { reason: "thin"; message: string } }
  | { event: "error"; data: { message: string; retry: boolean; unreadable?: true } }
  | { event: "done"; data: { audience: Audience; reveal: unknown } };

export type CalibrationOutcome =
  | { kind: "done"; audience: Audience }
  | { kind: "thin" }
  | { kind: "error"; retry: boolean; unreadable: boolean };

/**
 * Stage → user-facing copy. Each fires as its phase BEGINS, so the message on screen is the work actually
 * happening (measured live, @zachking: scrape ~126s, watch+synthesize ~2s after it).
 */
const STAGE_COPY: Record<CalibrationStage, string> = {
  scraping: "Reading your followers…",
  watching: "Watching your videos…",
  synthesizing: "Building your audience profile…",
};

/** The same copy for a run with NO handle: a description, searched as a niche (`calibrationVocabulary`). */
const STAGE_COPY_DESCRIBED: Record<CalibrationStage, string> = {
  scraping: "Searching for videos in that niche…",
  watching: "Watching what performs there…",
  synthesizing: "Building your audience profile…",
};

/**
 * What the creator is told when the account or its videos could not be read. Only a pull that FINISHED and found
 * nothing (`not_found_or_private`) may ask them to check the handle; everything else is ours. "Nothing was charged"
 * is true on every path here: a failed read makes no audience.
 */
function loadFailureMessage(kind: ApifyFailureKind | null, handle: string | undefined, platform: string): string {
  if (kind === "quota") return UPSTREAM_LIMIT_MESSAGE;
  if (!handle) {
    return "Attila couldn't load videos for this niche right now. That's on our side, and nothing was charged. Try again in a few minutes.";
  }
  if (kind === "not_found_or_private") {
    return platform === "instagram"
      ? `We couldn't read @${handle} on Instagram. Check the account is public.`
      : "Calibration failed. Check the handle and try again.";
  }
  return "Attila couldn't load this account's videos right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";
}

/** Our storage copy of a scraped account picture, under `account/<platform>/<handle>`, or null. Never throws. */
async function rehostedPicture(rawUrl: string, platform: "tiktok" | "instagram", handle: string): Promise<string | null> {
  try {
    return await rehostAccountAvatar(createServiceClient(), rawUrl, platform, handle);
  } catch (e) {
    log.warn("audience avatar rehost failed", { err: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

export async function runCalibration(
  db: SupabaseClient,
  userId: string,
  request: CalibrationRequest,
  onEvent: (e: CalibrationEvent) => void,
): Promise<CalibrationOutcome> {
  const { audienceId, handle, type, platform, goalIntent, name, description, nicheFallback } = request;
  // Name the phases after the job this run is actually doing (`handle` is what calibrateFromScrape branches on).
  const { names: stageNames, plan } = calibrationVocabulary(Boolean(handle));
  const stageCopy = handle ? STAGE_COPY : STAGE_COPY_DESCRIBED;
  const fail = (data: { message: string; retry: boolean; unreadable?: true }): CalibrationOutcome => {
    onEvent({ event: "error", data });
    return { kind: "error", retry: data.retry, unreadable: data.unreadable === true };
  };

  try {
    // The raw bundle from the ONE scrape: the posts archive reads it instead of a second Apify run (P4).
    const captured: { bundle: ProfileBundle | null } = { bundle: null };

    const calibrationResult = await calibrateFromScrape(
      { handle, type, platform, goalIntent, name, description, nicheFallback },
      {
        onStage: (stage) => {
          onEvent({ event: "status", data: { message: stageCopy[stage] } });
          // A phase beginning is the previous one's real end.
          const i = plan.indexOf(stageNames[stage]);
          if (i > 0) onEvent({ event: "stage", data: { name: plan[i - 1]!, status: "done" } });
          onEvent({ event: "stage", data: { name: stageNames[stage], status: "active" } });
        },
        // The account and the posts about to be watched, ~2 minutes before the audience they produce.
        onEvidence: (evidence) => onEvent({ event: "evidence", data: evidence }),
        onBundle: (bundle) => {
          captured.bundle = bundle;
        },
      },
    );

    if ("error" in calibrationResult) {
      // Nothing was scraped and the handle is fine: no retry loop that can never succeed.
      if (calibrationResult.error === "platform_unsupported") {
        return fail({ message: calibrationResult.message ?? "That platform can't be read into an audience yet.", retry: false });
      }
      // The account was read fine when synthesis failed: asking for the handle there would be a false accusation.
      const synthesisFailed = calibrationResult.error === "synthesis_failed";
      const kind = apifyFailureKind(calibrationResult.message);
      log.warn(`calibration returned ${calibrationResult.error}`, { detail: calibrationResult.message ?? null, kind });
      return fail({
        message: synthesisFailed
          ? `We read @${handle ?? name} fine — building the audience from it is what failed. Nothing is wrong with the handle; try again.`
          : loadFailureMessage(kind, handle, platform),
        retry: true,
        ...(!synthesisFailed && kind === "not_found_or_private" ? { unreadable: true as const } : {}),
      });
    }

    if ("fallback" in calibrationResult) {
      // The funnels (nicheFallback: false) read a thin account as unreadable, the same frame as a missing one.
      if (nicheFallback === false) {
        return fail({ message: `We couldn't read enough from @${handle ?? name} to build an audience from it.`, retry: true, unreadable: true });
      }
      onEvent({
        event: "fallback",
        data: {
          reason: "thin",
          message: `We couldn't read enough from @${handle ?? name} to calibrate a personal audience, so Attila is using General for now. Try again when your account has more public activity.`,
        },
      });
      return { kind: "thin" };
    }

    // ── Success: persist, then `done` ──────────────────────────────────────────
    const { audience: audienceInput, reveal } = calibrationResult;

    // The connected account this personal read came from. Best-effort: a failure never blocks the audience.
    let connectedAccount: ConnectedAccount | null = null;
    if (type === "personal" && platform !== "custom" && reveal?.profile) {
      try {
        connectedAccount = await getOrCreateConnectedAccount(db, {
          userId,
          platform,
          handle: reveal.profile.handle || handle || name,
          displayName: reveal.profile.displayName || reveal.profile.handle || handle || name,
        });
      } catch (e) {
        log.warn("connect account failed", { err: e instanceof Error ? e.message : String(e) });
      }
      if (connectedAccount) {
        try {
          await persistAccountAvatar(createServiceClient(), connectedAccount, reveal.profile.avatarUrl, db);
        } catch (e) {
          log.warn("account avatar persist failed", { err: e instanceof Error ? e.message : String(e) });
        }
      }
    }

    // Another creator's handle keeps its picture on the audience (spec 2026-12-06 §7); a thin read has none.
    const pictureHandle = reveal?.profile?.handle || handle;
    const picturePlatform = platform === "tiktok" || platform === "instagram" ? platform : null;
    const otherPicture =
      !connectedAccount && picturePlatform && reveal?.profile?.avatarUrl && pictureHandle
        ? rehostedPicture(reveal.profile.avatarUrl, picturePlatform, pictureHandle)
        : null;

    // One connection → ONE canonical audience: re-reading a synced handle updates the audience it manifests as.
    let canonicalId: string | undefined = audienceId;
    if (!canonicalId && type === "personal" && connectedAccount) {
      try {
        canonicalId = audienceForAccount(connectedAccount, await listAudiencesOf(db, userId))?.id;
      } catch (e) {
        log.warn("canonical audience lookup failed", { err: e instanceof Error ? e.message : String(e) });
      }
    }

    let persistedAudience: Audience;
    try {
      const withSource = connectedAccount ? { ...audienceInput, source_account_id: connectedAccount.id } : audienceInput;
      persistedAudience = canonicalId
        ? await updateAudienceAs(db, userId, canonicalId, withSource)
        : await createAudienceAs(db, userId, withSource);
    } catch (e) {
      log.error("audience persist failed", { canonicalId: canonicalId ?? null, err: e instanceof Error ? e.message : String(e) });
      return fail({
        message: "Attila read the account but couldn't save your audience. That's on our side, and nothing was charged. Try again in a few minutes.",
        retry: true,
      });
    }

    if (otherPicture) {
      const url = await otherPicture;
      if (url && (await setAudienceAvatar(db, persistedAudience.id, userId, url))) {
        persistedAudience = { ...persistedAudience, avatar_url: url };
      } else if (url) {
        log.warn("audience avatar write failed", { audienceId: persistedAudience.id });
      }
    }

    // The SAME videos the calibration watched, archived before `done` (the funnel's latest post reads them).
    let postsArchived = false;
    if (connectedAccount && captured.bundle) {
      try {
        await upsertAccountPosts(db, connectedAccount.id, userId, connectedAccount.platform, connectedAccount.handle, captured.bundle.videos);
        postsArchived = true;
      } catch (e) {
        log.warn("posts archive failed", { err: e instanceof Error ? e.message : String(e) });
      }
    }

    // The last phase lands before the run settles; nothing else fires after `synthesizing` begins.
    onEvent({ event: "stage", data: { name: plan[plan.length - 1]!, status: "done" } });
    onEvent({ event: "done", data: { audience: persistedAudience, reveal } });

    // ── Best-effort, after `done` ──────────────────────────────────────────────
    try {
      await fillProfileFromBuild(db, userId, {
        type,
        interestTags: audienceInput.signature?.audience.interest_tags ?? [],
        displayName: reveal?.profile?.displayName ?? null,
      });
    } catch (e) {
      log.warn("profile fill failed", { err: e instanceof Error ? e.message : String(e) });
    }

    if (connectedAccount && reveal?.profile) {
      try {
        await upsertAccountSnapshot(db, {
          accountId: connectedAccount.id,
          userId,
          platform: connectedAccount.platform,
          handle: connectedAccount.handle,
          followerCount: reveal.profile.followerCount,
          followingCount: null,
          heartCount: reveal.profile.heartCount,
          videoCount: reveal.profile.videoCount,
        });
      } catch (e) {
        log.warn("snapshot seed failed", { err: e instanceof Error ? e.message : String(e) });
      }
      // A successful scrape IS a sync.
      try {
        await touchAccountSynced(db, connectedAccount.id);
      } catch (e) {
        log.warn("sync stamp failed", { err: e instanceof Error ? e.message : String(e) });
      }
    }

    if (connectedAccount && postsArchived) {
      try {
        await clusterPillarsForAccount(db, userId, connectedAccount.id);
      } catch (e) {
        log.warn("pillar cluster failed", { err: e instanceof Error ? e.message : String(e) });
      }
    }

    return { kind: "done", audience: persistedAudience };
  } catch (err) {
    return fail({
      message:
        err instanceof Error
          ? err.message
          : "Something went wrong on our side while building your audience. Nothing was charged. Try again in a few minutes.",
      retry: true,
    });
  }
}
```

If `tsc` reports that `audienceInput.signature?.audience` or `reveal.profile` types differ from the route's, keep the route's exact expressions (they compile there today); the types come from `CalibrationResult`.

- [ ] **Step 4: Replace `src/app/api/audiences/calibrate/route.ts`** with:

```ts
/**
 * POST /api/audiences/calibrate — SSE calibration route (AUD-02).
 *
 * The pipeline itself is `runCalibration` (src/lib/audience-next/run-calibration.ts), shared with the server's build
 * runner (spec 2026-12-10 part 2). This route keeps what is the browser's: the session, the body, the free-build gate,
 * the funnel's per-IP bucket, and the stream, which writes every event `runCalibration` emits as one SSE frame:
 *
 *   event: status   — { message } — staged copy
 *   event: stage    — { name, status } — the three steps as they begin and end
 *   event: evidence — the account and the videos about to be watched
 *   event: fallback — { reason: 'thin', message }
 *   event: error    — { message, retry, unreadable? }
 *   event: done     — { audience, reveal } — account_posts is written before it
 *
 * Security (STRIDE T-07-01 – T-07-04): auth first; Zod on the body; sanitizeText on handle/name/description; user_id
 * from the session only; generic error copy; maxDuration 300 for Apify latency.
 */

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { runCalibration } from "@/lib/audience-next/run-calibration";
import { freeBuildRefusal, payingNow } from "@/lib/billing/free-build";
import { clientIpOf } from "@/lib/funnel-next/client-ip";
import { PAY_FIRST_REFUSAL, spendFreeBuild } from "@/lib/funnel-next/ip-bucket";
import { funnelModeOf, funnelOnInRequest } from "@/lib/funnel-next/switch";
import { metered, noteUsageUser } from "@/lib/billing/usage-context";

// Apify runs can take 1-3 minutes — allow max 300s for the serverless function.
export const maxDuration = 300;

function sanitizeText(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\x00-\x1F\x7F]/g, "").trim();
}

const CalibrateSchema = z.object({
  // A7: the draft audience the form already created. When present, calibration
  // UPDATEs this row instead of inserting a second one (no orphan dupe).
  audienceId: z.string().uuid().optional(),
  handle: z.string().max(50).transform(sanitizeText).optional(),
  type: z.enum(["personal", "target"]),
  platform: z.enum(["tiktok", "instagram", "youtube", "custom"]),
  goalIntent: z.enum(["grow", "sell", "authority", "nurture"]),
  name: z.string().min(1).max(80).transform(sanitizeText),
  description: z.string().max(500).transform(sanitizeText).optional(),
  nicheFallback: z.boolean().optional(),
});

function sseHeaders(): HeadersInit {
  return {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  };
}

async function handlePost(request: Request): Promise<Response> {
  const supabase = await createClient();

  // ── (1) Auth gate (CR-01 / T-07-03) ──────────────────────────────────────
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  // The free audience build is outside the meter but still logged against the user (spec rule 8).
  noteUsageUser(user.id, "calibrate");

  // ── (2) Parse + validate body ─────────────────────────────────────────────
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = CalibrateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid_calibration_input" }, { status: 400 });
  }

  // ── (2b) One free build per account without trial or plan (funnel spec 3.3) ─
  const refusal = await freeBuildRefusal(supabase, user);
  if (refusal) return Response.json(refusal, { status: 402 });

  // ── (2c) The funnel's per-IP daily free builds (spec 2026-12-07 handle-first). Only while the funnel is on for
  //    this browser, and only before payment; every build started spends one. Fails open, like rateLimitGuard.
  if (
    funnelOnInRequest(funnelModeOf(process.env.FUNNEL_V2), request.headers.get("cookie")) &&
    !(await payingNow(supabase, user.id)) &&
    (await spendFreeBuild(clientIpOf(request.headers))) === "over"
  ) {
    return Response.json(PAY_FIRST_REFUSAL, { status: 402 });
  }

  // ── (3) SSE stream around the shared pipeline ─────────────────────────────
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          /* stream cancelled — drop frame */
        }
      };
      try {
        await runCalibration(supabase, user.id, parsed.data, (e) => send(e.event, e.data));
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, { headers: sseHeaders() });
}

/** Every model call and scrape this request makes lands in the usage ledger (usage-context.ts). */
export const POST = metered(handlePost);
```

Keep the `funnelOnInRequest(...)` call exactly as it stands on the branch when you make this edit (part 1 gave it a defaulted third argument; do not add one).

- [ ] **Step 5: Point the route test's repository stand-ins at the new names** (`src/app/api/audiences/calibrate/__tests__/route.test.ts`)

Lines 29-34 become:

```ts
vi.mock("@/lib/audience/audience-repo", () => ({
  createAudienceAs: vi.fn(),
  updateAudienceAs: vi.fn(),
  listAudiencesOf: vi.fn(),
  setAudienceAvatar: vi.fn(),
}));
```

Line 55 becomes `import { createAudienceAs, updateAudienceAs, listAudiencesOf } from "@/lib/audience/audience-repo";`, lines 66-68 become:

```ts
const mockCreateAudience = createAudienceAs as ReturnType<typeof vi.fn>;
const mockUpdateAudience = updateAudienceAs as ReturnType<typeof vi.fn>;
const mockListAudiences = listAudiencesOf as ReturnType<typeof vi.fn>;
```

and line 377 (the id is now the third argument: `db, userId, id, input`) becomes:

```ts
    expect(mockUpdateAudience.mock.calls[0]![2]).toBe("aud-existing");
```

Nothing else in the route's tests changes: they read the stream, and the stream is unchanged.

- [ ] **Step 6: Run the new test and every calibrate route test, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/audience-next/__tests__/run-calibration.test.ts src/app/api/audiences/calibrate src/lib/billing/__tests__/metered-wiring.test.ts` → all green (the route's four test files prove the stream emits the same events in the same order, the gates still answer 401 / 400 / 402, and the route is still `metered`).

- [ ] **Step 7: Type-check** — `npx tsc --noEmit -p .` → no errors.

- [ ] **Step 8: Commit**

```bash
git add src/lib/audience-next/run-calibration.ts src/lib/audience-next/__tests__/run-calibration.test.ts src/app/api/audiences/calibrate/route.ts src/app/api/audiences/calibrate/__tests__/route.test.ts
git commit -m "refactor(audience): the calibrate pipeline as runCalibration, every write naming its user"
```

---

### Task 4: Build progress — the row from the run's events, written at most once a second

**Files:**
- Create: `src/lib/funnel-v3/build-progress.ts`, `src/lib/funnel-v3/__tests__/build-progress.test.ts`

**Interfaces:**
- Consumes: `CalibrationEvent` (Task 3), `AudienceBuildRow` (Task 1).
- Produces: `interface BuildProgress { step: number; videos_read: number; avatar_url: string | null; display_name: string | null; latest_cover_url: string | null }`; `progressOfRow(row: AudienceBuildRow): BuildProgress`; `progressAfter(p: BuildProgress, e: CalibrationEvent, plan: readonly string[]): BuildProgress`; `progressWriter(write: (p: BuildProgress) => Promise<void>, opts?: { minGapMs?: number }): { push(p: BuildProgress): void; flush(): Promise<void> }`; `PROGRESS_MIN_GAP_MS = 1000`.

- [ ] **Step 1: Write the failing test** (`src/lib/funnel-v3/__tests__/build-progress.test.ts`)

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CalibrationEvidence } from "@/lib/audience/calibration";
import { CALIBRATION_PLAN } from "@/lib/audience/calibration-stages";

import { progressAfter, progressWriter, type BuildProgress } from "../build-progress";

const NONE: BuildProgress = { step: 0, videos_read: 0, avatar_url: null, display_name: null, latest_cover_url: null };
const PLAN = CALIBRATION_PLAN;
const evidence = (videos: Array<{ coverUrl: string | null }>, extra: Partial<CalibrationEvidence> = {}) => ({
  event: "evidence" as const,
  data: {
    handle: "sierra",
    displayName: "Sierra Lane",
    avatarUrl: "https://cdn.example/s.jpg",
    followerCount: 1,
    heartCount: 1,
    videoCount: 1,
    videos: videos.map((v) => ({ ...v, views: 1 })),
    ...extra,
  } satisfies CalibrationEvidence,
});

describe("progressAfter", () => {
  it("counts the steps done, never back, and all three on done", () => {
    let p = progressAfter(NONE, { event: "stage", data: { name: PLAN[0]!, status: "active" } }, PLAN);
    expect(p.step).toBe(0);
    p = progressAfter(p, { event: "stage", data: { name: PLAN[0]!, status: "done" } }, PLAN);
    expect(p.step).toBe(1);
    p = progressAfter(p, { event: "stage", data: { name: PLAN[1]!, status: "done" } }, PLAN);
    expect(p.step).toBe(2);
    expect(progressAfter(p, { event: "stage", data: { name: PLAN[0]!, status: "done" } }, PLAN).step).toBe(2);
    expect(progressAfter(p, { event: "done", data: { audience: {} as never, reveal: null } }, PLAN).step).toBe(3);
  });

  it("takes the count, the face, the name and the newest cover from the evidence; https only", () => {
    const p = progressAfter(NONE, evidence([{ coverUrl: "https://cdn.example/c0.jpg" }, { coverUrl: null }]), PLAN);
    expect(p).toEqual({ step: 0, videos_read: 2, avatar_url: "https://cdn.example/s.jpg", display_name: "Sierra Lane", latest_cover_url: "https://cdn.example/c0.jpg" });
    const insecure = progressAfter(NONE, evidence([{ coverUrl: "http://cdn.example/c.jpg" }], { avatarUrl: "javascript:alert(1)" }), PLAN);
    expect(insecure.avatar_url).toBeNull();
    expect(insecure.latest_cover_url).toBeNull();
  });

  it("a later, smaller partial never lowers the count or blanks the face", () => {
    const first = progressAfter(NONE, evidence([{ coverUrl: null }, { coverUrl: null }, { coverUrl: null }]), PLAN);
    const later = progressAfter(first, evidence([{ coverUrl: null }], { avatarUrl: "", displayName: "" }), PLAN);
    expect(later.videos_read).toBe(3);
    expect(later.avatar_url).toBe("https://cdn.example/s.jpg");
    expect(later.display_name).toBe("Sierra Lane");
  });

  it("status, error and fallback change nothing", () => {
    expect(progressAfter(NONE, { event: "status", data: { message: "x" } }, PLAN)).toBe(NONE);
    expect(progressAfter(NONE, { event: "error", data: { message: "x", retry: true } }, PLAN)).toBe(NONE);
  });
});

describe("progressWriter", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("writes at most once a second, always the latest, and flushes what is pending", async () => {
    const writes: number[] = [];
    const w = progressWriter(async (p) => {
      writes.push(p.videos_read);
    });
    w.push({ ...NONE, videos_read: 1 });
    w.push({ ...NONE, videos_read: 2 });
    w.push({ ...NONE, videos_read: 3 });
    await vi.advanceTimersByTimeAsync(0);
    expect(writes).toEqual([1]);
    await vi.advanceTimersByTimeAsync(999);
    expect(writes).toEqual([1]);
    await vi.advanceTimersByTimeAsync(1);
    expect(writes).toEqual([1, 3]);
    w.push({ ...NONE, videos_read: 4 });
    await w.flush();
    expect(writes).toEqual([1, 3, 4]);
  });

  it("a failed write never throws into the run", async () => {
    const w = progressWriter(async () => {
      throw new Error("db down");
    });
    w.push(NONE);
    await expect(w.flush()).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/build-progress.test.ts` → FAIL: cannot find module `../build-progress`.

- [ ] **Step 3: Implement `src/lib/funnel-v3/build-progress.ts`**

```ts
/**
 * build-progress.ts — what a running build shows (spec 2026-12-10 part 2, "its `onEvent` writes `step`,
 * `videos_read`, the avatar, the name and the latest cover to the row, at most once a second").
 *
 * `step` is the number of the three steps done (0 to 3), the same count `build-state.ts` turns into the ring's
 * wedges (0, 3, 7, 10). Pictures are kept only when https (the face and the card draw nothing else).
 */
import type { CalibrationEvent } from "@/lib/audience-next/run-calibration";

import type { AudienceBuildRow } from "./builds";

export interface BuildProgress {
  step: number;
  videos_read: number;
  avatar_url: string | null;
  display_name: string | null;
  latest_cover_url: string | null;
}

export const PROGRESS_MIN_GAP_MS = 1000;

const https = (v: unknown): string | null => {
  if (typeof v !== "string" || v === "") return null;
  try {
    return new URL(v).protocol === "https:" ? v : null;
  } catch {
    return null;
  }
};

export function progressOfRow(row: AudienceBuildRow): BuildProgress {
  return {
    step: row.step,
    videos_read: row.videos_read,
    avatar_url: row.avatar_url,
    display_name: row.display_name,
    latest_cover_url: row.latest_cover_url,
  };
}

/** The progress after one event of the run; `plan` is the run's three step names, in order. */
export function progressAfter(p: BuildProgress, e: CalibrationEvent, plan: readonly string[]): BuildProgress {
  if (e.event === "stage" && e.data.status === "done") {
    const done = plan.indexOf(e.data.name) + 1;
    return done > p.step ? { ...p, step: done } : p;
  }
  if (e.event === "done") return { ...p, step: plan.length };
  if (e.event === "evidence") {
    const ev = e.data;
    return {
      ...p,
      videos_read: Math.max(p.videos_read, ev.videos.length),
      avatar_url: https(ev.avatarUrl) ?? p.avatar_url,
      display_name: ev.displayName?.trim() ? ev.displayName.trim().slice(0, 100) : p.display_name,
      latest_cover_url: https(ev.videos[0]?.coverUrl) ?? p.latest_cover_url,
    };
  }
  return p;
}

/**
 * Writes the latest progress at most once every `minGapMs`: the first push at once, later ones folded into one write
 * when the gap ends. `flush` writes what is pending now. A failed write is dropped (the next one carries the state).
 */
export function progressWriter(
  write: (p: BuildProgress) => Promise<void>,
  opts: { minGapMs?: number } = {},
): { push(p: BuildProgress): void; flush(): Promise<void> } {
  const gap = opts.minGapMs ?? PROGRESS_MIN_GAP_MS;
  let last = Number.NEGATIVE_INFINITY;
  let pending: BuildProgress | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();

  const writeNow = () => {
    if (!pending) return;
    const p = pending;
    pending = null;
    last = Date.now();
    chain = chain.then(() => write(p)).catch(() => undefined);
  };

  return {
    push(p) {
      pending = p;
      if (timer) return;
      const wait = last + gap - Date.now();
      if (wait <= 0) writeNow();
      else
        timer = setTimeout(() => {
          timer = null;
          writeNow();
        }, wait);
    },
    async flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      writeNow();
      await chain;
    },
  };
}
```

- [ ] **Step 4: Run it, expect PASS** — same command → green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/funnel-v3/build-progress.ts src/lib/funnel-v3/__tests__/build-progress.test.ts
git commit -m "feat(funnel-v3): a build's progress from its events, written at most once a second"
```

---

### Task 5: The first run's words

**Files:**
- Create: `src/lib/funnel-v3/first-run-words.ts`, `src/lib/funnel-v3/__tests__/first-run-words.test.ts`

**Interfaces:**
- Produces: `FIRST_RUN_WORDS` (every string below; components and mails take their words from here and never type one).

- [ ] **Step 1: Write the failing test** (`src/lib/funnel-v3/__tests__/first-run-words.test.ts`)

```ts
import { describe, expect, it } from "vitest";

import { FIRST_RUN_WORDS as W } from "../first-run-words";

/** Every string the words make, functions called with sample answers. */
function leaves(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (typeof v === "function") {
    const out: string[] = [];
    for (const arg of [9, 1, "sierra", null]) {
      try {
        const s = (v as (a: unknown) => unknown)(arg);
        if (typeof s === "string") out.push(s);
      } catch {
        /* this sample is not this function's */
      }
    }
    return out;
  }
  if (v && typeof v === "object") return Object.values(v).flatMap(leaves);
  return [];
}

describe("FIRST_RUN_WORDS", () => {
  it("never says Simulate or simulate (simulated is the only form)", () => {
    for (const s of leaves(W)) expect(s, s).not.toMatch(/\bsimulate\b/i);
  });

  it("the spec's lines, word for word", () => {
    expect(W.status.startingTrial).toBe("Starting your trial…");
    expect(W.status.building).toBe("Building your audience");
    expect(W.status.read(9)).toBe("Building your audience · 9 videos read");
    expect(W.status.read(1)).toBe("Building your audience · 1 video read");
    expect(W.status.ready).toBe("Your 1,000 simulated viewers are ready");
    expect(W.status.fromNiche).toBe("Building your audience from your niche");
    expect(W.status.thin("sierra")).toBe("We couldn't read @sierra. It may be private or have no posts yet.");
    expect(W.status.failed).toBe("That's on our side. Try again.");
    expect(W.status.stillBuilding).toBe("Still building…");
    expect(W.card.title(W.goal.grow)).toBe("Your first Test · More views");
    expect(W.card.waits).toBe("Runs when your audience is ready");
    expect(W.card.playing).toBe("Playing it to your simulated audience");
    expect(W.upload.title).toBe("Test a video you haven't posted");
    expect(W.upload.afterLatest).toBe("Runs after your latest post");
    expect(W.upload.ready).toBe("Play it to your 1,000 simulated viewers");
    expect(W.toast.trial).toBe("Trial started · $1 paid");
    expect(W.toast.ready).toBe("Your simulated audience is ready");
    expect(W.toast.result).toBe("Your first result is in");
    expect(W.sheet.background).toBe("It keeps building in the background, even if you close Attila. We'll email you when it's ready.");
    expect(W.niche.placeholder).toBe("e.g. busy parents who meal-prep");
    expect(W.confirm.line).toBe("Confirm your email to keep your account");
    expect(W.mail.built("sierra")).toBe("1,000 simulated viewers, built from @sierra's videos.");
    expect(W.mail.otherDevice).toBe("On another device? Use the button in our 'Confirm your email' message to sign in there.");
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/first-run-words.test.ts` → FAIL: cannot find module.

- [ ] **Step 3: Implement `src/lib/funnel-v3/first-run-words.ts`**

```ts
/**
 * first-run-words.ts — every string of funnel v3's first run (spec docs/superpowers/specs/2026-12-10-funnel-v3-first-
 * run-design.md), word for word where the spec gives them. Lines the spec does not give are marked "not in the spec"
 * (plan, "Spec deviations" 7). "Test" for actions and objects; "simulated" only as a describing word.
 */
export const FIRST_RUN_WORDS = {
  goal: { grow: "More views", sell: "More sales" },
  status: {
    startingTrial: "Starting your trial…",
    building: "Building your audience",
    read: (n: number) => `Building your audience · ${n.toLocaleString("en-US")} ${n === 1 ? "video" : "videos"} read`,
    fromNiche: "Building your audience from your niche",
    stillBuilding: "Still building…",
    ready: "Your 1,000 simulated viewers are ready",
    /** Not in the spec: a buyer without an account, before their niche. */
    nicheFirst: "Add your niche to build your audience",
    thin: (handle: string) => `We couldn't read @${handle}. It may be private or have no posts yet.`,
    /** Not in the spec: a niche that found too few videos. */
    nicheThin: "Attila couldn't find enough videos for that niche. Try other words.",
    failed: "That's on our side. Try again.",
  },
  problem: {
    otherHandle: "Use a different @",
    describe: "Describe your niche instead",
    tryAgain: "Try again",
  },
  card: {
    title: (goal: string) => `Your first Test · ${goal}`,
    latestPost: "Your latest post",
    firstVideo: "Your first video",
    waits: "Runs when your audience is ready",
    playing: "Playing it to your simulated audience",
    addOne: "Add one to test it on them",
    open: "Open",
    said: "Attila said",
    watchEnd: "watch to the end",
    got: "It got",
    // TestingCard's words (FUNNEL_WORDS.testing / .upload), as the spec says.
    failed: "The Test didn't finish.",
    tryAgain: "Try again",
    untestable: "We couldn't test your latest post. Upload a video instead.",
    noLatest: "We couldn't find your latest post. Upload it here instead.",
    choose: "Choose a video",
  },
  upload: {
    title: "Test a video you haven't posted",
    afterLatest: "Runs after your latest post",
    ready: "Play it to your 1,000 simulated viewers",
    waits: "Runs when your audience is ready",
    playing: "Playing it to your simulated audience",
    failed: "The upload didn't finish. Try again.",
  },
  niche: {
    title: "What's your niche?",
    label: "Your niche",
    placeholder: "e.g. busy parents who meal-prep",
    submit: "Build my audience",
    account: "Add your account instead",
  },
  toast: {
    trial: "Trial started · $1 paid",
    ready: "Your simulated audience is ready",
    view: "View",
    result: "Your first result is in",
    held: "Runs when your audience is ready",
    /** Not in the spec: a held video's Test finished (its result is in a chat of its own). */
    heldDone: "Your video's result is in",
    library: "Library",
  },
  sheet: {
    building: "Building your audience",
    ready: "Your audience is ready",
    viewers: "1,000",
    viewersWord: "simulated viewers",
    background: "It keeps building in the background, even if you close Attila. We'll email you when it's ready.",
    playing: "Your latest post is playing to them now.",
    /** Not in the spec: a buyer without an account, audience ready, no video yet. */
    readyNoAccount: "Add your first video on Home to play it to them.",
    resultIn: "Your first result is in. It's on Home.",
    lookAround: "Look around",
    done: "Done",
    seeResult: "See your first result",
  },
  confirm: {
    line: "Confirm your email to keep your account",
    action: "Enter code",
    title: "Confirm your email",
    dismiss: "Not now",
    taken: "This email has an account. Sign in to move your trial there.",
    /** Not in the spec's words (the spec says it must be said before they choose). */
    takenNote: "Only your trial moves. Your audience and your first result stay here.",
  },
  sidebar: { building: "Building" },
  mail: {
    subject: "Your audience is ready",
    /** Not in the spec: the inbox preview line. */
    preheader: "1,000 simulated viewers, ready for your first Test.",
    title: "Your audience is ready",
    built: (handle: string | null) =>
      handle ? `1,000 simulated viewers, built from @${handle}'s videos.` : "1,000 simulated viewers, built from your niche.",
    latest: "Open Attila to see what it says about your latest post.",
    button: "See your audience",
    otherDevice: "On another device? Use the button in our 'Confirm your email' message to sign in there.",
  },
} as const;
```

- [ ] **Step 4: Run it, expect PASS** — same command → green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/funnel-v3/first-run-words.ts src/lib/funnel-v3/__tests__/first-run-words.test.ts
git commit -m "feat(funnel-v3): the first run's words"
```

---

### Task 6: Part 2's event names, the lead's new columns, the server step recorder

**Files:**
- Create: `src/lib/funnel-v3/server-steps.ts`, `src/lib/funnel-v3/__tests__/server-steps.test.ts`
- Modify: `src/lib/funnel-v3/events.ts` (the `FunnelV3Step` union), `src/lib/funnel-v3/lead.ts` (`FunnelLeadRow`), `src/lib/funnel-v3/__tests__/events.test.ts` (one case)

**Interfaces:**
- Consumes: part 1's `recordServerEvent`, `trackStep`, `FunnelLeadRow`.
- Produces: `FunnelV3Step` also `"home_first_run" | "trial_ready" | "niche_given" | "first_test_sent" | "first_result_seen" | "email_confirmed"`; `type FunnelV3ServerStep = "build_started" | "build_ready" | "build_failed" | "ready_mail_sent"`; `recordStep(db: SupabaseClient, userId: string, sessionId: string | null, step: FunnelV3ServerStep, payload?: Record<string, unknown>): Promise<void>` (never throws); `FunnelLeadRow` gains `build_id`, `first_test_started_at`, `first_result_id`, `first_result_seen_at`, `ready_mail_at`, `last_seen_at` (each `string | null`).

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-v3/__tests__/server-steps.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { fakeDb } from "@/test/fake-db";

import { recordStep } from "../server-steps";

describe("recordStep", () => {
  it("records funnel_step from the server with the lead's session id and the step", async () => {
    const db = fakeDb();
    await recordStep(db.client, "u1", "11111111-1111-4111-8111-111111111111", "build_ready", { kind: "account", seconds: 140 });
    expect(db.rows("funnel_events")).toEqual([
      expect.objectContaining({
        event: "funnel_step",
        session_id: "11111111-1111-4111-8111-111111111111",
        user_id: "u1",
        origin: "server",
        payload: { kind: "account", seconds: 140, step: "build_ready", flow: "v3" },
      }),
    ]);
  });

  it("a payload cannot overwrite the step or the flow", async () => {
    const db = fakeDb();
    await recordStep(db.client, "u1", null, "build_failed", { step: "x", flow: "y", reason: "thin" });
    expect(db.rows("funnel_events")[0]!.payload).toEqual({ step: "build_failed", flow: "v3", reason: "thin" });
  });
});
```

Add to `src/lib/funnel-v3/__tests__/events.test.ts`, inside its `describe("trackStep", …)`:

```ts
  it("takes part 2's steps", () => {
    trackStep("first_test_sent");
    expect(track).toHaveBeenLastCalledWith("funnel_step", { step: "first_test_sent", flow: "v3" });
  });
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/server-steps.test.ts src/lib/funnel-v3/__tests__/events.test.ts` → FAIL: no `server-steps` module; `tsc` would also refuse `"first_test_sent"` (vitest does not type-check; Step 5 does).

- [ ] **Step 3: Implement**

`src/lib/funnel-v3/server-steps.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

import { recordServerEvent } from "@/lib/analytics/server-event";

/**
 * Part 2's server steps of `funnel_step` (spec part 2, "Events"), with the lead's `funnel_session_id` so they join the
 * browser's. The questions they answer: how long from `trial_started` to `build_ready`, and how many see their first
 * result. Never throws (recordServerEvent's rule).
 */
export type FunnelV3ServerStep = "build_started" | "build_ready" | "build_failed" | "ready_mail_sent";

export function recordStep(
  db: SupabaseClient,
  userId: string,
  sessionId: string | null,
  step: FunnelV3ServerStep,
  payload: Record<string, unknown> = {},
): Promise<void> {
  return recordServerEvent(db, { event: "funnel_step", sessionId, userId, payload: { ...payload, step, flow: "v3" } });
}
```

In `src/lib/funnel-v3/events.ts` replace the union:

```ts
/** Part 1's screens, then part 2's first run (spec part 2, "Events"). */
export type FunnelV3Step =
  | "goal"
  | "account"
  | "locked"
  | "checkout_email"
  | "checkout_card"
  | "home_first_run"
  | "trial_ready"
  | "niche_given"
  | "first_test_sent"
  | "first_result_seen"
  | "email_confirmed";
```

In `src/lib/funnel-v3/lead.ts` add to `FunnelLeadRow`, after `unsubscribed_at`:

```ts
  /** Part 2 (migration 20261210130000): the build, the first Test, the ready mail, the last Home read. */
  build_id: string | null;
  first_test_started_at: string | null;
  first_result_id: string | null;
  first_result_seen_at: string | null;
  ready_mail_at: string | null;
  last_seen_at: string | null;
```

and change its doc line "Part 2 adds its build and mail columns." to "Part 2's columns are the last six."

- [ ] **Step 4: Run them, expect PASS** — same command → green.

- [ ] **Step 5: Type-check** — `npx tsc --noEmit -p .` → no errors (a part 1 object typed as `FunnelLeadRow` with a literal and without the six fields would show here: add the six as `null` there).

- [ ] **Step 6: Commit**

```bash
git add src/lib/funnel-v3/server-steps.ts src/lib/funnel-v3/__tests__/server-steps.test.ts src/lib/funnel-v3/events.ts src/lib/funnel-v3/__tests__/events.test.ts src/lib/funnel-v3/lead.ts
git commit -m "feat(funnel-v3): part 2's steps, the lead's first-run columns, a server step recorder"
```

---

### Task 7: Queue a build (and the webhook queues it)

**Files:**
- Create: `src/lib/funnel-v3/build-queue.ts`, `src/lib/funnel-v3/__tests__/build-queue.test.ts`, `src/lib/funnel-v3/__tests__/on-trial-started.build.test.ts`
- Modify: `src/lib/funnel-v3/on-trial-started.ts`

**Interfaces:**
- Consumes: `AudienceBuildRow`, `BuildGoal` (Task 1); `FunnelLeadRow` (Task 6); part 1's `appUrl` (`@/lib/email/layout`), `onTrialStarted`; `keepAlive` (`@/lib/server/keep-alive`).
- Produces: `type QueueInput = { userId: string; goal: BuildGoal } & ({ kind: "account"; platform: "tiktok" | "instagram"; handle: string } | { kind: "described"; description: string })`; `queueBuild(db, input: QueueInput, now: Date): Promise<AudienceBuildRow>` (idempotent: an active build is returned, never a second one; points `funnel_leads.build_id` at it); `queueBuildFromLead(db, lead: FunnelLeadRow, now: Date): Promise<AudienceBuildRow | null>` (null for a lead without an account); `kickBuild(buildId: string, fetcher?: typeof fetch): Promise<boolean>` (true when the runner answered 202; never throws); `kickBuildLater(buildId: string): void` (the same, kept alive after the response). `onTrialStarted` now queues and kicks the build for a lead with an account.

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-v3/__tests__/build-queue.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

import { kickBuild, queueBuild, queueBuildFromLead } from "../build-queue";
import type { FunnelLeadRow } from "../lead";

const NOW = new Date("2026-12-10T12:00:00Z");
const U = "00000000-0000-4000-8000-0000000000b1";
const ACTIVE = new Set(["queued", "running"]);
/** The migration's partial unique index: one queued or running build per user. */
const oneActive = (row: Row, rows: Row[]) =>
  ACTIVE.has(String(row.status)) && rows.some((r) => r.user_id === row.user_id && ACTIVE.has(String(r.status)));
const leadRow = (over: Partial<FunnelLeadRow> = {}): Row => ({ user_id: U, goal: "sell", platform: "tiktok", handle: "sierra", no_account: false, email: "a@b.co", build_id: null, ...over });

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
});
afterEach(() => vi.unstubAllEnvs());

describe("queueBuild", () => {
  it("queues an account build and points the lead at it", async () => {
    const db = fakeDb({ funnel_leads: [leadRow()] }, { uniques: { audience_builds: oneActive } });
    const b = await queueBuild(db.client, { userId: U, goal: "sell", kind: "account", platform: "tiktok", handle: "sierra" }, NOW);
    expect(b).toMatchObject({ user_id: U, kind: "account", platform: "tiktok", handle: "sierra", description: null, goal: "sell", status: "queued", heartbeat_at: NOW.toISOString() });
    expect(db.rows("funnel_leads")[0]!.build_id).toBe(b.id);
  });

  it("a described build is on the custom platform with no handle", async () => {
    const db = fakeDb({ funnel_leads: [leadRow({ no_account: true, handle: null })] }, { uniques: { audience_builds: oneActive } });
    const b = await queueBuild(db.client, { userId: U, goal: "grow", kind: "described", description: "busy parents who meal-prep" }, NOW);
    expect(b).toMatchObject({ kind: "described", platform: "custom", handle: null, description: "busy parents who meal-prep" });
  });

  it("a second queue while one is active returns that one; no second row", async () => {
    const running: Row = { id: "b-run", user_id: U, kind: "account", platform: "tiktok", handle: "sierra", goal: "grow", status: "running" };
    const db = fakeDb({ funnel_leads: [leadRow()], audience_builds: [running] }, { uniques: { audience_builds: oneActive } });
    const b = await queueBuild(db.client, { userId: U, goal: "grow", kind: "account", platform: "tiktok", handle: "other" }, NOW);
    expect(b.id).toBe("b-run");
    expect(db.rows("audience_builds")).toHaveLength(1);
    expect(db.rows("funnel_leads")[0]!.build_id).toBe("b-run");
  });

  it("a finished build does not block a new one", async () => {
    const thin: Row = { id: "b-thin", user_id: U, kind: "account", platform: "tiktok", handle: "sierra", goal: "grow", status: "thin" };
    const db = fakeDb({ funnel_leads: [leadRow()], audience_builds: [thin] }, { uniques: { audience_builds: oneActive } });
    const b = await queueBuild(db.client, { userId: U, goal: "grow", kind: "account", platform: "instagram", handle: "sierra.ig" }, NOW);
    expect(b.id).not.toBe("b-thin");
    expect(db.rows("audience_builds")).toHaveLength(2);
  });

  it("any other insert error throws", async () => {
    const db = fakeDb({ funnel_leads: [leadRow()] }, { failOn: { audience_builds: { code: "42501", message: "permission denied" } } });
    await expect(queueBuild(db.client, { userId: U, goal: "grow", kind: "account", platform: "tiktok", handle: "s" }, NOW)).rejects.toThrow(/permission denied/);
  });
});

describe("queueBuildFromLead", () => {
  it("builds the lead's account with its goal", async () => {
    const db = fakeDb({ funnel_leads: [leadRow()] }, { uniques: { audience_builds: oneActive } });
    const b = await queueBuildFromLead(db.client, leadRow() as unknown as FunnelLeadRow, NOW);
    expect(b).toMatchObject({ kind: "account", handle: "sierra", platform: "tiktok", goal: "sell" });
  });

  it("nothing for a lead without an account (the niche comes after paying)", async () => {
    const db = fakeDb({ funnel_leads: [leadRow({ no_account: true, handle: null })] });
    expect(await queueBuildFromLead(db.client, leadRow({ no_account: true, handle: null }) as unknown as FunnelLeadRow, NOW)).toBeNull();
    expect(db.rows("audience_builds")).toHaveLength(0);
  });
});

describe("kickBuild", () => {
  it("asks the runner with the cron secret and answers whether it took the build", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 202 }));
    expect(await kickBuild("b1", fetcher as unknown as typeof fetch)).toBe(true);
    expect(fetcher).toHaveBeenCalledWith("https://attilalabs.com/api/builds/run", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer s3cret" },
      body: JSON.stringify({ buildId: "b1" }),
    });
    expect(await kickBuild("b1", (async () => new Response(null, { status: 409 })) as unknown as typeof fetch)).toBe(false);
  });

  it("without CRON_SECRET it sends nothing; a network failure is false, never a throw", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("CRON_SECRET", "");
    const fetcher = vi.fn();
    expect(await kickBuild("b1", fetcher as unknown as typeof fetch)).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect(await kickBuild("b1", (async () => { throw new Error("offline"); }) as unknown as typeof fetch)).toBe(false);
  });
});
```

`src/lib/funnel-v3/__tests__/on-trial-started.build.test.ts`:

```ts
/**
 * onTrialStarted, part 2: the webhook queues the buyer's build and asks the runner for it (spec part 2, "Queued by
 * the webhook when the trial starts for a user with a funnel_leads row"). Real: onTrialStarted, the queue. Stood in
 * for: the database (fakeDb) and the runner's address (fetch).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

import { onTrialStarted } from "../on-trial-started";

const NOW = new Date("2026-12-10T12:00:00Z");
const U = "00000000-0000-4000-8000-0000000000b1";
const fetchMock = vi.fn(async () => new Response(null, { status: 202 }));
const lead = (over: Row = {}): Row => ({ user_id: U, goal: "grow", platform: "tiktok", handle: "sierra", no_account: false, email: "a@b.co", funnel_session_id: null, paid_at: null, build_id: null, ...over });

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("onTrialStarted queues the build", () => {
  it("a lead with an account: one queued build, the lead pointing at it, the runner asked", async () => {
    const db = fakeDb({ funnel_leads: [lead()], user_subscriptions: [{ user_id: U, whop_email: null }] });
    await onTrialStarted(db.client, U, NOW);
    const builds = db.rows("audience_builds");
    expect(builds).toHaveLength(1);
    expect(builds[0]).toMatchObject({ user_id: U, kind: "account", handle: "sierra", status: "queued" });
    expect(db.rows("funnel_leads")[0]!.build_id).toBe(builds[0]!.id);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("https://attilalabs.com/api/builds/run", expect.objectContaining({ body: JSON.stringify({ buildId: builds[0]!.id }) })));
  });

  it("a lead without an account: nothing queued (Home asks for the niche)", async () => {
    const db = fakeDb({ funnel_leads: [lead({ no_account: true, handle: null })], user_subscriptions: [{ user_id: U, whop_email: null }] });
    await onTrialStarted(db.client, U, NOW);
    expect(db.rows("audience_builds")).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a queue failure never fails the grant (part 1's stamps stand)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = fakeDb({ funnel_leads: [lead()], user_subscriptions: [{ user_id: U, whop_email: null }] }, { failOn: { audience_builds: { message: "down" } } });
    await expect(onTrialStarted(db.client, U, NOW)).resolves.toBeUndefined();
    expect(db.rows("funnel_leads")[0]!.paid_at).toBe(NOW.toISOString());
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/build-queue.test.ts src/lib/funnel-v3/__tests__/on-trial-started.build.test.ts` → FAIL: no `build-queue` module; no build queued by `onTrialStarted`.

- [ ] **Step 3: Implement `src/lib/funnel-v3/build-queue.ts`**

```ts
/**
 * build-queue.ts — queueing the buyer's build and asking the runner for it (spec part 2, "Queued … Run by POST
 * /api/builds/run … called right after queueing through after()").
 *
 * Idempotent by the database: the partial unique index (one queued or running build per user) turns a second queue
 * into the existing row. Every queue points `funnel_leads.build_id` at the build Home shows. The runner answers 202
 * once it has claimed the row and runs the build in its own `after()`, so a kick costs the caller one short request.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { appUrl } from "@/lib/email/layout";
import { createLogger } from "@/lib/logger";
import { keepAlive } from "@/lib/server/keep-alive";

import { ACTIVE_BUILD_STATUSES, type AudienceBuildRow, type BuildGoal } from "./builds";
import type { FunnelLeadRow } from "./lead";

const log = createLogger({ module: "funnel-v3.build-queue" });

export type QueueInput = { userId: string; goal: BuildGoal } & (
  | { kind: "account"; platform: "tiktok" | "instagram"; handle: string }
  | { kind: "described"; description: string }
);

const UNIQUE_VIOLATION = "23505";

export async function queueBuild(db: SupabaseClient, input: QueueInput, now: Date): Promise<AudienceBuildRow> {
  const at = now.toISOString();
  const row = {
    user_id: input.userId,
    kind: input.kind,
    platform: input.kind === "account" ? input.platform : "custom",
    handle: input.kind === "account" ? input.handle : null,
    description: input.kind === "described" ? input.description : null,
    goal: input.goal,
    status: "queued",
    heartbeat_at: at,
  };
  const { data, error } = await db.from("audience_builds").insert(row).select("*").single();
  let build: AudienceBuildRow;
  if (error) {
    if ((error as { code?: string }).code !== UNIQUE_VIOLATION) throw new Error(`audience_builds insert failed: ${error.message}`);
    // One is already queued or running: that one is the build.
    const { data: active, error: readError } = await db
      .from("audience_builds")
      .select("*")
      .eq("user_id", input.userId)
      .in("status", [...ACTIVE_BUILD_STATUSES])
      .maybeSingle();
    if (readError || !active) throw new Error(`audience_builds active read failed: ${readError?.message ?? "none found"}`);
    build = active as AudienceBuildRow;
  } else {
    build = data as AudienceBuildRow;
  }
  const { error: leadError } = await db.from("funnel_leads").update({ build_id: build.id, updated_at: at }).eq("user_id", input.userId);
  if (leadError) throw new Error(`funnel_leads build_id write failed: ${leadError.message}`);
  return build;
}

/** The lead's own account, with its goal; null when the lead has no account (the niche is asked on Home). */
export async function queueBuildFromLead(db: SupabaseClient, lead: FunnelLeadRow, now: Date): Promise<AudienceBuildRow | null> {
  if (lead.no_account || !lead.handle || !lead.platform) return null;
  return queueBuild(db, { userId: lead.user_id, goal: lead.goal ?? "grow", kind: "account", platform: lead.platform, handle: lead.handle }, now);
}

/** Asks the runner to claim and run `buildId`. True when it took it (202). Never throws. */
export async function kickBuild(buildId: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    log.error("build kick skipped: CRON_SECRET not set", { buildId });
    return false;
  }
  try {
    const res = await fetcher(appUrl("/api/builds/run"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ buildId }),
    });
    return res.status === 202;
  } catch (e) {
    log.warn("build kick failed (the cron runs it)", { buildId, err: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

/** The kick, kept alive past the response (`after()`); the 15-minute cron runs a build no kick reached. */
export function kickBuildLater(buildId: string): void {
  keepAlive(kickBuild(buildId));
}
```

- [ ] **Step 4: Extend `src/lib/funnel-v3/on-trial-started.ts`.** Add the import `import { kickBuildLater, queueBuildFromLead } from "./build-queue";`, change the doc comment's "Part 2 queues the build here." to "Then the build is queued and the runner asked (part 2).", and add, right after the `await recordServerEvent(…)` call inside the `try`:

```ts
    // Part 2: the buyer's audience builds on the server from now on, the tab open or not. Its own try: a queue that
    // fails leaves the grant and the stamps above as they are; Home's read queues it again.
    try {
      const build = await queueBuildFromLead(db, lead, now);
      if (build) kickBuildLater(build.id);
    } catch (e) {
      console.error("[funnel-v3] build not queued on the grant", e);
    }
```

- [ ] **Step 5: Run the new tests and part 1's `onTrialStarted` tests, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/build-queue.test.ts src/lib/funnel-v3/__tests__/on-trial-started.build.test.ts src/lib/funnel-v3/__tests__/on-trial-started.test.ts src/app/api/webhooks/whop/__tests__` → green. (Part 1's stub has no `.select().single()` after `insert`; its "stamps paid_at" case now logs "build not queued on the grant" and still passes.)

- [ ] **Step 6: Commit**

```bash
git add src/lib/funnel-v3/build-queue.ts src/lib/funnel-v3/__tests__/build-queue.test.ts src/lib/funnel-v3/__tests__/on-trial-started.build.test.ts src/lib/funnel-v3/on-trial-started.ts
git commit -m "feat(funnel-v3): queue the buyer's build on the trial grant and ask the runner for it"
```

---

### Task 8: The ready mail

**Files:**
- Create: `src/lib/funnel-v3/ready-mail.ts`, `src/lib/funnel-v3/__tests__/ready-mail.test.ts`

**Interfaces:**
- Consumes: part 1's `appUrl`, `mailLayout` (`@/lib/email/layout`), `sendMail`, `mailConfigured` (`@/lib/email/send`), `unsubscribeHref` (`@/lib/email/unsubscribe`), `CronJob` (`./cron-jobs`); `FIRST_RUN_WORDS` (Task 5); `recordStep` (Task 6); SQL `pick_ready_mails` (Task 1).
- Produces: `READY_MAIL_QUIET_MS = 120_000`; `interface ReadyLead { user_id: string; email: string; handle: string | null; no_account: boolean; funnel_session_id: string | null; build_id: string }`; `interface ReadyLink { href: string; signsIn: boolean }`; `readyMailContent(lead: Pick<ReadyLead, "handle" | "no_account">, link: ReadyLink, unsubscribe: string | null): { subject: string; html: string; text: string }`; `readyLinkOf(db, userId): Promise<ReadyLink>`; `sendReadyMails(db, now: Date, userId?: string | null): Promise<number>`; `readyMailJob: CronJob` (name `"ready"`).

- [ ] **Step 1: Write the failing test** (`src/lib/funnel-v3/__tests__/ready-mail.test.ts`)

```ts
/**
 * The ready mail (spec part 2, "The ready mail"): its two link kinds, its words, and the 2-minute rule as the SQL
 * function is asked. Real: the content, the link choice, the sender loop, part 1's layout. Stood in for: Resend
 * (`sendMail`), the database and Supabase's auth admin (fakeDb).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

const mail = vi.hoisted(() => ({ configured: true, sent: [] as Array<Record<string, unknown>>, result: { sent: true, id: "m1" } as Record<string, unknown> }));
vi.mock("@/lib/email/send", () => ({
  mailConfigured: () => mail.configured,
  sendMail: async (m: Record<string, unknown>) => {
    mail.sent.push(m);
    return mail.result;
  },
}));

import { FIRST_RUN_WORDS as W } from "../first-run-words";
import { readyLinkOf, readyMailContent, sendReadyMails } from "../ready-mail";

const NOW = new Date("2026-12-10T12:00:00Z");
const U = "00000000-0000-4000-8000-0000000000b1";
const LEAD: Row = { user_id: U, email: "buyer@example.com", handle: "sierra", no_account: false, funnel_session_id: "11111111-1111-4111-8111-111111111111", build_id: "b1" };

function admin(user: Record<string, unknown> | null, hashed: string | null = "HASH123") {
  const generateLink = vi.fn(async () => (hashed ? { data: { properties: { hashed_token: hashed } }, error: null } : { data: null, error: { message: "nope" } }));
  return { generateLink, auth: { admin: { getUserById: async () => ({ data: { user }, error: user ? null : { message: "not found" } }), generateLink } } };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
  vi.stubEnv("CRON_SECRET", "s3cret");
  mail.configured = true;
  mail.sent = [];
  mail.result = { sent: true, id: "m1" };
});
afterEach(() => vi.unstubAllEnvs());

describe("readyMailContent", () => {
  it("own account, signed-in link: the handle's line, the latest-post line, the button; no other-device line", () => {
    const m = readyMailContent({ handle: "sierra", no_account: false }, { href: "https://attilalabs.com/auth/confirm?x", signsIn: true }, "https://u");
    expect(m.subject).toBe("Your audience is ready");
    expect(m.text).toContain(W.mail.built("sierra"));
    expect(m.text).toContain(W.mail.latest);
    expect(m.text).toContain("https://attilalabs.com/auth/confirm?x");
    expect(m.text).not.toContain(W.mail.otherDevice);
  });

  it("not confirmed: /home and the line pointing to the confirm mail", () => {
    const m = readyMailContent({ handle: "sierra", no_account: false }, { href: "https://attilalabs.com/home", signsIn: false }, null);
    expect(m.text).toContain(W.mail.otherDevice);
    expect(m.text).toContain("https://attilalabs.com/home");
  });

  it("from a niche: the niche line, no latest-post line", () => {
    const m = readyMailContent({ handle: null, no_account: true }, { href: "https://attilalabs.com/home", signsIn: false }, null);
    expect(m.text).toContain("1,000 simulated viewers, built from your niche.");
    expect(m.text).not.toContain(W.mail.latest);
  });
});

describe("readyLinkOf", () => {
  it("a confirmed email: a magic link through /auth/confirm, signed in anywhere", async () => {
    const a = admin({ id: U, is_anonymous: false, email: "buyer@example.com", email_confirmed_at: "2026-12-10T11:00:00Z" });
    const db = fakeDb({}, { auth: a.auth });
    expect(await readyLinkOf(db.client, U)).toEqual({
      href: "https://attilalabs.com/auth/confirm?token_hash=HASH123&type=magiclink&next=%2Fhome",
      signsIn: true,
    });
    expect(a.generateLink).toHaveBeenCalledWith({ type: "magiclink", email: "buyer@example.com" });
  });

  it("an anonymous or unconfirmed user: /home, and no link is generated (a magic link would make a NEW user)", async () => {
    for (const user of [{ id: U, is_anonymous: true, email: null }, { id: U, is_anonymous: false, email: "b@x.co", email_confirmed_at: null }]) {
      const a = admin(user);
      expect(await readyLinkOf(fakeDb({}, { auth: a.auth }).client, U)).toEqual({ href: "https://attilalabs.com/home", signsIn: false });
      expect(a.generateLink).not.toHaveBeenCalled();
    }
  });

  it("a link Supabase refuses: /home", async () => {
    const a = admin({ id: U, is_anonymous: false, email: "b@x.co", email_confirmed_at: "2026-12-10T11:00:00Z" }, null);
    expect((await readyLinkOf(fakeDb({}, { auth: a.auth }).client, U)).signsIn).toBe(false);
  });
});

describe("sendReadyMails", () => {
  it("asks for leads not seen for 2 minutes, sends one mail each, records ready_mail_sent", async () => {
    const asked: Row[] = [];
    const a = admin({ id: U, is_anonymous: true, email: null });
    const db = fakeDb({ funnel_leads: [{ ...LEAD, ready_mail_at: NOW.toISOString() }] }, { auth: a.auth, rpc: { pick_ready_mails: (args) => (asked.push(args), [LEAD]) } });
    expect(await sendReadyMails(db.client, NOW, U)).toBe(1);
    expect(asked).toEqual([{ p_seen_before: "2026-12-10T11:58:00.000Z", p_user: U }]);
    // Resend's idempotency key: one ready mail per build, whatever the retries.
    expect(mail.sent[0]).toMatchObject({ to: "buyer@example.com", tag: "ready", key: `ready/${U}/b1`, subject: "Your audience is ready" });
    expect(db.rows("funnel_events")[0]).toMatchObject({ event: "funnel_step", payload: { step: "ready_mail_sent", flow: "v3", signsIn: false } });
  });

  it("a failed send un-stamps the lead for the cron's next run", async () => {
    mail.result = { sent: false, reason: "error" };
    const db = fakeDb({ funnel_leads: [{ ...LEAD, ready_mail_at: NOW.toISOString() }] }, { auth: admin(null).auth, rpc: { pick_ready_mails: () => [LEAD] } });
    expect(await sendReadyMails(db.client, NOW)).toBe(0);
    expect(db.rows("funnel_leads")[0]!.ready_mail_at).toBeNull();
  });

  it("without the mail key nothing is picked (so nothing is stamped)", async () => {
    mail.configured = false;
    const pick = vi.fn(() => [LEAD]);
    const db = fakeDb({}, { rpc: { pick_ready_mails: pick } });
    expect(await sendReadyMails(db.client, NOW)).toBe(0);
    expect(pick).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/ready-mail.test.ts` → FAIL: no `ready-mail` module.

- [ ] **Step 3: Implement `src/lib/funnel-v3/ready-mail.ts`**

```ts
/**
 * ready-mail.ts — "Your audience is ready" (spec part 2, "The ready mail"). Sent once when a build ends `done`, only
 * if Home was not seen in the last 2 minutes (someone watching gets the toast instead). The runner sends its buyer's;
 * the 15-minute cron sends any it missed. Pick and stamp are one SQL statement (`pick_ready_mails`); a failed send
 * un-stamps the lead for the next run. `thin` / `failed` builds send nothing (the function picks `done` only).
 *
 * The button: a confirmed email gets a sign-in link (Supabase admin `generateLink` type `magiclink`, its
 * `hashed_token` → /auth/confirm), so it opens Attila signed in anywhere. An unconfirmed one cannot: `generateLink`
 * needs a user who already has that email, and a magic link for an unknown email makes a NEW user without the plan.
 * Then the button goes to /home (the browser they paid in is still signed in), with one line about the confirm mail.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { appUrl, mailLayout } from "@/lib/email/layout";
import { mailConfigured, sendMail } from "@/lib/email/send";
import { unsubscribeHref } from "@/lib/email/unsubscribe";

import type { CronJob } from "./cron-jobs";
import { FIRST_RUN_WORDS } from "./first-run-words";
import { recordStep } from "./server-steps";

const W = FIRST_RUN_WORDS.mail;

/** Home seen this recently: the buyer is watching; the toast says it, not a mail. */
export const READY_MAIL_QUIET_MS = 2 * 60_000;

export interface ReadyLead {
  user_id: string;
  email: string;
  handle: string | null;
  no_account: boolean;
  funnel_session_id: string | null;
  build_id: string;
}

export interface ReadyLink {
  href: string;
  signsIn: boolean;
}

export function readyMailContent(
  lead: Pick<ReadyLead, "handle" | "no_account">,
  link: ReadyLink,
  unsubscribe: string | null,
): { subject: string; html: string; text: string } {
  const handle = lead.no_account ? null : lead.handle;
  const lines = [W.built(handle), ...(handle ? [W.latest] : []), ...(link.signsIn ? [] : [W.otherDevice])];
  const { html, text } = mailLayout({
    preheader: W.preheader,
    title: W.title,
    lines,
    button: { label: W.button, href: link.href },
    footer: { unsubscribeHref: unsubscribe },
  });
  return { subject: W.subject, html, text };
}

export async function readyLinkOf(db: SupabaseClient, userId: string): Promise<ReadyLink> {
  const home: ReadyLink = { href: appUrl("/home"), signsIn: false };
  try {
    const { data, error } = await db.auth.admin.getUserById(userId);
    const user = error ? null : data.user;
    const email = user && user.is_anonymous !== true && user.email && user.email_confirmed_at ? user.email : null;
    if (!email) return home;
    const { data: link, error: linkError } = await db.auth.admin.generateLink({ type: "magiclink", email });
    const hashed = link?.properties?.hashed_token;
    if (linkError || !hashed) return home;
    return {
      href: appUrl(`/auth/confirm?token_hash=${encodeURIComponent(hashed)}&type=magiclink&next=${encodeURIComponent("/home")}`),
      signsIn: true,
    };
  } catch {
    return home;
  }
}

/** Sends what is due now; `userId` narrows it to one buyer (the runner). Answers how many went out. */
export async function sendReadyMails(db: SupabaseClient, now: Date, userId: string | null = null): Promise<number> {
  if (!mailConfigured()) return 0;
  const { data, error } = await db.rpc("pick_ready_mails", {
    p_seen_before: new Date(now.getTime() - READY_MAIL_QUIET_MS).toISOString(),
    p_user: userId,
  });
  if (error) throw new Error(`pick_ready_mails: ${error.message}`);
  let sent = 0;
  for (const lead of (data ?? []) as ReadyLead[]) {
    const link = await readyLinkOf(db, lead.user_id);
    const unsubscribe = unsubscribeHref(lead.user_id);
    const { subject, html, text } = readyMailContent(lead, link, unsubscribe);
    // `key`: Resend's idempotency key (part 1's sender), one mail per build even when a run is retried.
    const r = await sendMail({ to: lead.email, subject, html, text, tag: "ready", key: `ready/${lead.user_id}/${lead.build_id}`, unsubscribeHref: unsubscribe });
    if (r.sent) {
      sent += 1;
      await recordStep(db, lead.user_id, lead.funnel_session_id, "ready_mail_sent", { signsIn: link.signsIn });
    } else {
      await db.from("funnel_leads").update({ ready_mail_at: null }).eq("user_id", lead.user_id);
    }
  }
  return sent;
}

export const readyMailJob: CronJob = {
  name: "ready",
  run: (db, now) => sendReadyMails(db, now),
};
```

- [ ] **Step 4: Run it, expect PASS** — same command → green. (If part 1's `mailLayout` writes its text version differently from what these `toContain` checks expect, read `layout.ts` and assert on the `text` it actually returns; the lines and the button's address must be in it.)

- [ ] **Step 5: Commit**

```bash
git add src/lib/funnel-v3/ready-mail.ts src/lib/funnel-v3/__tests__/ready-mail.test.ts
git commit -m "feat(funnel-v3): the ready mail, a sign-in link when the email is confirmed"
```

---

### Task 9: The build runner and `POST /api/builds/run`

**Files:**
- Create: `src/lib/funnel-v3/build-runner.ts`, `src/app/api/builds/run/route.ts`, `src/lib/funnel-v3/__tests__/build-runner.test.ts`, `src/app/api/builds/run/__tests__/route.test.ts`
- Modify: `vercel.json` (`functions`)

**Interfaces:**
- Consumes: `runCalibration`, `CalibrationRequest`, `CalibrationOutcome` (Task 3); `progressAfter`, `progressOfRow`, `progressWriter` (Task 4); `AudienceBuildRow`, `BUILD_MAX_ATTEMPTS` (Task 1); `readLead`, `recordStep` (Task 6); `sendReadyMails` (Task 8); `nameFromDescription` (`@/lib/audience-next/build-request`); `calibrationVocabulary`; `verifyCronAuth`; `keepAlive`; `metered`, `noteUsageUser`.
- Produces: `HEARTBEAT_MS = 30_000`; `type RunResult = BuildStatus | "superseded"`; `calibrationRequestOf(row: AudienceBuildRow): CalibrationRequest`; `claimBuild(db, buildId): Promise<AudienceBuildRow | null>`; `runClaimedBuild(db, row, deps?: { now?: () => Date; heartbeatMs?: number }): Promise<RunResult>`; `runQueuedBuild(db, buildId, deps?): Promise<RunResult | "not_claimed">`; `POST /api/builds/run` `{ buildId }` with `Authorization: Bearer $CRON_SECRET` → 202 `{ claimed: true }` (the run continues after the response) / 409 `{ claimed: false }` / 400 / 401 / 500.

What the runner writes, all with the service client and the build's own `user_id`: progress (`step`, `videos_read`, `avatar_url`, `display_name`, `latest_cover_url`, `heartbeat_at`) at most once a second and a heartbeat every 30 s, both only while the row is still `running`; on `done` the row, `user_settings.last_audience_id` (spec deviation 8), `build_ready`, then the ready mail; on a thin or unreadable account `thin` + `build_failed`; on our failure `queued` again (attempts < 2: the cron starts it) or `failed` + `build_failed`. The free-build gate and the per-IP bucket are not run: this build is paid.

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-v3/__tests__/build-runner.test.ts`:

```ts
/**
 * The build runner (spec part 2, "Run by POST /api/builds/run"). Real: the runner, runCalibration and every
 * repository, the progress writer, the events. Stood in for: the database (fakeDb; `claim_audience_build` as the
 * migration's one UPDATE … WHERE status = 'queued', which Postgres runs atomically: here a synchronous check-and-set),
 * the scrape + model (`calibrateFromScrape`), pillar clustering (a model call), Resend.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type FakeDb, type Row } from "@/test/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, picks: [] as Row[] }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => h.db.client }));
vi.mock("@/lib/audience/calibration", () => ({ calibrateFromScrape: vi.fn() }));
vi.mock("@/lib/content-pillars/cluster", () => ({ clusterPillarsForAccount: vi.fn(async () => ({ status: "clustered" })) }));
vi.mock("@/lib/email/send", () => ({ mailConfigured: () => true, sendMail: async () => ({ sent: true, id: "m" }) }));

import { calibrateFromScrape } from "@/lib/audience/calibration";

import { calibrationRequestOf, runQueuedBuild } from "../build-runner";
import type { AudienceBuildRow } from "../builds";

const calibrate = calibrateFromScrape as unknown as ReturnType<typeof vi.fn>;
const BUYER = "00000000-0000-4000-8000-0000000000b1";
const ID = "00000000-0000-4000-8000-0000000000c1";
const NO_SESSION = { getUser: async () => { throw new Error("no session on the service client"); } };

const build = (over: Row = {}): Row => ({
  id: ID, user_id: BUYER, kind: "account", platform: "tiktok", handle: "sierra", description: null, goal: "grow",
  status: "queued", step: 0, videos_read: 0, avatar_url: null, display_name: null, latest_cover_url: null,
  audience_id: null, error: null, attempts: 0, heartbeat_at: "2026-12-10T11:59:00Z", started_at: null, finished_at: null,
  created_at: "2026-12-10T11:59:00Z", ...over,
});

function db(seedBuild: Row = build()) {
  h.picks = [];
  h.db = fakeDb(
    {
      audience_builds: [seedBuild],
      funnel_leads: [{ user_id: BUYER, email: "a@b.co", handle: "sierra", funnel_session_id: "11111111-1111-4111-8111-111111111111", build_id: ID }],
      // A uuid: the audience schema refuses any other `source_account_id`.
      connected_accounts: [{ id: "00000000-0000-4000-8000-0000000000a1", user_id: BUYER, platform: "tiktok", handle: "sierra", display_name: "Sierra", is_primary: true }],
    },
    {
      auth: NO_SESSION,
      rpc: {
        claim_audience_build: (args, tables) => {
          const row = (tables.get("audience_builds") ?? []).find((r) => r.id === args.p_id && r.status === "queued");
          if (!row) return [];
          Object.assign(row, { status: "running", attempts: Number(row.attempts) + 1, started_at: "2026-12-10T12:00:00Z", heartbeat_at: "2026-12-10T12:00:00Z" });
          return [{ ...row }];
        },
        pick_ready_mails: (args) => (h.picks.push(args), []),
      },
    },
  );
  return h.db;
}

const bundle = {
  profile: { handle: "sierra", displayName: "Sierra Lane", bio: "", avatarUrl: "", verified: false, followerCount: 1, followingCount: 1, heartCount: 1, videoCount: 3 },
  videos: [0, 1].map((i) => ({
    platformVideoId: `73910000000000000${i}`, videoUrl: `https://www.tiktok.com/@sierra/video/73910000000000000${i}`, caption: "c",
    views: 604, likes: 1, comments: 1, shares: 1, saves: 1, hashtags: [], durationSeconds: 20, postedAt: new Date("2026-12-08T10:00:00Z"),
  })),
  subCoverage: "2/2",
};

function succeeds(during?: () => void) {
  calibrate.mockImplementation(async (_input, hooks) => {
    hooks.onStage("scraping");
    hooks.onEvidence({
      handle: "sierra", displayName: "Sierra Lane", avatarUrl: "https://cdn.example/s.jpg", followerCount: 1, heartCount: 1, videoCount: 3,
      videos: Array.from({ length: 12 }, (_, i) => ({ coverUrl: `https://cdn.example/c${i}.jpg`, views: 1 })),
    });
    hooks.onBundle(bundle);
    hooks.onStage("watching");
    hooks.onStage("synthesizing");
    during?.();
    return { audience: { name: "@sierra", type: "personal", platform: "tiktok", mode: "socials" }, reveal: { profile: bundle.profile, posts: [] } };
  });
}

const steps = () => h.db.rows("funnel_events").map((e) => (e.payload as { step: string }).step);

beforeEach(() => vi.clearAllMocks());

describe("calibrationRequestOf", () => {
  it("an own account: personal, its platform, the goal, never the niche fallback", () => {
    expect(calibrationRequestOf(build({ goal: "sell" }) as unknown as AudienceBuildRow)).toEqual({
      handle: "sierra", type: "personal", platform: "tiktok", goalIntent: "sell", name: "@sierra", nicheFallback: false,
    });
  });
  it("a niche: the described path", () => {
    expect(calibrationRequestOf(build({ kind: "described", platform: "custom", handle: null, description: "busy parents who meal-prep" }) as unknown as AudienceBuildRow)).toEqual({
      description: "busy parents who meal-prep", type: "target", platform: "custom", goalIntent: "grow", name: "busy parents who meal-prep",
    });
  });
});

describe("runQueuedBuild", () => {
  it("two callers at once: one runs the build, the other takes nothing", async () => {
    db();
    succeeds();
    const results = await Promise.all([runQueuedBuild(h.db.client, ID), runQueuedBuild(h.db.client, ID)]);
    expect(results.sort()).toEqual(["done", "not_claimed"]);
    expect(calibrate).toHaveBeenCalledTimes(1);
  });

  it("done: the row carries the progress and the audience; the audience is the buyer's and the one new chats use", async () => {
    db();
    succeeds();
    expect(await runQueuedBuild(h.db.client, ID)).toBe("done");
    const row = h.db.rows("audience_builds")[0]!;
    const audience = h.db.rows("audiences")[0]!;
    expect(audience.user_id).toBe(BUYER);
    expect(row).toMatchObject({
      status: "done", step: 3, videos_read: 12, avatar_url: "https://cdn.example/s.jpg", display_name: "Sierra Lane",
      latest_cover_url: "https://cdn.example/c0.jpg", audience_id: audience.id, attempts: 1, error: null,
    });
    expect(row.finished_at).toBeTruthy();
    expect(h.db.rows("user_settings")).toEqual([expect.objectContaining({ user_id: BUYER, last_audience_id: audience.id })]);
    expect(steps()).toEqual(["build_started", "build_ready"]);
    expect(h.picks).toEqual([expect.objectContaining({ p_user: BUYER })]);
  });

  it("a thin or unreadable account: thin, build_failed, no mail", async () => {
    db();
    calibrate.mockResolvedValue({ fallback: "general", reason: "thin" });
    expect(await runQueuedBuild(h.db.client, ID)).toBe("thin");
    expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "thin", error: "unreadable" });
    expect(steps()).toEqual(["build_started", "build_failed"]);
    expect(h.picks).toEqual([]);
  });

  it("our failure: queued again once (the cron starts it), then failed", async () => {
    db();
    calibrate.mockResolvedValue({ error: "scrape_failed", message: "Apify run failed" });
    expect(await runQueuedBuild(h.db.client, ID)).toBe("queued");
    expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "queued", attempts: 1, error: "ours", finished_at: null });
    expect(await runQueuedBuild(h.db.client, ID)).toBe("failed");
    expect(h.db.rows("audience_builds")[0]).toMatchObject({ status: "failed", attempts: 2, error: "ours" });
    expect(steps()).toEqual(["build_started", "build_failed"]);
  });

  it("a build the cron took back while it ran is left as the cron left it", async () => {
    db();
    succeeds(() => {
      h.db.rows("audience_builds")[0]!.status = "failed";
    });
    expect(await runQueuedBuild(h.db.client, ID)).toBe("superseded");
    expect(h.db.rows("audience_builds")[0]!.status).toBe("failed");
    expect(steps()).toEqual(["build_started"]);
  });
});
```

`src/app/api/builds/run/__tests__/route.test.ts`:

```ts
/** @vitest-environment node */
/**
 * POST /api/builds/run — internal, the cron's secret. Real: the route, the claim's use, the runner. Stood in for: the
 * database (fakeDb, its claim as in build-runner.test.ts) and the scrape + model.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type FakeDb } from "@/test/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => h.db.client }));
vi.mock("@/lib/audience/calibration", () => ({ calibrateFromScrape: vi.fn(async () => ({ fallback: "general", reason: "thin" })) }));
vi.mock("@/lib/email/send", () => ({ mailConfigured: () => false, sendMail: vi.fn() }));

import { POST } from "../route";

const ID = "00000000-0000-4000-8000-0000000000c1";
const call = (body: unknown, secret: string | null = "s3cret") =>
  POST(new Request("http://localhost/api/builds/run", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret ? { Authorization: `Bearer ${secret}` } : {}) },
    body: JSON.stringify(body),
  }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  h.db = fakeDb(
    { audience_builds: [{ id: ID, user_id: "u1", kind: "account", platform: "tiktok", handle: "sierra", goal: "grow", status: "queued", step: 0, videos_read: 0, attempts: 0 }] },
    {
      rpc: {
        claim_audience_build: (args, tables) => {
          const row = (tables.get("audience_builds") ?? []).find((r) => r.id === args.p_id && r.status === "queued");
          if (!row) return [];
          Object.assign(row, { status: "running", attempts: Number(row.attempts) + 1 });
          return [{ ...row }];
        },
      },
    },
  );
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/builds/run", () => {
  it("401 without the cron secret", async () => {
    expect((await call({ buildId: ID }, null)).status).toBe(401);
    expect((await call({ buildId: ID }, "wrong")).status).toBe(401);
  });

  it("400 without a build id", async () => {
    expect((await call({ buildId: "not-a-uuid" })).status).toBe(400);
  });

  it("202 once claimed, and the build runs after the answer", async () => {
    const res = await call({ buildId: ID });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ claimed: true, buildId: ID });
    await vi.waitFor(() => expect(h.db.rows("audience_builds")[0]!.status).toBe("thin"));
  });

  it("409 when the build is not queued (already running, or done)", async () => {
    h.db.rows("audience_builds")[0]!.status = "running";
    const res = await call({ buildId: ID });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ claimed: false });
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/build-runner.test.ts src/app/api/builds/run` → FAIL: modules missing.

- [ ] **Step 3: Implement `src/lib/funnel-v3/build-runner.ts`**

```ts
/**
 * build-runner.ts — runs one queued audience build on the server (spec part 2, "The build runs on the server").
 *
 * The claim is one SQL statement (`claim_audience_build`: UPDATE … SET status = 'running' WHERE id = $1 AND status =
 * 'queued' RETURNING), so two callers never run one build twice. The run is `runCalibration` with the service client
 * and the build's own user. Its events become the row's progress, written at most once a second, and a heartbeat
 * every 30 s tells the cron it is alive. Every write after the claim is guarded by `status = 'running'`: a build the
 * cron took back (stalled) is left as the cron left it.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { nameFromDescription } from "@/lib/audience-next/build-request";
import { runCalibration, type CalibrationOutcome, type CalibrationRequest } from "@/lib/audience-next/run-calibration";
import { calibrationVocabulary } from "@/lib/audience/calibration-stages";
import { createLogger } from "@/lib/logger";

import { progressAfter, progressOfRow, progressWriter, type BuildProgress } from "./build-progress";
import { BUILD_MAX_ATTEMPTS, type AudienceBuildRow, type BuildStatus } from "./builds";
import { readLead } from "./lead";
import { sendReadyMails } from "./ready-mail";
import { recordStep } from "./server-steps";

const log = createLogger({ module: "funnel-v3.build-runner" });

export const HEARTBEAT_MS = 30_000;

/** `superseded`: the row stopped being `running` while this run worked (the cron's recovery took it back). */
export type RunResult = BuildStatus | "superseded";

export interface RunnerDeps {
  now?: () => Date;
  heartbeatMs?: number;
}

/** The pipeline's request for a build row: an own account (never the niche fallback), or a niche (described). */
export function calibrationRequestOf(row: AudienceBuildRow): CalibrationRequest {
  if (row.kind === "account" && row.handle && (row.platform === "tiktok" || row.platform === "instagram")) {
    return { handle: row.handle, type: "personal", platform: row.platform, goalIntent: row.goal, name: `@${row.handle}`, nicheFallback: false };
  }
  const description = row.description ?? "";
  return { description, type: "target", platform: "custom", goalIntent: row.goal, name: nameFromDescription(description) };
}

export async function claimBuild(db: SupabaseClient, buildId: string): Promise<AudienceBuildRow | null> {
  const { data, error } = await db.rpc("claim_audience_build", { p_id: buildId });
  if (error) throw new Error(`claim_audience_build: ${error.message}`);
  return ((data ?? []) as AudienceBuildRow[])[0] ?? null;
}

export async function runClaimedBuild(db: SupabaseClient, row: AudienceBuildRow, deps: RunnerDeps = {}): Promise<RunResult> {
  const clock = deps.now ?? (() => new Date());
  const lead = await readLead(db, row.user_id).catch(() => null);
  const session = lead?.funnel_session_id ?? null;
  if (row.attempts === 1) await recordStep(db, row.user_id, session, "build_started", { kind: row.kind });

  const { plan } = calibrationVocabulary(row.kind === "account");
  let progress: BuildProgress = progressOfRow(row);
  const writer = progressWriter(async (p) => {
    const { error } = await db
      .from("audience_builds")
      .update({ ...p, heartbeat_at: clock().toISOString() })
      .eq("id", row.id)
      .eq("status", "running");
    if (error) log.warn("progress write failed", { buildId: row.id, error: error.message });
  });
  const beat = setInterval(() => {
    void db
      .from("audience_builds")
      .update({ heartbeat_at: clock().toISOString() })
      .eq("id", row.id)
      .eq("status", "running")
      .then(
        () => undefined,
        () => undefined,
      );
  }, deps.heartbeatMs ?? HEARTBEAT_MS);

  let outcome: CalibrationOutcome;
  try {
    outcome = await runCalibration(db, row.user_id, calibrationRequestOf(row), (e) => {
      progress = progressAfter(progress, e, plan);
      writer.push(progress);
    });
  } catch (e) {
    log.error("build run threw", { buildId: row.id, err: e instanceof Error ? e.message : String(e) });
    outcome = { kind: "error", retry: true, unreadable: false };
  } finally {
    clearInterval(beat);
    await writer.flush();
  }
  return finishBuild(db, row, outcome, session, clock());
}

async function finishBuild(
  db: SupabaseClient,
  row: AudienceBuildRow,
  outcome: CalibrationOutcome,
  session: string | null,
  now: Date,
): Promise<RunResult> {
  const at = now.toISOString();
  /** The last write of this run; false when the row is no longer `running` (taken back meanwhile). */
  const settle = async (patch: Record<string, unknown>): Promise<boolean> => {
    const { data, error } = await db
      .from("audience_builds")
      .update({ ...patch, heartbeat_at: at })
      .eq("id", row.id)
      .eq("status", "running")
      .select("id");
    if (error) throw new Error(`audience_builds settle failed: ${error.message}`);
    if ((data ?? []).length === 0) {
      log.warn("build settled elsewhere (recovered while it ran)", { buildId: row.id });
      return false;
    }
    return true;
  };

  if (outcome.kind === "done") {
    if (!(await settle({ status: "done", step: 3, audience_id: outcome.audience.id, finished_at: at, error: null }))) return "superseded";
    // The audience new chats use, as the guided build makes it in the browser (spec deviation 8).
    const { error } = await db
      .from("user_settings")
      .upsert({ user_id: row.user_id, last_audience_id: outcome.audience.id }, { onConflict: "user_id" });
    if (error) log.warn("last audience not set", { buildId: row.id, error: error.message });
    const started = Date.parse(row.started_at ?? row.created_at);
    await recordStep(db, row.user_id, session, "build_ready", {
      kind: row.kind,
      seconds: Number.isFinite(started) ? Math.round((now.getTime() - started) / 1000) : null,
    });
    try {
      await sendReadyMails(db, now, row.user_id);
    } catch (e) {
      log.warn("ready mail not sent now (the cron sends it)", { buildId: row.id, err: e instanceof Error ? e.message : String(e) });
    }
    return "done";
  }

  if (outcome.kind === "thin" || outcome.unreadable) {
    if (!(await settle({ status: "thin", finished_at: at, error: outcome.kind === "thin" ? "thin" : "unreadable" }))) return "superseded";
    await recordStep(db, row.user_id, session, "build_failed", { kind: row.kind, reason: "thin" });
    return "thin";
  }

  // Ours: once more while an attempt is left (the cron starts a queued row after 2 minutes), else failed.
  const again = outcome.retry && row.attempts < BUILD_MAX_ATTEMPTS;
  if (!(await settle(again ? { status: "queued", error: "ours" } : { status: "failed", error: "ours", finished_at: at }))) return "superseded";
  if (!again) await recordStep(db, row.user_id, session, "build_failed", { kind: row.kind, reason: "ours" });
  return again ? "queued" : "failed";
}

export async function runQueuedBuild(db: SupabaseClient, buildId: string, deps: RunnerDeps = {}): Promise<RunResult | "not_claimed"> {
  const row = await claimBuild(db, buildId);
  if (!row) return "not_claimed";
  return runClaimedBuild(db, row, deps);
}
```

- [ ] **Step 4: Implement `src/app/api/builds/run/route.ts`**

```ts
/**
 * POST /api/builds/run — runs one queued audience build (spec part 2, "Run by POST /api/builds/run (internal,
 * CRON_SECRET, maxDuration 300)"). Called by `kickBuild` right after a queue (through `after()`) and by the 15-minute
 * cron for a queued row nobody started.
 *
 * Answers as soon as the claim is decided: 202 when this call took the build (the run goes on after the response,
 * kept alive by `after()` up to maxDuration), 409 when it is not queued (another call has it, or it ended). So a kick
 * costs its caller one short request. Metered: the scrape and the model calls land in the usage ledger on the buyer.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { metered, noteUsageUser } from "@/lib/billing/usage-context";
import { verifyCronAuth } from "@/lib/cron-auth";
import { claimBuild, runClaimedBuild } from "@/lib/funnel-v3/build-runner";
import { keepAlive } from "@/lib/server/keep-alive";
import { createServiceClient } from "@/lib/supabase/service";

export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function handlePost(request: Request): Promise<Response> {
  const denied = verifyCronAuth(request);
  if (denied) return denied;

  const body = (await request.json().catch(() => null)) as { buildId?: unknown } | null;
  const buildId = typeof body?.buildId === "string" && UUID.test(body.buildId) ? body.buildId : null;
  if (!buildId) return Response.json({ error: "bad_build_id" }, { status: 400 });

  const db = createServiceClient() as unknown as SupabaseClient;
  let row;
  try {
    row = await claimBuild(db, buildId);
  } catch (e) {
    console.error("[builds/run] claim failed", e);
    return Response.json({ error: "claim_failed" }, { status: 500 });
  }
  if (!row) return Response.json({ claimed: false }, { status: 409 });

  noteUsageUser(row.user_id, "calibrate");
  keepAlive(runClaimedBuild(db, row).catch((e) => console.error("[builds/run] run failed", buildId, e)));
  return Response.json({ claimed: true, buildId }, { status: 202 });
}

export const POST = metered(handlePost);
```

- [ ] **Step 5: `vercel.json`** — add to `functions`:

```json
    "src/app/api/builds/run/route.ts": {
      "maxDuration": 300
    }
```

- [ ] **Step 6: Run them, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/build-runner.test.ts src/app/api/builds/run src/lib/billing/__tests__/metered-wiring.test.ts` → green. (If `metered-wiring.test.ts` keeps a list of metered routes, add `src/app/api/builds/run/route.ts` to it.)

- [ ] **Step 7: Commit**

```bash
git add src/lib/funnel-v3/build-runner.ts src/lib/funnel-v3/__tests__/build-runner.test.ts src/app/api/builds/run vercel.json
git commit -m "feat(funnel-v3): the server's build runner: one claim, progress on the row, done/thin/failed"
```

---

### Task 10: The cron recovers builds and sends missed ready mails

**Files:**
- Create: `src/lib/funnel-v3/build-recovery.ts`, `src/lib/funnel-v3/__tests__/build-recovery.test.ts`
- Modify: `src/lib/funnel-v3/cron-jobs.ts`, `src/lib/funnel-v3/__tests__/cron-jobs.test.ts` (create if part 1 has none)

**Interfaces:**
- Consumes: `kickBuild` (Task 7); `BUILD_STALE_MS`, `BUILD_QUEUED_GRACE_MS` (Task 1); `readLead`, `recordStep` (Task 6); `readyMailJob` (Task 8); SQL `recover_stale_audience_builds` (Task 1); part 1's `CronJob`, `FUNNEL_CRON_JOBS`.
- Produces: `buildRecoveryJob: CronJob` (name `"build_recovery"`); `FUNNEL_CRON_JOBS` = `[abandonedMailJob, trialReminderJob, buildRecoveryJob, readyMailJob]`.

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-v3/__tests__/build-recovery.test.ts`:

```ts
/**
 * The cron's build recovery (spec part 2, "Recovered by part 1's 15-minute cron"). Real: the job, the kick. Stood in
 * for: the database (fakeDb; `recover_stale_audience_builds` as the migration's UPDATE, proven on the real schema by
 * supabase/checks/20261210_funnel_v3_builds_check.sql) and the runner's address (fetch).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

import { buildRecoveryJob } from "../build-recovery";

const NOW = new Date("2026-12-10T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const b = (id: string, over: Row): Row => ({ id, user_id: `u-${id}`, kind: "account", platform: "tiktok", handle: "sierra", goal: "grow", attempts: 1, error: null, ...over });

/** The migration's recover function, row by row. */
const recover = (args: Row, tables: Map<string, Row[]>) =>
  (tables.get("audience_builds") ?? [])
    .filter((r) => r.status === "running" && Date.parse(String(r.heartbeat_at)) < Date.parse(String(args.p_stale_before)))
    .map((r) => {
      const again = Number(r.attempts) < 2;
      Object.assign(r, { status: again ? "queued" : "failed", error: "stalled", heartbeat_at: NOW.toISOString(), finished_at: again ? null : NOW.toISOString() });
      return { ...r };
    });

const fetchMock = vi.fn(async () => new Response(null, { status: 202 }));
beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const kicked = () => fetchMock.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)).buildId);

describe("buildRecoveryJob", () => {
  it("re-queues and restarts a build silent for 6 minutes with an attempt left; fails one without", async () => {
    const db = fakeDb(
      { audience_builds: [b("stalled-1", { status: "running", heartbeat_at: ago(7), attempts: 1 }), b("stalled-2", { status: "running", heartbeat_at: ago(7), attempts: 2 }), b("alive", { status: "running", heartbeat_at: ago(1) })] },
      { rpc: { recover_stale_audience_builds: recover } },
    );
    await buildRecoveryJob.run(db.client, NOW);
    const rows = Object.fromEntries(db.rows("audience_builds").map((r) => [r.id, r]));
    expect(rows["stalled-1"]).toMatchObject({ status: "queued", error: "stalled" });
    expect(rows["stalled-2"]).toMatchObject({ status: "failed", error: "stalled" });
    expect(rows.alive).toMatchObject({ status: "running" });
    expect(kicked()).toEqual(["stalled-1"]);
    expect(db.rows("funnel_events")).toEqual([expect.objectContaining({ user_id: "u-stalled-2", payload: expect.objectContaining({ step: "build_failed", reason: "stalled" }) })]);
  });

  it("starts a queued build nobody started for 2 minutes; leaves a fresh one to its own kick", async () => {
    const db = fakeDb(
      { audience_builds: [b("old", { status: "queued", heartbeat_at: ago(3), attempts: 0 }), b("fresh", { status: "queued", heartbeat_at: ago(1), attempts: 0 })] },
      { rpc: { recover_stale_audience_builds: recover } },
    );
    expect(await buildRecoveryJob.run(db.client, NOW)).toBe(1);
    expect(kicked()).toEqual(["old"]);
  });

  it("asks the function with the 6-minute line", async () => {
    const asked: Row[] = [];
    const db = fakeDb({}, { rpc: { recover_stale_audience_builds: (args) => (asked.push(args), []) } });
    await buildRecoveryJob.run(db.client, NOW);
    expect(asked).toEqual([{ p_stale_before: ago(6) }]);
  });
});
```

`src/lib/funnel-v3/__tests__/cron-jobs.test.ts` (add this case if the file exists):

```ts
import { describe, expect, it } from "vitest";

import { FUNNEL_CRON_JOBS } from "../cron-jobs";

describe("FUNNEL_CRON_JOBS", () => {
  it("part 1's mails, then the build recovery, then the ready mails", () => {
    expect(FUNNEL_CRON_JOBS.map((j) => j.name)).toEqual(["abandoned", "trial_reminder", "build_recovery", "ready"]);
  });
});
```

(Use part 1's actual job names for the first two if they differ from `"abandoned"` / `"trial_reminder"`: read `abandoned-mail.ts` and `trial-reminder.ts`.)

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/build-recovery.test.ts src/lib/funnel-v3/__tests__/cron-jobs.test.ts` → FAIL.

- [ ] **Step 3: Implement `src/lib/funnel-v3/build-recovery.ts`**

```ts
/**
 * build-recovery.ts — the 15-minute cron's part in the build (spec part 2, "Recovered by part 1's 15-minute cron"):
 * a running build whose heartbeat is older than 6 minutes is taken back (queued once more while an attempt is
 * left, else failed: `recover_stale_audience_builds`), and a queued build nobody started within 2 minutes of its
 * last queue is started (`kickBuild`). Re-queued rows are started in the same run.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { kickBuild } from "./build-queue";
import { BUILD_QUEUED_GRACE_MS, BUILD_STALE_MS, type AudienceBuildRow } from "./builds";
import type { CronJob } from "./cron-jobs";
import { readLead } from "./lead";
import { recordStep } from "./server-steps";

/** Starts per run (each a short request to the runner). */
const BATCH = 10;

export const buildRecoveryJob: CronJob = {
  name: "build_recovery",
  async run(db: SupabaseClient, now: Date): Promise<number> {
    const { data, error } = await db.rpc("recover_stale_audience_builds", {
      p_stale_before: new Date(now.getTime() - BUILD_STALE_MS).toISOString(),
    });
    if (error) throw new Error(`recover_stale_audience_builds: ${error.message}`);
    const recovered = (data ?? []) as AudienceBuildRow[];

    const toStart = new Set<string>();
    for (const b of recovered) {
      if (b.status === "queued") {
        toStart.add(b.id);
        continue;
      }
      const lead = await readLead(db, b.user_id).catch(() => null);
      await recordStep(db, b.user_id, lead?.funnel_session_id ?? null, "build_failed", { kind: b.kind, reason: "stalled" });
    }

    const { data: queued, error: queuedError } = await db
      .from("audience_builds")
      .select("id")
      .eq("status", "queued")
      .lt("heartbeat_at", new Date(now.getTime() - BUILD_QUEUED_GRACE_MS).toISOString())
      .order("heartbeat_at", { ascending: true })
      .limit(BATCH);
    if (queuedError) throw new Error(`audience_builds queued read failed: ${queuedError.message}`);
    for (const q of (queued ?? []) as Array<{ id: string }>) toStart.add(q.id);

    let started = 0;
    for (const id of [...toStart].slice(0, BATCH)) if (await kickBuild(id)) started += 1;
    return started + recovered.filter((b) => b.status === "failed").length;
  },
};
```

In the second test the "old" queued row is started (1) and nothing failed, so `run` answers 1.

- [ ] **Step 4: Register both jobs** in `src/lib/funnel-v3/cron-jobs.ts`: add `import { buildRecoveryJob } from "./build-recovery";` and `import { readyMailJob } from "./ready-mail";`, and change the array to

```ts
/** Run in order every 15 minutes by /api/cron/funnel-mail: part 1's two mails, then part 2's build recovery (before
 *  the ready mails, so a build finished by a restarted run is mailed next time) and the ready mails it missed. */
export const FUNNEL_CRON_JOBS: CronJob[] = [abandonedMailJob, trialReminderJob, buildRecoveryJob, readyMailJob];
```

- [ ] **Step 5: Run them and part 1's cron route test, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/build-recovery.test.ts src/lib/funnel-v3/__tests__/cron-jobs.test.ts src/app/api/cron/funnel-mail` → green.

- [ ] **Step 6: Commit**

```bash
git add src/lib/funnel-v3/build-recovery.ts src/lib/funnel-v3/__tests__/build-recovery.test.ts src/lib/funnel-v3/cron-jobs.ts src/lib/funnel-v3/__tests__/cron-jobs.test.ts
git commit -m "feat(funnel-v3): the 15-minute cron restarts stalled builds and sends missed ready mails"
```

---

### Task 11: `GET` / `POST /api/funnel/first-run` — the read Home polls and the browser's writes

**Files:**
- Create: `src/lib/funnel-v3/first-run-types.ts`, `src/lib/funnel-v3/first-run-read.ts`, `src/lib/funnel-v3/first-run-actions.ts`, `src/app/api/funnel/first-run/route.ts`, `src/lib/funnel-v3/__tests__/first-run-read.test.ts`, `src/lib/funnel-v3/__tests__/first-run-actions.test.ts`, `src/app/api/funnel/first-run/__tests__/route.test.ts`
- Modify: `src/lib/account-metrics/latest-post.ts` (the post's `views`), `src/lib/account-metrics/__tests__/latest-post.test.ts:56-60,104-108`, `src/app/api/account-posts/latest/__tests__/route.test.ts:46-50`

**Interfaces:**
- Consumes: `readLead` (Task 6), `queueBuild`, `queueBuildFromLead`, `kickBuildLater` (Task 7), `AudienceBuildRow` (Task 1); `payingRow` (`free-build.ts:31`); `getLatestPost`; `audienceOf` (`@/lib/result/curve`), `headlineOf`, `verdictOf`; `cleanNiche`, `NICHE_MIN`/`NICHE_MAX` (`@/lib/onboarding/answers`); `readHandle` (`@/lib/funnel-next/handle`); `csrfGuard`.
- Produces (`first-run-types.ts`, imported by server and browser):
  - `interface FirstRunBuild { id: string; kind: BuildKind; status: BuildStatus; step: number; videosRead: number; avatarUrl: string | null; displayName: string | null; coverUrl: string | null; audienceId: string | null; handle: string | null; retrying: boolean }`
  - `type FirstTestStatus = "waiting" | "ready" | "running" | "done" | "failed"`
  - `interface FirstRunTest { status: FirstTestStatus; subject: "latest" | "upload" | null; resultId: string | null; headline: string | null; completion: number | null; views: number | null; postedAt: string | null }`
  - `interface FirstRunEmail { address: string | null; confirmed: boolean; pending: boolean }`
  - `interface FirstRunData { plan: boolean; goal: "grow" | "sell"; platform: "tiktok" | "instagram" | null; handle: string | null; noAccount: boolean; build: FirstRunBuild | null; test: FirstRunTest; email: FirstRunEmail }`
  - `interface FirstRunRead { userId: string; firstRun: FirstRunData | null; confirm: { email: string } | null }`
  - `type FirstRunAction = { action: "test_started" } | { action: "test_failed" } | { action: "result_seen" } | { action: "retry" } | { action: "niche"; description: string } | { action: "account"; platform: "tiktok" | "instagram"; handle: string }`
- Produces (server): `readFirstRun(db, user: ReadUser, now: Date, opts?: { paidReturn?: boolean }): Promise<FirstRunRead>`; `hasPlan(db, userId, now)`; `buildRow(db, userId, id)`; `FIRST_RUN_DAYS = 3`; `FIRST_TEST_GIVE_UP_MS = 600_000`; `parseFirstRunAction(body: unknown): FirstRunAction | null`; `applyFirstRunAction(db, userId, action, now): Promise<{ status: 202 | 204 | 404 | 409 | 429; buildId?: string; error?: string }>`; `FIRST_RUN_BUILD_CAP = 4`; `LatestPost.views: number`.
- Route: `GET /api/funnel/first-run[?paid=1]` → 200 `FirstRunRead` / 401 / 503 (a read failed: never a confident "nothing"); `POST` `{ action, … }` → 204 / 202 `{ buildId }` / 400 / 401 / 404 / 409 / 415 / 429 / 500. Both `Cache-Control: no-store`.

The read's rules (spec part 2, "Home reads GET /api/funnel/first-run"):
- No lead: `{ firstRun: null, confirm: null }`.
- The first run is over once the first result was opened (`first_result_seen_at`) or 3 days after paying (`paid_at`, else `created_at`); then `confirm` is `{ email }` while the email is unconfirmed and the user pays.
- Not paid (no plan, no `paid_at`) and no `?paid=1` from the browser that just paid: nothing. With `?paid=1` and no plan yet: the first run with `plan: false` ("Starting your trial…").
- Paid, an account lead, no build: the read queues it and kicks the runner (the webhook's miss).
- Each read stamps `last_seen_at` (the ready mail's 2-minute rule).
- The first Test: `ready` once the build is done and none started; after `first_test_started_at`, the first `analysis_results` row made from then on (30 s of clock slack) is the first Test: `running` while it is the analyze route's placeholder (`overall_score` null, `engine_version` "pending"), `done` with `headline` (`verdictOf`) and `completion` (`headlineOf`) once written, `failed` when nothing finished 10 minutes after the start. "It got" (`views`, `postedAt`) only when that run was the latest post (`input_mode` `video_url` / `tiktok_url`).

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-v3/__tests__/first-run-read.test.ts`:

```ts
/**
 * GET /api/funnel/first-run's read model (spec part 2). Real: readFirstRun, the queue, getLatestPost, the result
 * page's own headline and sentence on a RECORDED run (src/lib/result/__tests__/fixtures/opening.json). Stood in for:
 * the database (fakeDb) and the runner's address (fetch).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { audienceOf } from "@/lib/result/curve";
import { headlineOf } from "@/lib/result/headline";
import opening from "@/lib/result/__tests__/fixtures/opening.json";
import type { ResultRow } from "@/lib/result/types";
import { verdictOf } from "@/lib/result/verdict";
import { fakeDb, type Row } from "@/test/fake-db";

import { readFirstRun } from "../first-run-read";

const NOW = new Date("2026-12-10T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const U = "00000000-0000-4000-8000-0000000000b1";
const ANON = { id: U, is_anonymous: true, email: null, new_email: null };
const TRIAL: Row = { user_id: U, virtuna_tier: "free", trial_started_at: ago(30), trial_ends_at: new Date(NOW.getTime() + 2 * 86_400_000).toISOString() };
const ACTIVE = new Set(["queued", "running"]);
const oneActive = (row: Row, rows: Row[]) => ACTIVE.has(String(row.status)) && rows.some((r) => r.user_id === row.user_id && ACTIVE.has(String(r.status)));
const lead = (over: Row = {}): Row => ({
  user_id: U, goal: "grow", platform: "tiktok", handle: "sierra", no_account: false, email: "buyer@example.com", funnel_session_id: null,
  paid_at: ago(5), created_at: ago(20), build_id: null, first_test_started_at: null, first_result_id: null, first_result_seen_at: null,
  ready_mail_at: null, last_seen_at: null, ...over,
});
const build = (over: Row = {}): Row => ({
  id: "b1", user_id: U, kind: "account", platform: "tiktok", handle: "sierra", description: null, goal: "grow", status: "running",
  step: 1, videos_read: 4, avatar_url: "https://cdn.example/s.jpg", display_name: "Sierra Lane", latest_cover_url: "https://cdn.example/c0.jpg",
  audience_id: null, error: null, attempts: 1, ...over,
});
const ACCOUNT: Row = { id: "acct-1", user_id: U, platform: "tiktok", handle: "sierra", last_synced_at: ago(2), created_at: ago(3) };
const POST: Row = { id: "p1", account_id: "acct-1", user_id: U, platform: "tiktok", handle: "sierra", post_id: "7391234567890123456", posted_at: new Date(NOW.getTime() - 86_400_000).toISOString(), is_pinned: false, views: 604, cover_url: "https://proj.supabase.co/storage/v1/object/public/covers/c.jpg" };

const fetchMock = vi.fn(async () => new Response(null, { status: 202 }));
beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("readFirstRun", () => {
  it("no lead: no first run, no confirm line, nothing written", async () => {
    const db = fakeDb();
    expect(await readFirstRun(db.client, ANON, NOW)).toEqual({ userId: U, firstRun: null, confirm: null });
    expect(db.calls.filter((c) => c.op !== "select")).toEqual([]);
  });

  it("a lead that has not paid: nothing, unless this browser just came back from paying", async () => {
    const db = fakeDb({ funnel_leads: [lead({ paid_at: null })] });
    expect((await readFirstRun(db.client, ANON, NOW)).firstRun).toBeNull();
    const back = await readFirstRun(db.client, ANON, NOW, { paidReturn: true });
    expect(back.firstRun).toMatchObject({ plan: false, build: null, test: { status: "waiting" } });
    expect(db.rows("audience_builds")).toHaveLength(0);
  });

  it("paid, an account, no build yet: the read queues it and asks the runner", async () => {
    const db = fakeDb({ funnel_leads: [lead()], user_subscriptions: [TRIAL] }, { uniques: { audience_builds: oneActive } });
    const r = await readFirstRun(db.client, ANON, NOW);
    expect(r.firstRun?.build).toMatchObject({ status: "queued", kind: "account", handle: "sierra" });
    expect(db.rows("funnel_leads")[0]!.build_id).toBe(r.firstRun?.build?.id);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });

  it("a running build: its counts and face; the read stamps last_seen_at", async () => {
    const db = fakeDb({ funnel_leads: [lead({ build_id: "b1" })], user_subscriptions: [TRIAL], audience_builds: [build()] });
    const r = await readFirstRun(db.client, ANON, NOW);
    expect(r.firstRun).toMatchObject({
      plan: true, goal: "grow", noAccount: false,
      build: { id: "b1", status: "running", step: 1, videosRead: 4, avatarUrl: "https://cdn.example/s.jpg", displayName: "Sierra Lane", coverUrl: "https://cdn.example/c0.jpg", retrying: false },
      test: { status: "waiting" },
      email: { address: "buyer@example.com", confirmed: false, pending: false },
    });
    expect(db.rows("funnel_leads")[0]!.last_seen_at).toBe(NOW.toISOString());
  });

  it("a build re-queued after our failure says it is retrying", async () => {
    const db = fakeDb({ funnel_leads: [lead({ build_id: "b1" })], user_subscriptions: [TRIAL], audience_builds: [build({ status: "queued", error: "ours" })] });
    expect((await readFirstRun(db.client, ANON, NOW)).firstRun?.build?.retrying).toBe(true);
  });

  it("done, no Test yet: ready, with the latest post's cover", async () => {
    const db = fakeDb({
      funnel_leads: [lead({ build_id: "b1" })], user_subscriptions: [TRIAL],
      audience_builds: [build({ status: "done", step: 3, audience_id: "aud-1" })], connected_accounts: [ACCOUNT], account_posts: [POST],
    });
    const r = await readFirstRun(db.client, ANON, NOW);
    expect(r.firstRun?.test.status).toBe("ready");
    expect(r.firstRun?.build).toMatchObject({ status: "done", audienceId: "aud-1", coverUrl: POST.cover_url });
  });

  it("started: running while the run is in flight; failed 10 minutes on with nothing", async () => {
    const seed = (started: string, runs: Row[]) =>
      fakeDb({
        funnel_leads: [lead({ build_id: "b1", first_test_started_at: started })], user_subscriptions: [TRIAL],
        audience_builds: [build({ status: "done", step: 3, audience_id: "aud-1" })], connected_accounts: [ACCOUNT], account_posts: [POST],
        analysis_results: runs,
      });
    const placeholder = { id: "r1", user_id: U, created_at: ago(1), overall_score: null, engine_version: "pending", heatmap: null, input_mode: "video_url" };
    expect((await readFirstRun(seed(ago(2), [placeholder]).client, ANON, NOW)).firstRun?.test).toMatchObject({ status: "running", resultId: "r1", subject: "latest" });
    expect((await readFirstRun(seed(ago(2), []).client, ANON, NOW)).firstRun?.test.status).toBe("running");
    expect((await readFirstRun(seed(ago(11), []).client, ANON, NOW)).firstRun?.test.status).toBe("failed");
  });

  it("done: the result page's sentence and number, It got from the latest post, the result stamped", async () => {
    const run = { id: "r1", user_id: U, created_at: ago(1), overall_score: 61, engine_version: "3.29.0", heatmap: (opening as unknown as ResultRow).heatmap, input_mode: "video_url" };
    const db = fakeDb({
      funnel_leads: [lead({ build_id: "b1", first_test_started_at: ago(2) })], user_subscriptions: [TRIAL],
      audience_builds: [build({ status: "done", step: 3, audience_id: "aud-1" })], connected_accounts: [ACCOUNT], account_posts: [POST],
      analysis_results: [{ id: "older", user_id: U, created_at: ago(30), overall_score: 50, engine_version: "x", heatmap: null, input_mode: "video_url" }, run],
    });
    const audience = audienceOf(opening as unknown as ResultRow)!;
    const r = await readFirstRun(db.client, ANON, NOW);
    expect(r.firstRun?.test).toEqual({
      status: "done", subject: "latest", resultId: "r1",
      headline: verdictOf(audience).sentence, completion: headlineOf(audience).value,
      views: 604, postedAt: new Date(String(POST.posted_at)).toISOString(),
    });
    expect(db.rows("funnel_leads")[0]!.first_result_id).toBe("r1");
  });

  it("an uploaded first video has no It got", async () => {
    const run = { id: "r2", user_id: U, created_at: ago(1), overall_score: 61, engine_version: "3.29.0", heatmap: (opening as unknown as ResultRow).heatmap, input_mode: "video_upload" };
    const db = fakeDb({
      funnel_leads: [lead({ build_id: "b1", first_test_started_at: ago(2) })], user_subscriptions: [TRIAL],
      audience_builds: [build({ status: "done", step: 3, audience_id: "aud-1" })], connected_accounts: [ACCOUNT], account_posts: [POST], analysis_results: [run],
    });
    expect((await readFirstRun(db.client, ANON, NOW)).firstRun?.test).toMatchObject({ subject: "upload", views: null, postedAt: null });
  });

  it("over once the result was opened: the confirm line for an unconfirmed email, none once confirmed", async () => {
    const seen = lead({ build_id: "b1", first_result_seen_at: ago(1) });
    const db = fakeDb({ funnel_leads: [seen], user_subscriptions: [TRIAL] });
    expect(await readFirstRun(db.client, ANON, NOW)).toEqual({ userId: U, firstRun: null, confirm: { email: "buyer@example.com" } });
    const member = { id: U, is_anonymous: false, email: "buyer@example.com", email_confirmed_at: ago(1) };
    expect((await readFirstRun(db.client, member, NOW)).confirm).toBeNull();
  });

  it("over 3 days after paying", async () => {
    const db = fakeDb({ funnel_leads: [lead({ paid_at: new Date(NOW.getTime() - 3.5 * 86_400_000).toISOString() })], user_subscriptions: [TRIAL] });
    expect((await readFirstRun(db.client, ANON, NOW)).firstRun).toBeNull();
  });

  it("no account: nothing is queued until the niche", async () => {
    const db = fakeDb({ funnel_leads: [lead({ no_account: true, handle: null, platform: null })], user_subscriptions: [TRIAL] });
    const r = await readFirstRun(db.client, ANON, NOW);
    expect(r.firstRun).toMatchObject({ noAccount: true, build: null, plan: true });
    expect(db.rows("audience_builds")).toHaveLength(0);
  });

  it("a read that fails throws (the route answers 503, never a confident 'nothing')", async () => {
    const db = fakeDb({ funnel_leads: [lead()] }, { failOn: { user_subscriptions: { message: "down" } } });
    await expect(readFirstRun(db.client, ANON, NOW)).rejects.toThrow(/down/);
  });
});
```

`src/lib/funnel-v3/__tests__/first-run-actions.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

import { applyFirstRunAction, FIRST_RUN_BUILD_CAP, parseFirstRunAction } from "../first-run-actions";

const NOW = new Date("2026-12-10T12:00:00Z");
const U = "00000000-0000-4000-8000-0000000000b1";
const ACTIVE = new Set(["queued", "running"]);
const oneActive = (row: Row, rows: Row[]) => ACTIVE.has(String(row.status)) && rows.some((r) => r.user_id === row.user_id && ACTIVE.has(String(r.status)));
const lead = (over: Row = {}): Row => ({ user_id: U, goal: "sell", platform: null, handle: null, no_account: true, email: "a@b.co", paid_at: "2026-12-10T11:00:00Z", build_id: null, first_test_started_at: null, first_result_seen_at: null, ...over });

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 202 })));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("parseFirstRunAction", () => {
  it("reads each action and refuses anything else", () => {
    expect(parseFirstRunAction({ action: "test_started" })).toEqual({ action: "test_started" });
    expect(parseFirstRunAction({ action: "niche", description: "  busy   parents who meal-prep " })).toEqual({ action: "niche", description: "busy parents who meal-prep" });
    expect(parseFirstRunAction({ action: "niche", description: "x" })).toBeNull();
    expect(parseFirstRunAction({ action: "niche", description: "x".repeat(61) })).toBeNull();
    expect(parseFirstRunAction({ action: "account", platform: "tiktok", handle: "@Sierra" })).toEqual({ action: "account", platform: "tiktok", handle: "sierra" });
    expect(parseFirstRunAction({ action: "account", platform: "tiktok", handle: "https://www.instagram.com/sierra.ig/" })).toEqual({ action: "account", platform: "instagram", handle: "sierra.ig" });
    expect(parseFirstRunAction({ action: "drop_table" })).toBeNull();
    expect(parseFirstRunAction(null)).toBeNull();
  });
});

describe("applyFirstRunAction", () => {
  it("test_started stamps the start (and forgets an old result); test_failed clears it; result_seen stamps once", async () => {
    const db = fakeDb({ funnel_leads: [lead({ first_result_id: "old" })] });
    expect(await applyFirstRunAction(db.client, U, { action: "test_started" }, NOW)).toEqual({ status: 204 });
    expect(db.rows("funnel_leads")[0]).toMatchObject({ first_test_started_at: NOW.toISOString(), first_result_id: null });
    await applyFirstRunAction(db.client, U, { action: "test_failed" }, NOW);
    expect(db.rows("funnel_leads")[0]!.first_test_started_at).toBeNull();
    await applyFirstRunAction(db.client, U, { action: "result_seen" }, NOW);
    await applyFirstRunAction(db.client, U, { action: "result_seen" }, new Date("2026-12-11T00:00:00Z"));
    expect(db.rows("funnel_leads")[0]!.first_result_seen_at).toBe(NOW.toISOString());
  });

  it("niche: a described build with the lead's goal", async () => {
    const db = fakeDb({ funnel_leads: [lead()] }, { uniques: { audience_builds: oneActive } });
    const r = await applyFirstRunAction(db.client, U, { action: "niche", description: "busy parents who meal-prep" }, NOW);
    expect(r.status).toBe(202);
    expect(db.rows("audience_builds")[0]).toMatchObject({ kind: "described", description: "busy parents who meal-prep", goal: "sell", status: "queued" });
    expect(db.rows("funnel_leads")[0]).toMatchObject({ build_id: r.buildId, no_account: true });
  });

  it("account: the lead takes the @ and an account build is queued", async () => {
    const db = fakeDb({ funnel_leads: [lead()] }, { uniques: { audience_builds: oneActive } });
    await applyFirstRunAction(db.client, U, { action: "account", platform: "instagram", handle: "sierra.ig" }, NOW);
    expect(db.rows("funnel_leads")[0]).toMatchObject({ no_account: false, platform: "instagram", handle: "sierra.ig" });
    expect(db.rows("audience_builds")[0]).toMatchObject({ kind: "account", platform: "instagram", handle: "sierra.ig" });
  });

  it("retry: only a failed build, with its own inputs", async () => {
    const failed: Row = { id: "b1", user_id: U, kind: "account", platform: "tiktok", handle: "sierra", description: null, goal: "grow", status: "failed" };
    const db = fakeDb({ funnel_leads: [lead({ build_id: "b1", no_account: false })], audience_builds: [failed] }, { uniques: { audience_builds: oneActive } });
    expect((await applyFirstRunAction(db.client, U, { action: "retry" }, NOW)).status).toBe(202);
    expect(db.rows("audience_builds")[1]).toMatchObject({ kind: "account", handle: "sierra", status: "queued" });
    const thin = fakeDb({ funnel_leads: [lead({ build_id: "b1" })], audience_builds: [{ ...failed, status: "thin" }] });
    expect(await applyFirstRunAction(thin.client, U, { action: "retry" }, NOW)).toEqual({ status: 409, error: "nothing_to_retry" });
  });

  it("refuses a build before payment, past the cap, or without a lead", async () => {
    expect(await applyFirstRunAction(fakeDb({ funnel_leads: [lead({ paid_at: null })] }).client, U, { action: "niche", description: "busy parents" }, NOW)).toEqual({ status: 409, error: "no_plan" });
    const many = Array.from({ length: FIRST_RUN_BUILD_CAP }, (_, i) => ({ id: `b${i}`, user_id: U, status: "thin" }));
    expect(await applyFirstRunAction(fakeDb({ funnel_leads: [lead()], audience_builds: many }).client, U, { action: "niche", description: "busy parents" }, NOW)).toEqual({ status: 429, error: "too_many_builds" });
    expect(await applyFirstRunAction(fakeDb().client, U, { action: "test_started" }, NOW)).toEqual({ status: 404, error: "no_lead" });
  });
});
```

`src/app/api/funnel/first-run/__tests__/route.test.ts`:

```ts
/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest";

import { fakeDb, type FakeDb } from "@/test/fake-db";

const h = vi.hoisted(() => ({ user: null as null | Record<string, unknown>, db: null as unknown as FakeDb }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user }, error: null }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => h.db.client }));

import { GET, POST } from "../route";

const U = "00000000-0000-4000-8000-0000000000b1";
const post = (body: unknown, headers: Record<string, string> = { "Content-Type": "application/json" }) =>
  POST(new Request("http://localhost/api/funnel/first-run", { method: "POST", headers, body: JSON.stringify(body) }));

describe("/api/funnel/first-run", () => {
  it("401 signed out", async () => {
    h.user = null;
    h.db = fakeDb();
    expect((await GET(new Request("http://localhost/api/funnel/first-run"))).status).toBe(401);
    expect((await post({ action: "test_started" })).status).toBe(401);
  });

  it("GET: the read, never cached; 503 when a read fails", async () => {
    h.user = { id: U, is_anonymous: true };
    h.db = fakeDb();
    const res = await GET(new Request("http://localhost/api/funnel/first-run"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ userId: U, firstRun: null, confirm: null });
    h.db = fakeDb({}, { failOn: { funnel_leads: { message: "down" } } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await GET(new Request("http://localhost/api/funnel/first-run"))).status).toBe(503);
  });

  it("POST: 415 without JSON, 400 for a bad action, 204 for a stamp", async () => {
    h.user = { id: U, is_anonymous: true };
    h.db = fakeDb({ funnel_leads: [{ user_id: U, goal: "grow", no_account: false, paid_at: "2026-12-10T11:00:00Z" }] });
    expect((await post({ action: "test_started" }, { "Content-Type": "text/plain" })).status).toBe(415);
    expect((await post({ action: "nope" })).status).toBe(400);
    expect((await post({ action: "test_started" })).status).toBe(204);
    expect(h.db.rows("funnel_leads")[0]!.first_test_started_at).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/first-run-read.test.ts src/lib/funnel-v3/__tests__/first-run-actions.test.ts src/app/api/funnel/first-run` → FAIL: modules missing.

- [ ] **Step 3: The latest post's views.** In `src/lib/account-metrics/latest-post.ts`: add `views: number;` to `LatestPost` (doc: "Its views as the last read stored them (0 when unknown)."), select `"post_id, posted_at, cover_url, views"`, and return `views: Number(post.views ?? 0)` in the object. In `src/lib/account-metrics/__tests__/latest-post.test.ts` add `views: 0,` to the two `toEqual({ url, coverUrl, postedAt })` objects (lines 56-60 and 104-108; the `post()` rows carry no views), and in `src/app/api/account-posts/latest/__tests__/route.test.ts` add `views: 0,` to the `toEqual` at lines 46-50.

- [ ] **Step 4: Implement `src/lib/funnel-v3/first-run-types.ts`**

```ts
/**
 * first-run-types.ts — the read model of GET /api/funnel/first-run (spec part 2, "Home reads"), shared by the server
 * (first-run-read.ts) and the browser (the provider, the view). Types only: no server code reaches the browser.
 */
import type { BuildKind, BuildStatus } from "./builds";

export interface FirstRunBuild {
  id: string;
  kind: BuildKind;
  status: BuildStatus;
  /** Steps done, 0 to 3. */
  step: number;
  videosRead: number;
  avatarUrl: string | null;
  displayName: string | null;
  /** The latest post's cover once the build has read it (our storage copy once the posts are archived). */
  coverUrl: string | null;
  audienceId: string | null;
  handle: string | null;
  /** Queued or running again after a failure of ours ("Still building…"). */
  retrying: boolean;
}

export type FirstTestStatus = "waiting" | "ready" | "running" | "done" | "failed";

export interface FirstRunTest {
  status: FirstTestStatus;
  /** What the first Test played: the latest post (a link) or an uploaded video; null before it started. */
  subject: "latest" | "upload" | null;
  resultId: string | null;
  /** The result page's sentence (`verdictOf`). */
  headline: string | null;
  /** "watch to the end", 0 to 100 (`headlineOf`). */
  completion: number | null;
  /** The latest post's views as the build read them; null for an upload. */
  views: number | null;
  postedAt: string | null;
}

export interface FirstRunEmail {
  address: string | null;
  confirmed: boolean;
  /** Supabase holds it as `new_email` (the code went out). */
  pending: boolean;
}

export interface FirstRunData {
  plan: boolean;
  goal: "grow" | "sell";
  platform: "tiktok" | "instagram" | null;
  handle: string | null;
  noAccount: boolean;
  build: FirstRunBuild | null;
  test: FirstRunTest;
  email: FirstRunEmail;
}

export interface FirstRunRead {
  userId: string;
  /** Null: Home is the usual Home. */
  firstRun: FirstRunData | null;
  /** The quiet "Confirm your email" line, once the first run is over and the email is not confirmed. */
  confirm: { email: string } | null;
}

export type FirstRunAction =
  | { action: "test_started" }
  | { action: "test_failed" }
  | { action: "result_seen" }
  | { action: "retry" }
  | { action: "niche"; description: string }
  | { action: "account"; platform: "tiktok" | "instagram"; handle: string };
```

- [ ] **Step 5: Implement `src/lib/funnel-v3/first-run-read.ts`**

```ts
/**
 * first-run-read.ts — what Home's first run shows (spec part 2, "Home reads GET /api/funnel/first-run"): one read of
 * the lead, the plan, the build and the first Test. Server only, on the service client, every query scoped to the
 * session's user by hand. A read error throws (the route answers 503).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { getLatestPost, type LatestPost } from "@/lib/account-metrics/latest-post";
import { payingRow } from "@/lib/billing/free-build";
import { audienceOf } from "@/lib/result/curve";
import { headlineOf } from "@/lib/result/headline";
import type { ResultRow } from "@/lib/result/types";
import { verdictOf } from "@/lib/result/verdict";

import { kickBuildLater, queueBuildFromLead } from "./build-queue";
import type { AudienceBuildRow } from "./builds";
import type { FirstRunBuild, FirstRunRead, FirstRunTest } from "./first-run-types";
import { readLead, type FunnelLeadRow } from "./lead";

export const FIRST_RUN_DAYS = 3;
/** The first Test's run, unfinished this long after its start, is reported failed (Try again starts it anew). */
export const FIRST_TEST_GIVE_UP_MS = 10 * 60_000;
/** The start is the server's clock, the run's `created_at` the database's. */
const CLOCK_SLACK_MS = 30_000;
const DAY_MS = 86_400_000;

export interface ReadUser {
  id: string;
  is_anonymous?: boolean;
  email?: string | null;
  new_email?: string | null;
  email_confirmed_at?: string | null;
}

interface RunRow {
  id: string;
  created_at: string | null;
  heatmap: unknown;
  overall_score: number | string | null;
  engine_version: string | null;
  input_mode: string | null;
}

export async function hasPlan(db: SupabaseClient, userId: string, now: Date): Promise<boolean> {
  const { data, error } = await db.from("user_subscriptions").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`user_subscriptions read failed: ${error.message}`);
  return payingRow(data as Record<string, unknown> | null, now);
}

export async function buildRow(db: SupabaseClient, userId: string, id: string): Promise<AudienceBuildRow | null> {
  const { data, error } = await db.from("audience_builds").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`audience_builds read failed: ${error.message}`);
  return (data as AudienceBuildRow | null) ?? null;
}

function buildOf(r: AudienceBuildRow, latest: LatestPost | null): FirstRunBuild {
  return {
    id: r.id,
    kind: r.kind,
    status: r.status,
    step: r.step,
    videosRead: r.videos_read,
    avatarUrl: r.avatar_url,
    displayName: r.display_name,
    coverUrl: latest?.coverUrl ?? r.latest_cover_url,
    audienceId: r.audience_id,
    handle: r.handle,
    retrying: (r.status === "queued" || r.status === "running") && r.attempts >= 1 && r.error !== null,
  };
}

async function firstRunOf(db: SupabaseClient, userId: string, lead: FunnelLeadRow): Promise<RunRow | null> {
  const base = db
    .from("analysis_results")
    .select("id, created_at, heatmap, overall_score, engine_version, input_mode")
    .eq("user_id", userId)
    .is("deleted_at", null);
  const query = lead.first_result_id
    ? base.eq("id", lead.first_result_id).limit(1)
    : base
        .gte("created_at", new Date(Date.parse(lead.first_test_started_at!) - CLOCK_SLACK_MS).toISOString())
        .order("created_at", { ascending: true })
        .limit(1);
  const { data, error } = await query;
  if (error) throw new Error(`analysis_results read failed: ${error.message}`);
  return ((data ?? []) as RunRow[])[0] ?? null;
}

/** The result page's sentence and number for a written run; nulls when it holds no audience the page can draw. */
function resultOf(run: RunRow): { headline: string | null; completion: number | null } {
  try {
    const audience = audienceOf({ id: run.id, heatmap: run.heatmap as ResultRow["heatmap"] });
    return audience ? { headline: verdictOf(audience).sentence, completion: headlineOf(audience).value } : { headline: null, completion: null };
  } catch {
    return { headline: null, completion: null };
  }
}

async function testOf(
  db: SupabaseClient,
  userId: string,
  lead: FunnelLeadRow,
  row: AudienceBuildRow | null,
  latest: LatestPost | null,
  now: Date,
): Promise<FirstRunTest> {
  const t: FirstRunTest = { status: "waiting", subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null };
  if (row?.status !== "done") return t;
  if (!lead.first_test_started_at) return { ...t, status: "ready" };

  const run = await firstRunOf(db, userId, lead);
  const startedAgo = now.getTime() - Date.parse(lead.first_test_started_at);
  if (!run) return { ...t, status: startedAgo > FIRST_TEST_GIVE_UP_MS ? "failed" : "running" };

  const subject = run.input_mode === "video_url" || run.input_mode === "tiktok_url" ? "latest" : "upload";
  const got = subject === "latest" && latest ? { views: latest.views, postedAt: latest.postedAt } : { views: null, postedAt: null };
  if (run.overall_score == null && run.engine_version === "pending") {
    const age = run.created_at ? now.getTime() - Date.parse(run.created_at) : startedAgo;
    return { ...t, ...got, subject, resultId: run.id, status: age > FIRST_TEST_GIVE_UP_MS ? "failed" : "running" };
  }
  if (lead.first_result_id !== run.id) {
    const { error } = await db.from("funnel_leads").update({ first_result_id: run.id, updated_at: now.toISOString() }).eq("user_id", userId);
    if (error) throw new Error(`funnel_leads first_result_id write failed: ${error.message}`);
  }
  return { ...t, ...got, subject, resultId: run.id, status: "done", ...resultOf(run) };
}

export async function readFirstRun(
  db: SupabaseClient,
  user: ReadUser,
  now: Date,
  opts: { paidReturn?: boolean } = {},
): Promise<FirstRunRead> {
  const lead = await readLead(db, user.id);
  if (!lead) return { userId: user.id, firstRun: null, confirm: null };

  const plan = await hasPlan(db, user.id, now);
  const paid = plan || lead.paid_at !== null;
  const confirmed = user.is_anonymous !== true && Boolean(user.email) && Boolean(user.email_confirmed_at);
  const since = Date.parse(lead.paid_at ?? lead.created_at);
  const over = lead.first_result_seen_at !== null || (Number.isFinite(since) && now.getTime() - since > FIRST_RUN_DAYS * DAY_MS);
  if (over) {
    return { userId: user.id, firstRun: null, confirm: paid && !confirmed && lead.email ? { email: lead.email } : null };
  }
  if (!paid && opts.paidReturn !== true) return { userId: user.id, firstRun: null, confirm: null };

  const { error: seenError } = await db.from("funnel_leads").update({ last_seen_at: now.toISOString() }).eq("user_id", user.id);
  if (seenError) throw new Error(`funnel_leads last_seen_at write failed: ${seenError.message}`);

  let row = lead.build_id ? await buildRow(db, user.id, lead.build_id) : null;
  if (!row && paid) {
    // The webhook's queue missed (or came first and failed): Home queues it.
    row = await queueBuildFromLead(db, lead, now);
    if (row) kickBuildLater(row.id);
  }
  const latest = row?.status === "done" && row.kind === "account" && lead.platform ? await getLatestPost(db, user.id, lead.platform) : null;

  return {
    userId: user.id,
    confirm: null,
    firstRun: {
      plan,
      goal: lead.goal ?? "grow",
      platform: lead.platform,
      handle: lead.handle,
      noAccount: lead.no_account,
      build: row ? buildOf(row, latest) : null,
      test: await testOf(db, user.id, lead, row, latest, now),
      email: { address: lead.email, confirmed, pending: Boolean(user.new_email) },
    },
  };
}
```

- [ ] **Step 6: Implement `src/lib/funnel-v3/first-run-actions.ts`**

```ts
/**
 * first-run-actions.ts — the browser's writes during the first run (POST /api/funnel/first-run): the first Test's
 * start, its failure, the result opened, and the three ways to (re)build: a niche (no account), another @ ("Use a
 * different @" / "Add your account instead"), Try again after our failure. Server only, service client, the session's
 * user. A build is queued only for a paying buyer, at most FIRST_RUN_BUILD_CAP per buyer (each is a paid scrape).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { readHandle } from "@/lib/funnel-next/handle";
import { cleanNiche } from "@/lib/onboarding/answers";

import { kickBuildLater, queueBuild, type QueueInput } from "./build-queue";
import { buildRow, hasPlan } from "./first-run-read";
import type { FirstRunAction } from "./first-run-types";
import { readLead } from "./lead";

export const FIRST_RUN_BUILD_CAP = 4;

export function parseFirstRunAction(body: unknown): FirstRunAction | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  switch (b.action) {
    case "test_started":
    case "test_failed":
    case "result_seen":
    case "retry":
      return { action: b.action };
    case "niche": {
      const description = typeof b.description === "string" ? cleanNiche(b.description) : null;
      return description ? { action: "niche", description } : null;
    }
    case "account": {
      const picked = b.platform === "tiktok" || b.platform === "instagram" ? b.platform : null;
      if (!picked || typeof b.handle !== "string") return null;
      const read = readHandle(b.handle, picked);
      return read ? { action: "account", platform: read.platform, handle: read.handle } : null;
    }
    default:
      return null;
  }
}

export async function applyFirstRunAction(
  db: SupabaseClient,
  userId: string,
  a: FirstRunAction,
  now: Date,
): Promise<{ status: 202 | 204 | 404 | 409 | 429; buildId?: string; error?: string }> {
  const lead = await readLead(db, userId);
  if (!lead) return { status: 404, error: "no_lead" };
  const at = now.toISOString();
  const update = async (patch: Record<string, unknown>) => {
    const { error } = await db.from("funnel_leads").update({ ...patch, updated_at: at }).eq("user_id", userId);
    if (error) throw new Error(`funnel_leads write failed: ${error.message}`);
  };

  if (a.action === "test_started") {
    await update({ first_test_started_at: at, first_result_id: null });
    return { status: 204 };
  }
  if (a.action === "test_failed") {
    await update({ first_test_started_at: null });
    return { status: 204 };
  }
  if (a.action === "result_seen") {
    if (!lead.first_result_seen_at) await update({ first_result_seen_at: at });
    return { status: 204 };
  }

  const paid = lead.paid_at !== null || (await hasPlan(db, userId, now));
  if (!paid) return { status: 409, error: "no_plan" };
  const { count, error: countError } = await db.from("audience_builds").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (countError) throw new Error(`audience_builds count failed: ${countError.message}`);
  if ((count ?? 0) >= FIRST_RUN_BUILD_CAP) return { status: 429, error: "too_many_builds" };

  const goal = lead.goal ?? "grow";
  let input: QueueInput;
  if (a.action === "niche") {
    await update({ no_account: true });
    input = { userId, goal, kind: "described", description: a.description };
  } else if (a.action === "account") {
    await update({ no_account: false, platform: a.platform, handle: a.handle });
    input = { userId, goal, kind: "account", platform: a.platform, handle: a.handle };
  } else {
    const last = lead.build_id ? await buildRow(db, userId, lead.build_id) : null;
    if (!last || last.status !== "failed") return { status: 409, error: "nothing_to_retry" };
    input =
      last.kind === "account" && last.handle && (last.platform === "tiktok" || last.platform === "instagram")
        ? { userId, goal: last.goal, kind: "account", platform: last.platform, handle: last.handle }
        : { userId, goal: last.goal, kind: "described", description: last.description ?? "" };
  }
  const build = await queueBuild(db, input, now);
  kickBuildLater(build.id);
  return { status: 202, buildId: build.id };
}
```

- [ ] **Step 7: Implement `src/app/api/funnel/first-run/route.ts`**

```ts
/**
 * GET  /api/funnel/first-run[?paid=1] — Home's first-run read (spec part 2). `paid=1`: this browser came back from
 *      paying, so a lead without a plan yet shows "Starting your trial…". 200 FirstRunRead · 401 · 503 (a read
 *      failed: never a confident "nothing").
 * POST /api/funnel/first-run — { action, … } (first-run-actions.ts). 204 · 202 { buildId } · 400 · 401 · 404 ·
 *      409 · 415 / 403 (csrfGuard) · 429 · 500.
 * The session decides the user; every table is read and written with the service client scoped to that user.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { applyFirstRunAction, parseFirstRunAction } from "@/lib/funnel-v3/first-run-actions";
import { readFirstRun } from "@/lib/funnel-v3/first-run-read";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

const NO_STORE = { "Cache-Control": "no-store" };

async function sessionUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function GET(request: Request): Promise<Response> {
  const user = await sessionUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  const paidReturn = new URL(request.url).searchParams.get("paid") === "1";
  try {
    const read = await readFirstRun(createServiceClient() as unknown as SupabaseClient, user, new Date(), { paidReturn });
    return Response.json(read, { headers: NO_STORE });
  } catch (e) {
    console.error("[funnel/first-run] read failed", e instanceof Error ? e.message : String(e));
    return Response.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
}

export async function POST(request: Request): Promise<Response> {
  const guard = csrfGuard(request);
  if (guard) return guard;
  const user = await sessionUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  const action = parseFirstRunAction(await request.json().catch(() => null));
  if (!action) return Response.json({ error: "bad_action" }, { status: 400, headers: NO_STORE });
  try {
    const r = await applyFirstRunAction(createServiceClient() as unknown as SupabaseClient, user.id, action, new Date());
    if (r.status === 204) return new Response(null, { status: 204, headers: NO_STORE });
    return Response.json(r.error ? { error: r.error } : { buildId: r.buildId }, { status: r.status, headers: NO_STORE });
  } catch (e) {
    console.error("[funnel/first-run] action failed", action.action, e instanceof Error ? e.message : String(e));
    return Response.json({ error: "server_error" }, { status: 500, headers: NO_STORE });
  }
}
```

The order in the 401 test: `POST` runs `csrfGuard` first; the test's request carries `Content-Type: application/json` and no `Origin`, so it reaches the session check.

- [ ] **Step 8: Run them and the latest-post tests, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/first-run-read.test.ts src/lib/funnel-v3/__tests__/first-run-actions.test.ts src/app/api/funnel/first-run src/lib/account-metrics/__tests__/latest-post.test.ts src/app/api/account-posts/latest` → green. (If `readHandle` keeps the case of a typed handle, the `"@Sierra"` case shows it: read `handle.ts` and expect what it returns; the database's check wants lower case, so lower-case it in `parseFirstRunAction` if it does not.)

- [ ] **Step 9: Type-check** — `npx tsc --noEmit -p .`.

- [ ] **Step 10: Commit**

```bash
git add src/lib/funnel-v3/first-run-types.ts src/lib/funnel-v3/first-run-read.ts src/lib/funnel-v3/first-run-actions.ts src/app/api/funnel/first-run src/lib/funnel-v3/__tests__/first-run-read.test.ts src/lib/funnel-v3/__tests__/first-run-actions.test.ts src/lib/account-metrics/latest-post.ts src/lib/account-metrics/__tests__/latest-post.test.ts src/app/api/account-posts/latest/__tests__/route.test.ts
git commit -m "feat(funnel-v3): the first-run read Home polls, and the browser's first-run writes"
```

---

### Task 12: Unseal paid buyers at the product's guards

**Files:**
- Create: `src/lib/onboarding/product-seal.ts`, `src/lib/onboarding/__tests__/product-seal.test.ts`, `src/lib/onboarding/__tests__/seal-sites.test.ts`, `src/lib/posted/__tests__/route-gate-seal.test.ts`
- Modify (product sites, each `isSealedVisitor(user)` → the plan-aware seal, read once per request):
  - `src/app/api/analysis/[id]/route.ts:238`
  - `src/app/api/analyze/[id]/stream/route.ts:203`
  - `src/app/api/analyze/route.ts:418`
  - `src/app/api/discover/route.ts:69`
  - `src/app/api/threads/[id]/seals/[key]/route.ts:38`
  - `src/app/api/threads/library/route.ts:29`
  - `src/app/api/threads/open/route.ts:65`
  - `src/app/api/tools/chat/route.ts:885,909,921,941,955,971,1110,1114,1123` (one read in `handleChatTurn`, line 420)
  - `src/app/api/tools/react/route.ts:208`
  - `src/app/api/tools/simulate/route.ts:59`
  - `src/lib/posted/route-gate.ts:29`
- Unchanged (account sites, anonymous-only as the spec says): `src/app/(app)/earn/page.tsx:27`, `src/app/(app)/profile/page.tsx:29`, `src/app/(app)/settings/page.tsx:48`, `src/app/api/earn/route.ts:35`, `src/app/api/earn/whop/route.ts:53`, `src/app/api/onboarding/start/route.ts:53`, `src/app/api/profile/creator-profile/route.ts:152` (the middleware's onboarding exemption relies on an anonymous user having no `creator_profiles` row written through it), `src/app/api/settings/account/delete/route.ts:43`.

**Interfaces:**
- Consumes: `isSealedVisitor` (`verdict-seal.ts:33`), `payingRow` (`free-build.ts:31`).
- Produces: `isProductSealed(db: SupabaseClient, user: { id: string; is_anonymous?: boolean } | null | undefined, now?: Date): Promise<boolean>` — true only for an anonymous user with no paid plan and no running trial; a member never costs a read; a failed read seals (fails closed: the wall protects a verdict an unpaid visitor has not bought; a paying buyer's next request reads again).

- [ ] **Step 1: Write the failing tests**

`src/lib/onboarding/__tests__/product-seal.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";

import { fakeDb } from "@/test/fake-db";

import { isProductSealed } from "../product-seal";

const NOW = new Date("2026-12-10T12:00:00Z");
const ANON = { id: "u1", is_anonymous: true };
const sub = (row: Record<string, unknown>) => fakeDb({ user_subscriptions: [{ user_id: "u1", ...row }] });

describe("isProductSealed", () => {
  it("a member is never sealed, and costs no read", async () => {
    const db = fakeDb();
    expect(await isProductSealed(db.client, { id: "u1", is_anonymous: false }, NOW)).toBe(false);
    expect(await isProductSealed(db.client, null, NOW)).toBe(false);
    expect(db.calls).toEqual([]);
  });

  it("an anonymous visitor who bought nothing is sealed", async () => {
    expect(await isProductSealed(fakeDb().client, ANON, NOW)).toBe(true);
    expect(await isProductSealed(sub({ virtuna_tier: "free" }).client, ANON, NOW)).toBe(true);
  });

  it("an anonymous buyer with a running trial or a paid plan is not", async () => {
    const trial = sub({ virtuna_tier: "free", trial_started_at: "2026-12-10T11:00:00Z", trial_ends_at: "2026-12-13T11:00:00Z" });
    expect(await isProductSealed(trial.client, ANON, NOW)).toBe(false);
    expect(await isProductSealed(sub({ virtuna_tier: "starter" }).client, ANON, NOW)).toBe(false);
  });

  it("an ended trial seals again", async () => {
    const ended = sub({ virtuna_tier: "free", trial_started_at: "2026-12-01T11:00:00Z", trial_ends_at: "2026-12-04T11:00:00Z" });
    expect(await isProductSealed(ended.client, ANON, NOW)).toBe(true);
  });

  it("a read that fails, or a client that throws, seals", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await isProductSealed(fakeDb({}, { failOn: { user_subscriptions: { message: "down" } } }).client, ANON, NOW)).toBe(true);
    expect(await isProductSealed({ from: () => { throw new Error("no from"); } } as never, ANON, NOW)).toBe(true);
  });
});
```

If `isPaidPlanId("starter")` is false in `src/lib/pricing.ts`, use the plan id it accepts (read `PAID_PLAN_IDS` there).

`src/lib/onboarding/__tests__/seal-sites.test.ts`:

```ts
/**
 * Which guard each seal site uses (spec part 2, "Unsealing paid buyers"): the product's sites seal an anonymous user
 * only without a plan (one plan read per request); the account's sites stay anonymous-only. Reads the source: a new
 * call site must be put on one of these lists on purpose.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
const PRODUCT = [
  "app/api/analysis/[id]/route.ts",
  "app/api/analyze/[id]/stream/route.ts",
  "app/api/analyze/route.ts",
  "app/api/discover/route.ts",
  "app/api/threads/[id]/seals/[key]/route.ts",
  "app/api/threads/library/route.ts",
  "app/api/threads/open/route.ts",
  "app/api/tools/chat/route.ts",
  "app/api/tools/react/route.ts",
  "app/api/tools/simulate/route.ts",
  "lib/posted/route-gate.ts",
];
const ACCOUNT = [
  "app/(app)/earn/page.tsx",
  "app/(app)/profile/page.tsx",
  "app/(app)/settings/page.tsx",
  "app/api/earn/route.ts",
  "app/api/earn/whop/route.ts",
  "app/api/onboarding/start/route.ts",
  "app/api/profile/creator-profile/route.ts",
  "app/api/settings/account/delete/route.ts",
];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}
const read = (rel: string) => readFileSync(join(SRC, rel), "utf8");
const count = (text: string, call: string) => text.split(call).length - 1;

describe("seal sites", () => {
  it("every product site reads the plan-aware seal once, and never the bare one", () => {
    for (const rel of PRODUCT) {
      const text = read(rel);
      expect(count(text, "isProductSealed("), rel).toBe(1);
      expect(count(text, "isSealedVisitor("), rel).toBe(0);
    }
  });

  it("the bare seal is left only at the account's sites", () => {
    const bare = sources(SRC)
      .filter((p) => readFileSync(p, "utf8").includes("isSealedVisitor("))
      .map((p) => relative(SRC, p))
      .filter((rel) => rel !== "lib/onboarding/verdict-seal.ts" && rel !== "lib/onboarding/product-seal.ts");
    expect(bare.sort()).toEqual([...ACCOUNT].sort());
  });
});
```

`src/lib/posted/__tests__/route-gate-seal.test.ts`:

```ts
/** After posting's gate (route-gate.ts): an anonymous buyer with a trial passes; an anonymous visitor without one is 404. */
import { describe, expect, it, vi } from "vitest";

import { fakeDb, type Row } from "@/test/fake-db";

const h = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => h.client }));

import { postedGate } from "../route-gate";

const ANON = { id: "u1", is_anonymous: true };
const as = (subs: Row[]) => {
  h.client = fakeDb({ user_subscriptions: subs }, { auth: { getUser: async () => ({ data: { user: ANON }, error: null }) } }).client;
};
const req = () => new Request("http://localhost/api/posted", { method: "GET" });

describe("postedGate with the plan", () => {
  it("an anonymous buyer with a running trial gets through", async () => {
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    as([{ user_id: "u1", virtuna_tier: "free", trial_started_at: new Date(Date.now() - 60_000).toISOString(), trial_ends_at: soon }]);
    expect(await postedGate(req(), false)).toEqual({ userId: "u1" });
  });

  it("an anonymous visitor without a plan is still 404", async () => {
    as([]);
    const out = await postedGate(req(), false);
    expect("answer" in out && out.answer.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/onboarding/__tests__/product-seal.test.ts src/lib/onboarding/__tests__/seal-sites.test.ts src/lib/posted/__tests__/route-gate-seal.test.ts` → FAIL: no `product-seal` module; every product site still calls `isSealedVisitor(`.

- [ ] **Step 3: Implement `src/lib/onboarding/product-seal.ts`**

```ts
/**
 * product-seal.ts — the funnel's wall with the plan (spec 2026-12-10 part 2, "Unsealing paid buyers").
 *
 * `isSealedVisitor` is "the session is anonymous" (verdict-seal.ts). A $1 buyer stays anonymous until they confirm an
 * email, and the first run never blocks on that, so at the product's guards (analyze, the analysis and stream reads,
 * thread seals, Discover, Library, After posting, the chat's skill gating, react, simulate) the seal is "anonymous
 * AND no plan": the plan read is the free-build gate's (`payingRow`, free-build.ts:31), once per request. The
 * account's own guards (delete, Earn, Profile's sign-up, onboarding start, Settings) keep `isSealedVisitor`.
 *
 * A failed read seals: an unpaid visitor never gets the verdict by a database hiccup; a buyer's next request reads
 * again.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { payingRow } from "@/lib/billing/free-build";
import { createLogger } from "@/lib/logger";

import { isSealedVisitor } from "./verdict-seal";

const log = createLogger({ module: "onboarding.product-seal" });

export async function isProductSealed(
  db: SupabaseClient,
  user: { id: string; is_anonymous?: boolean } | null | undefined,
  now: Date = new Date(),
): Promise<boolean> {
  if (!user || !isSealedVisitor(user)) return false;
  try {
    const { data, error } = await db.from("user_subscriptions").select("*").eq("user_id", user.id).maybeSingle();
    if (error) {
      log.error("plan read failed, sealing", { code: (error as { code?: unknown }).code ?? null });
      return true;
    }
    return !payingRow(data as Record<string, unknown> | null, now);
  } catch (e) {
    log.error("plan read threw, sealing", { err: e instanceof Error ? e.message : String(e) });
    return true;
  }
}
```

- [ ] **Step 4: Change the product sites.** In each file below, replace the `isSealedVisitor` import with `import { isProductSealed } from "@/lib/onboarding/product-seal";` (keep any other names the file imports from `@/lib/onboarding/verdict-seal`, such as `sealAnalysisPayload` or `sealSimSeals`), then:

| File:line | Before | After |
|---|---|---|
| `src/app/api/analysis/[id]/route.ts:238` | `return Response.json(isSealedVisitor(user) ? sealAnalysisPayload(enriched) : enriched);` | `return Response.json((await isProductSealed(supabase, user)) ? sealAnalysisPayload(enriched) : enriched);` |
| `src/app/api/analyze/[id]/stream/route.ts:203` | `const verdictSealed = isSealedVisitor(user);` | `const verdictSealed = await isProductSealed(supabase, user);` |
| `src/app/api/analyze/route.ts:418` | `const verdictSealed = isSealedVisitor(user);` | `const verdictSealed = await isProductSealed(supabase, user);` |
| `src/app/api/discover/route.ts:69` | `if (isSealedVisitor(user)) {` | `if (await isProductSealed(supabase, user)) {` |
| `src/app/api/threads/[id]/seals/[key]/route.ts:38` | `if (isSealedVisitor(user)) return notFound();` | `if (await isProductSealed(supabase, user)) return notFound();` |
| `src/app/api/threads/library/route.ts:29` | `if (isSealedVisitor(user)) return notFound();` | `if (await isProductSealed(supabase, user)) return notFound();` |
| `src/app/api/threads/open/route.ts:65` | `const wireSeals = isSealedVisitor(user) ? sealSimSeals(simSeals) : simSeals;` | `const wireSeals = (await isProductSealed(supabase, user)) ? sealSimSeals(simSeals) : simSeals;` |
| `src/app/api/tools/react/route.ts:208` | `if (isSealedVisitor(user)) {` | `if (await isProductSealed(supabase, user)) {` |
| `src/app/api/tools/simulate/route.ts:59` | `if (isSealedVisitor(user)) {` | `if (await isProductSealed(supabase, user)) {` |
| `src/lib/posted/route-gate.ts:29` | `if (isSealedVisitor(user)) return { answer: notFound() };` | `if (await isProductSealed(supabase, user)) return { answer: notFound() };` |

In `src/app/api/tools/chat/route.ts`, in `handleChatTurn` right after `noteUsageUser(user.id, "chat");` (line 431) add:

```ts
  // The funnel's wall, with the plan (spec 2026-12-10 part 2): a $1 buyer still anonymous gets the paid chat. One
  // read for the whole turn.
  const sealed = await isProductSealed(supabase, user);
```

and replace each of the nine `isSealedVisitor(user)` in the file (lines 885, 909, 921, 941, 955, 971, 1110, 1114, 1123) with `sealed` (e.g. `!isSealedVisitor(user)` → `!sealed`, `chatModel(isSealedVisitor(user))` → `chatModel(sealed)`, `sealedVisitor: isSealedVisitor(user)` → `sealedVisitor: sealed`). Also update the comment in `src/lib/onboarding/verdict-seal.ts` above `isSealedVisitor` with one line: "The product's guards use `isProductSealed` (anonymous and no plan); this bare rule stays at the account's guards."

- [ ] **Step 5: Run the new tests and every suite of a touched route, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/onboarding src/lib/posted src/app/api/analysis src/app/api/analyze src/app/api/discover src/app/api/threads src/app/api/tools/react src/app/api/tools/simulate` and then, separately, `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/app/api/tools/chat` → green. An existing test that stubs an anonymous session with no `from` still sees the seal (the throw seals); one that stubs an anonymous session whose `from` answers a paying row is now a buyer: read what it meant and keep its claim true.

- [ ] **Step 6: Type-check** — `npx tsc --noEmit -p .`.

- [ ] **Step 7: Commit**

```bash
git add src/lib/onboarding/product-seal.ts src/lib/onboarding/verdict-seal.ts src/lib/onboarding/__tests__/product-seal.test.ts src/lib/onboarding/__tests__/seal-sites.test.ts src/lib/posted/__tests__/route-gate-seal.test.ts src/lib/posted/route-gate.ts "src/app/api/analysis/[id]/route.ts" "src/app/api/analyze/[id]/stream/route.ts" src/app/api/analyze/route.ts src/app/api/discover/route.ts "src/app/api/threads/[id]/seals/[key]/route.ts" src/app/api/threads/library/route.ts src/app/api/threads/open/route.ts src/app/api/tools/chat/route.ts src/app/api/tools/react/route.ts src/app/api/tools/simulate/route.ts
git commit -m "feat(funnel-v3): the product's guards seal an anonymous user only without a plan"
```

---

### Task 13: `/auth/confirm` — sign in by the mail's link, in any browser

**Files:**
- Create: `src/app/auth/confirm/route.ts`, `src/app/auth/__tests__/confirm.test.ts`
- Modify: `src/lib/supabase/middleware.ts:61-67` (`PUBLIC_PATHS`)

**Interfaces:**
- Consumes: `safeNext` (`src/lib/auth/safe-next.ts`), `@supabase/ssr` `createServerClient`.
- Produces: `GET /auth/confirm?token_hash=…&type=email_change|magiclink|email|signup&next=/…` → 307 to `next` (same-origin path only, else `/home`) with the session cookies set; a missing / unknown type, a missing hash or a refused token → 307 `/login?error=…` (`CONFIRM_FAILED`). No PKCE verifier: the confirm mail's button and the ready mail's sign-in link work in Safari or on a laptop, as the same user.

- [ ] **Step 1: Write the failing test** (`src/app/auth/__tests__/confirm.test.ts`)

```ts
/**
 * /auth/confirm (spec part 2, "Confirming the email", step 3). Real: the route and `safeNext`. Stood in for:
 * Supabase's server client (`verifyOtp`, which sets the session cookies through `setAll` when the token is good).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type CookieSet = { name: string; value: string; options: Record<string, unknown> };
const h = vi.hoisted(() => ({ error: null as null | { message: string }, calls: [] as unknown[] }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: { setAll(cookies: CookieSet[]): void } }) => ({
    auth: {
      verifyOtp: async (args: unknown) => {
        h.calls.push(args);
        if (!h.error) options.cookies.setAll([{ name: "sb-proj-auth-token", value: "session", options: { path: "/" } }]);
        return { data: {}, error: h.error };
      },
    },
  }),
}));

import { CONFIRM_FAILED, GET } from "../confirm/route";

const ORIGIN = "http://localhost:3000";
const call = (params: Record<string, string>) => {
  const url = new URL("/auth/confirm", ORIGIN);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return GET(new NextRequest(url));
};
const where = (res: Response) => {
  const u = new URL(res.headers.get("location")!);
  return `${u.pathname}${u.search}`;
};
const FAILED = `/login?error=${encodeURIComponent(CONFIRM_FAILED)}`;

beforeEach(() => {
  h.error = null;
  h.calls = [];
});

describe("GET /auth/confirm", () => {
  it("the confirm mail's button: verifies the email change, sets the session, goes to next", async () => {
    const res = await call({ token_hash: "abc", type: "email_change", next: "/home" });
    expect(res.status).toBe(307);
    expect(where(res)).toBe("/home");
    expect(h.calls).toEqual([{ type: "email_change", token_hash: "abc" }]);
    expect(res.cookies.get("sb-proj-auth-token")?.value).toBe("session");
  });

  it("the ready mail's sign-in link, with a query on next", async () => {
    expect(where(await call({ token_hash: "abc", type: "magiclink", next: "/home?funnel=ready" }))).toBe("/home?funnel=ready");
  });

  it("next is a same-origin path or /home", async () => {
    expect(where(await call({ token_hash: "abc", type: "magiclink", next: "//evil.example" }))).toBe("/home");
    expect(where(await call({ token_hash: "abc", type: "magiclink", next: "https://evil.example/x" }))).toBe("/home");
    expect(where(await call({ token_hash: "abc", type: "magiclink" }))).toBe("/home");
  });

  it("no hash, or a type this route does not take: /login with the sentence, nothing verified", async () => {
    expect(where(await call({ type: "magiclink" }))).toBe(FAILED);
    expect(where(await call({ token_hash: "abc", type: "recovery" }))).toBe(FAILED);
    expect(h.calls).toEqual([]);
  });

  it("a refused token (expired, used): /login with the sentence, no session", async () => {
    h.error = { message: "Token has expired or is invalid" };
    const res = await call({ token_hash: "abc", type: "email_change", next: "/home" });
    expect(where(res)).toBe(FAILED);
    expect(res.cookies.get("sb-proj-auth-token")).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/app/auth/__tests__/confirm.test.ts` → FAIL: no route.

- [ ] **Step 3: Implement `src/app/auth/confirm/route.ts`**

```ts
import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { safeNext } from "@/lib/auth/safe-next";

/**
 * GET /auth/confirm — a mail's link signs the browser in (spec 2026-12-10 part 2, "Confirming the email").
 *
 * Supabase's mails carry `{{ .TokenHash }}`; this route verifies it on the server (`verifyOtp({ type, token_hash })`),
 * sets the session cookies on the redirect and goes to `next`. No PKCE verifier is involved, so it works in any
 * browser: the "Confirm your email" mail opened in Safari, the ready mail's sign-in link on a laptop, as the same user
 * (the 12-07 spec ruled links out because the PKCE callback, /auth/callback, loses the session outside the browser
 * that asked). `next` passes `safeNext` (CR-01). Types: `email_change` (the confirm mail), `magiclink` (the ready
 * mail's link), `email` and `signup` (Supabase's newer names for the same).
 */
const TYPES: ReadonlySet<string> = new Set(["email_change", "magiclink", "email", "signup"]);

export const CONFIRM_FAILED = "That link has expired or was already used. Sign in with your email.";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = request.nextUrl.origin;
  const next = safeNext(searchParams.get("next"), origin);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const failed = () => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(CONFIRM_FAILED)}`, origin));
  if (!tokenHash || !type || !TYPES.has(type)) return failed();

  // The session cookies verifyOtp writes go on the redirect itself (as /auth/callback does).
  const pending: { name: string; value: string; options: Record<string, unknown> }[] = [];
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => pending.push({ name, value, options }));
      },
    },
  });

  const { error } = await supabase.auth.verifyOtp({ type: type as EmailOtpType, token_hash: tokenHash });
  if (error) return failed();

  const res = NextResponse.redirect(new URL(next, origin));
  for (const { name, value, options } of pending) res.cookies.set(name, value, options);
  return res;
}
```

- [ ] **Step 4: Make it public like the callback.** In `src/lib/supabase/middleware.ts`, add `"/auth/confirm",` to `PUBLIC_PATHS` right after `"/auth/callback",`.

- [ ] **Step 5: Run it and the auth callback tests, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/app/auth/__tests__` → green.

- [ ] **Step 6: Commit**

```bash
git add src/app/auth/confirm/route.ts src/app/auth/__tests__/confirm.test.ts src/lib/supabase/middleware.ts
git commit -m "feat(auth): /auth/confirm signs a mail's link in by its token hash, in any browser"
```

---

### Task 14: Whop's failed or canceled return goes back to the locked screen

**Files:**
- Create: `src/lib/funnel-v3/paid-return.ts`, `src/lib/funnel-v3/__tests__/paid-return.test.ts`, `src/app/(app)/home/__tests__/page.paid-return.test.ts`
- Modify: `src/app/(app)/home/page.tsx`

**Interfaces:**
- Consumes: part 1's locked screen reads `payment=failed` and says "The payment didn't go through. Nothing was charged."
- Produces: `paidReturnRedirect(params: Record<string, string | string[] | undefined>): string | null` → `"/start?step=locked&payment=failed"` for `funnel=paid` with `status=failed|canceled`, else null; `HomePage({ searchParams })` redirects on it before anything renders.

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-v3/__tests__/paid-return.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { paidReturnRedirect } from "../paid-return";

describe("paidReturnRedirect", () => {
  it("failed and canceled go back to the locked screen with part 1's sentence", () => {
    expect(paidReturnRedirect({ funnel: "paid", status: "failed", payment: "pay_1" })).toBe("/start?step=locked&payment=failed");
    expect(paidReturnRedirect({ funnel: "paid", status: "canceled" })).toBe("/start?step=locked&payment=failed");
  });
  it("succeeded, no status, or not the funnel's return: Home", () => {
    expect(paidReturnRedirect({ funnel: "paid", status: "succeeded" })).toBeNull();
    expect(paidReturnRedirect({ funnel: "paid" })).toBeNull();
    expect(paidReturnRedirect({ status: "failed" })).toBeNull();
    expect(paidReturnRedirect({ funnel: ["paid", "x"], status: "failed" })).toBeNull();
  });
});
```

`src/app/(app)/home/__tests__/page.paid-return.test.ts`:

```ts
/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));
vi.mock("@/components/app/home/home-page-layout", () => ({ HomePageLayout: () => null }));
vi.mock("@/components/analytics/funnel-view", () => ({ FunnelView: () => null }));

import HomePage from "../page";

describe("/home after Whop", () => {
  it("a failed off-site payment never shows Home", async () => {
    await expect(HomePage({ searchParams: Promise.resolve({ funnel: "paid", status: "failed" }) })).rejects.toThrow(
      "NEXT_REDIRECT /start?step=locked&payment=failed",
    );
  });
  it("a paid return renders Home", async () => {
    await expect(HomePage({ searchParams: Promise.resolve({ funnel: "paid" }) })).resolves.toBeTruthy();
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/paid-return.test.ts "src/app/(app)/home/__tests__/page.paid-return.test.ts"` → FAIL.

- [ ] **Step 3: Implement `src/lib/funnel-v3/paid-return.ts`**

```ts
/**
 * Whop's off-site return (spec part 1, step 5; part 2, "Before the plan lands"): it appends `status` and `payment` to
 * FUNNEL_V3_RETURN_PATH (`/home?funnel=paid`). A failed or canceled bank step goes back to the locked screen, which
 * reads `payment=failed` and says "The payment didn't go through. Nothing was charged."
 */
const one = (v: string | string[] | undefined): string | null => (typeof v === "string" ? v : null);

export function paidReturnRedirect(params: Record<string, string | string[] | undefined>): string | null {
  if (one(params.funnel) !== "paid") return null;
  const status = one(params.status);
  return status === "failed" || status === "canceled" ? "/start?step=locked&payment=failed" : null;
}
```

- [ ] **Step 4: Change `src/app/(app)/home/page.tsx`.** Add `import { redirect } from "next/navigation";` and `import { paidReturnRedirect } from "@/lib/funnel-v3/paid-return";`, and make the page async with its search params:

```tsx
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Funnel v3: Whop's failed or canceled off-site return never shows Home (spec part 2, "Before the plan lands").
  const back = paidReturnRedirect(await searchParams);
  if (back) redirect(back);
  return (
    <>
      {/* Both funnels converge here — §8's `start_landed`. Funnel A arrives from
          /welcome with a calibrated audience; funnel B arrives from /go with none. */}
      <FunnelView event="start_landed" />
      <HomePageLayout />
    </>
  );
}
```

- [ ] **Step 5: Run them, expect PASS** — same command → green. Then `npx tsc --noEmit -p .`.

- [ ] **Step 6: Commit**

```bash
git add src/lib/funnel-v3/paid-return.ts src/lib/funnel-v3/__tests__/paid-return.test.ts "src/app/(app)/home/page.tsx" "src/app/(app)/home/__tests__/page.paid-return.test.ts"
git commit -m "feat(funnel-v3): a failed or canceled Whop return goes back to the locked screen"
```

---

### Task 15: The first run's view (pure): ring, status line, card, upload row, sheet, polls, "It got"

**Files:**
- Create: `src/lib/funnel-v3/first-run-state.ts`, `src/lib/funnel-v3/__tests__/first-run-state.test.ts`

**Interfaces:**
- Consumes: `FirstRunData`, `FirstRunRead` (Task 11, types only); `FIRST_RUN_WORDS` (Task 5); `CALIBRATION_PLAN`, `CALIBRATION_PLAN_DESCRIBED` (`@/lib/audience/calibration-stages`); `viewsWord` (`@/lib/posted/posted-words`); `firstNameOf` (`@/components/home-next/greeting`); `FirstTestInput` (`@/lib/funnel-next/first-test`, type only).
- Produces:
  - `interface FirstRunLocal { testFailure: "failed" | "untestable" | "no_latest" | null; held: FirstTestInput | null; extraRunning: boolean }`, `NO_LOCAL`
  - `isBuilding(fr): boolean`, `isReady(fr): boolean`, `firstTestSent(fr): boolean`, `testsUpload(fr, local): boolean`
  - `WEDGES_BY_STEP = [0, 3, 7, 10]`, `litOf(fr): number`
  - `interface StatusView { text: string; tone: "quiet" | "done" | "problem"; busy: boolean }`, `statusOf(fr): StatusView`
  - `interface GotLine { number: string; unit: string }`, `SO_FAR_MS`, `gotLine(views, postedAt, now): GotLine | null`
  - `type CardView = { kind: "niche"; ready: boolean } | { kind: "problem"; problem: "thin" | "failed"; described: boolean } | { kind: "pending"; head: string; title: string; line: string; cover: string | null; running: boolean; failed: boolean; picks: boolean } | { kind: "result"; head: string; title: string; headline: string | null; completion: number | null; got: GotLine | null; resultId: string }`, `cardOf(fr, local, now): CardView`
  - `interface UploadRowView { line: string; busy: boolean }`, `uploadRowOf(fr, local): UploadRowView | null`
  - `interface SheetView { title: string; ready: boolean; lit: number; steps: Array<{ name: string; at: "done" | "now" | "next" }>; line: string; button: { label: string; action: "close" | "result" }; evidence: { count: number; covers: string[] } | null }`, `sheetOf(fr): SheetView`
  - `pollMsOf(read: FirstRunRead | null | undefined): number | false`
  - `greetingNameOf(fr): string | null`

- [ ] **Step 1: Write the failing test** (`src/lib/funnel-v3/__tests__/first-run-state.test.ts`)

```ts
import { describe, expect, it } from "vitest";

import { CALIBRATION_PLAN, CALIBRATION_PLAN_DESCRIBED } from "@/lib/audience/calibration-stages";

import {
  cardOf,
  gotLine,
  greetingNameOf,
  litOf,
  NO_LOCAL,
  pollMsOf,
  sheetOf,
  statusOf,
  uploadRowOf,
} from "../first-run-state";
import type { FirstRunBuild, FirstRunData, FirstRunTest } from "../first-run-types";
import { FIRST_RUN_WORDS as W } from "../first-run-words";

const NOW = new Date("2026-12-10T12:00:00Z");
const TEST: FirstRunTest = { status: "waiting", subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null };
const BUILD: FirstRunBuild = {
  id: "b1", kind: "account", status: "running", step: 0, videosRead: 0, avatarUrl: null, displayName: null, coverUrl: null,
  audienceId: null, handle: "sierra", retrying: false,
};
const fr = (over: Partial<FirstRunData> = {}, build: Partial<FirstRunBuild> | null = {}, test: Partial<FirstRunTest> = {}): FirstRunData => ({
  plan: true, goal: "grow", platform: "tiktok", handle: "sierra", noAccount: false,
  build: build === null ? null : { ...BUILD, ...build }, test: { ...TEST, ...test },
  email: { address: "a@b.co", confirmed: false, pending: true }, ...over,
});

describe("the ring", () => {
  it("lights 0, 3, 7, 10 by the steps done; all ten once done", () => {
    expect([0, 1, 2, 3].map((step) => litOf(fr({}, { step })))).toEqual([0, 3, 7, 10]);
    expect(litOf(fr({}, { status: "done", step: 2 }))).toBe(10);
    expect(litOf(fr({}, null))).toBe(0);
  });
});

describe("the status line", () => {
  it("follows the build, word for word", () => {
    expect(statusOf(fr({ plan: false }, null))).toEqual({ text: W.status.startingTrial, tone: "quiet", busy: true });
    expect(statusOf(fr({}, { step: 0 })).text).toBe("Building your audience");
    expect(statusOf(fr({}, { step: 1, videosRead: 9 })).text).toBe("Building your audience · 9 videos read");
    expect(statusOf(fr({}, { status: "done", step: 3 }))).toEqual({ text: "Your 1,000 simulated viewers are ready", tone: "done", busy: false });
    expect(statusOf(fr({ noAccount: true }, { kind: "described", handle: null })).text).toBe("Building your audience from your niche");
    expect(statusOf(fr({}, { status: "queued", retrying: true })).text).toBe("Still building…");
    expect(statusOf(fr({}, { status: "thin" }))).toEqual({ text: "We couldn't read @sierra. It may be private or have no posts yet.", tone: "problem", busy: false });
    expect(statusOf(fr({}, { status: "failed" })).text).toBe("That's on our side. Try again.");
    expect(statusOf(fr({ noAccount: true, handle: null }, null)).text).toBe(W.status.nicheFirst);
  });
});

describe("It got", () => {
  it("the views, 'so far' under three days, left out when missing or 0", () => {
    expect(gotLine(604, "2026-12-09T12:00:00Z", NOW)).toEqual({ number: "604", unit: "views so far" });
    expect(gotLine(12_400, "2026-12-01T12:00:00Z", NOW)).toEqual({ number: "12.4K", unit: "views" });
    expect(gotLine(1, "2026-12-01T12:00:00Z", NOW)).toEqual({ number: "1", unit: "view" });
    expect(gotLine(0, "2026-12-09T12:00:00Z", NOW)).toBeNull();
    expect(gotLine(null, null, NOW)).toBeNull();
  });
});

describe("the first Test card", () => {
  it("waits for the audience, with the cover only once read", () => {
    expect(cardOf(fr({}, { videosRead: 0 }), NO_LOCAL, NOW)).toEqual({
      kind: "pending", head: "Your first Test · More views", title: "Your latest post", line: "Runs when your audience is ready",
      cover: null, running: false, failed: false, picks: false,
    });
    expect(cardOf(fr({}, { videosRead: 9, coverUrl: "https://cdn.example/c.jpg" }), NO_LOCAL, NOW)).toMatchObject({ cover: "https://cdn.example/c.jpg" });
  });

  it("plays, then shows the result with It got", () => {
    expect(cardOf(fr({}, { status: "done" }, { status: "running", subject: "latest" }), NO_LOCAL, NOW)).toMatchObject({ kind: "pending", line: "Playing it to your simulated audience", running: true });
    expect(cardOf(fr({ goal: "sell" }, { status: "done" }, { status: "done", subject: "latest", resultId: "r1", headline: "A third leave by 0:03.", completion: 20, views: 604, postedAt: "2026-12-09T12:00:00Z" }), NO_LOCAL, NOW)).toEqual({
      kind: "result", head: "Your first Test · More sales", title: "Your latest post", headline: "A third leave by 0:03.", completion: 20,
      got: { number: "604", unit: "views so far" }, resultId: "r1",
    });
  });

  it("a latest post that cannot be tested turns the card into the upload", () => {
    const card = cardOf(fr({}, { status: "done" }, { status: "ready" }), { ...NO_LOCAL, testFailure: "untestable" }, NOW);
    expect(card).toMatchObject({ kind: "pending", title: "Your first video", line: W.card.untestable, cover: null, picks: true });
    expect(cardOf(fr({}, { status: "done" }, { status: "ready" }), { ...NO_LOCAL, testFailure: "no_latest" }, NOW)).toMatchObject({ line: W.card.noLatest, picks: true });
  });

  it("our failure: the Test didn't finish, with Try again", () => {
    expect(cardOf(fr({}, { status: "done" }, { status: "ready" }), { ...NO_LOCAL, testFailure: "failed" }, NOW)).toMatchObject({ line: "The Test didn't finish.", failed: true });
    expect(cardOf(fr({}, { status: "done" }, { status: "failed" }), NO_LOCAL, NOW)).toMatchObject({ failed: true });
  });

  it("no account: the niche first; then the first video, held until ready", () => {
    expect(cardOf(fr({ noAccount: true, handle: null }, null), NO_LOCAL, NOW)).toEqual({ kind: "niche", ready: true });
    expect(cardOf(fr({ noAccount: true, handle: null, plan: false }, null), NO_LOCAL, NOW)).toEqual({ kind: "niche", ready: false });
    const described = fr({ noAccount: true, handle: null }, { kind: "described", handle: null });
    expect(cardOf(described, NO_LOCAL, NOW)).toMatchObject({ title: "Your first video", line: "Add one to test it on them", picks: true });
    const held = { ...NO_LOCAL, held: { kind: "upload" as const, storagePath: "u1/x.mp4", platform: "tiktok" as const } };
    expect(cardOf(described, held, NOW)).toMatchObject({ line: "Runs when your audience is ready", picks: false });
  });

  it("a build that could not read the account, or failed on our side: the problem card", () => {
    expect(cardOf(fr({}, { status: "thin" }), NO_LOCAL, NOW)).toEqual({ kind: "problem", problem: "thin", described: false });
    expect(cardOf(fr({}, { status: "failed" }), NO_LOCAL, NOW)).toEqual({ kind: "problem", problem: "failed", described: false });
  });
});

describe("the upload row", () => {
  it("runs after the latest post; once it is sent, plays to the audience", () => {
    expect(uploadRowOf(fr(), NO_LOCAL)).toEqual({ line: "Runs after your latest post", busy: false });
    expect(uploadRowOf(fr({}, { status: "done" }, { status: "running" }), NO_LOCAL)).toEqual({ line: "Play it to your 1,000 simulated viewers", busy: false });
    const held = { ...NO_LOCAL, held: { kind: "link" as const, url: "https://www.tiktok.com/@a/video/1" } };
    expect(uploadRowOf(fr(), held)).toEqual({ line: "Runs when your audience is ready", busy: false });
    expect(uploadRowOf(fr({}, { status: "done" }, { status: "running" }), { ...NO_LOCAL, extraRunning: true })).toEqual({ line: "Playing it to your simulated audience", busy: true });
  });
  it("is not drawn when the card itself takes the video", () => {
    expect(uploadRowOf(fr({ noAccount: true }, { kind: "described" }), NO_LOCAL)).toBeNull();
    expect(uploadRowOf(fr({}, { status: "done" }), { ...NO_LOCAL, testFailure: "untestable" })).toBeNull();
  });
});

describe("the build sheet", () => {
  it("building: the steps with their marks, the background line, Look around, the evidence", () => {
    expect(sheetOf(fr({}, { step: 1, videosRead: 12, coverUrl: "https://cdn.example/c.jpg" }))).toEqual({
      title: "Building your audience", ready: false, lit: 3,
      steps: [
        { name: CALIBRATION_PLAN[0], at: "done" },
        { name: CALIBRATION_PLAN[1], at: "now" },
        { name: CALIBRATION_PLAN[2], at: "next" },
      ],
      line: W.sheet.background, button: { label: "Look around", action: "close" },
      evidence: { count: 12, covers: ["https://cdn.example/c.jpg"] },
    });
  });
  it("ready: playing now / Done; result in: See your first result", () => {
    expect(sheetOf(fr({}, { status: "done", step: 3 }, { status: "running", subject: "latest" }))).toMatchObject({ title: "Your audience is ready", line: W.sheet.playing, button: { label: "Done", action: "close" } });
    expect(sheetOf(fr({}, { status: "done", step: 3 }, { status: "done", resultId: "r1" }))).toMatchObject({ line: W.sheet.resultIn, button: { label: "See your first result", action: "result" } });
  });
  it("a niche: its own step names, no evidence card", () => {
    const s = sheetOf(fr({ noAccount: true }, { kind: "described", handle: null, videosRead: 8 }));
    expect(s.steps.map((x) => x.name)).toEqual([...CALIBRATION_PLAN_DESCRIBED]);
    expect(s.evidence).toBeNull();
  });
});

describe("the polls", () => {
  it("3 s while it builds, 10 s while the Test runs, none otherwise (and none before the plan: the plan wait asks)", () => {
    expect(pollMsOf({ userId: "u", firstRun: fr({}, { status: "running" }), confirm: null })).toBe(3000);
    expect(pollMsOf({ userId: "u", firstRun: fr({}, { status: "done" }, { status: "running" }), confirm: null })).toBe(10_000);
    expect(pollMsOf({ userId: "u", firstRun: fr({}, { status: "done" }, { status: "ready" }), confirm: null })).toBe(10_000);
    expect(pollMsOf({ userId: "u", firstRun: fr({}, { status: "done" }, { status: "done", resultId: "r" }), confirm: null })).toBe(false);
    expect(pollMsOf({ userId: "u", firstRun: fr({ plan: false }, null), confirm: null })).toBe(false);
    expect(pollMsOf({ userId: "u", firstRun: null, confirm: null })).toBe(false);
    expect(pollMsOf(undefined)).toBe(false);
  });
});

describe("the greeting's name", () => {
  it("the first word of the name the build read, else none", () => {
    expect(greetingNameOf(fr({}, { displayName: "Sierra Lane" }))).toBe("Sierra");
    expect(greetingNameOf(fr({}, null))).toBeNull();
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/first-run-state.test.ts` → FAIL: no module.

- [ ] **Step 3: Implement `src/lib/funnel-v3/first-run-state.ts`**

```ts
/**
 * first-run-state.ts — what Home's first run draws, from the read and this tab's own knowledge (spec part 2, "Home
 * after paying"). Pure: no React, no request, no clock (`now` is given).
 *
 * `FirstRunLocal` is what only this tab knows: how its first Test ended when no result came (a refused link is not a
 * row the read could find), the video held in this browser, and a held video's Test still running.
 */
import { firstNameOf } from "@/components/home-next/greeting";
import { CALIBRATION_PLAN, CALIBRATION_PLAN_DESCRIBED } from "@/lib/audience/calibration-stages";
import type { FirstTestInput } from "@/lib/funnel-next/first-test";
import { viewsWord } from "@/lib/posted/posted-words";

import type { FirstRunData, FirstRunRead } from "./first-run-types";
import { FIRST_RUN_WORDS } from "./first-run-words";

const W = FIRST_RUN_WORDS;

export interface FirstRunLocal {
  testFailure: "failed" | "untestable" | "no_latest" | null;
  held: FirstTestInput | null;
  extraRunning: boolean;
}

export const NO_LOCAL: FirstRunLocal = { testFailure: null, held: null, extraRunning: false };

export const isBuilding = (fr: FirstRunData): boolean => fr.build?.status === "queued" || fr.build?.status === "running";
export const isReady = (fr: FirstRunData): boolean => fr.build?.status === "done";
export const firstTestSent = (fr: FirstRunData): boolean => fr.test.status === "running" || fr.test.status === "done";

/** The first Test is a video of theirs, not the latest post: no account, a niche, or a latest post that failed to read. */
export function testsUpload(fr: FirstRunData, local: FirstRunLocal): boolean {
  return (
    fr.noAccount ||
    fr.build?.kind === "described" ||
    local.testFailure === "untestable" ||
    local.testFailure === "no_latest" ||
    fr.test.subject === "upload"
  );
}

/** The ring's wedges by steps done (`build-state.ts`'s rule: 0, 3, 7, 10). */
export const WEDGES_BY_STEP = [0, 3, 7, 10] as const;

export function litOf(fr: FirstRunData): number {
  if (!fr.build) return 0;
  if (fr.build.status === "done") return 10;
  return WEDGES_BY_STEP[Math.max(0, Math.min(3, fr.build.step))]!;
}

export interface StatusView {
  text: string;
  tone: "quiet" | "done" | "problem";
  busy: boolean;
}

export function statusOf(fr: FirstRunData): StatusView {
  const b = fr.build;
  if (!b) {
    if (!fr.plan) return { text: W.status.startingTrial, tone: "quiet", busy: true };
    if (fr.noAccount) return { text: W.status.nicheFirst, tone: "quiet", busy: false };
    return { text: W.status.building, tone: "quiet", busy: true };
  }
  if (b.status === "done") return { text: W.status.ready, tone: "done", busy: false };
  if (b.status === "thin") {
    return { text: b.kind === "account" ? W.status.thin(b.handle ?? fr.handle ?? "") : W.status.nicheThin, tone: "problem", busy: false };
  }
  if (b.status === "failed") return { text: W.status.failed, tone: "problem", busy: false };
  if (b.retrying) return { text: W.status.stillBuilding, tone: "quiet", busy: true };
  if (b.kind === "described") return { text: W.status.fromNiche, tone: "quiet", busy: true };
  return { text: b.videosRead > 0 ? W.status.read(b.videosRead) : W.status.building, tone: "quiet", busy: true };
}

export interface GotLine {
  number: string;
  unit: string;
}

/** A post this young still gains views: "so far". */
export const SO_FAR_MS = 3 * 86_400_000;

/** "It got 604 views" (spec: the post's views as the build read them; "so far" under three days; none for 0). */
export function gotLine(views: number | null, postedAt: string | null, now: Date): GotLine | null {
  if (views === null || !Number.isFinite(views) || views <= 0) return null;
  const at = postedAt ? Date.parse(postedAt) : Number.NaN;
  const unit = views === 1 ? "view" : "views";
  return { number: viewsWord(views), unit: Number.isFinite(at) && now.getTime() - at < SO_FAR_MS ? `${unit} so far` : unit };
}

export type CardView =
  | { kind: "niche"; ready: boolean }
  | { kind: "problem"; problem: "thin" | "failed"; described: boolean }
  | { kind: "pending"; head: string; title: string; line: string; cover: string | null; running: boolean; failed: boolean; picks: boolean }
  | { kind: "result"; head: string; title: string; headline: string | null; completion: number | null; got: GotLine | null; resultId: string };

export function cardOf(fr: FirstRunData, local: FirstRunLocal, now: Date): CardView {
  const b = fr.build;
  if (b && (b.status === "thin" || b.status === "failed")) return { kind: "problem", problem: b.status, described: b.kind === "described" };
  if (fr.noAccount && !b) return { kind: "niche", ready: fr.plan };

  const head = W.card.title(W.goal[fr.goal]);
  const upload = testsUpload(fr, local);
  const title = upload ? W.card.firstVideo : W.card.latestPost;
  if (fr.test.status === "done" && fr.test.resultId) {
    return {
      kind: "result",
      head,
      title,
      headline: fr.test.headline,
      completion: fr.test.completion,
      got: gotLine(fr.test.views, fr.test.postedAt, now),
      resultId: fr.test.resultId,
    };
  }
  const running = fr.test.status === "running";
  const failed = !running && (local.testFailure === "failed" || fr.test.status === "failed");
  const line = failed
    ? W.card.failed
    : running
      ? W.card.playing
      : local.testFailure === "untestable"
        ? W.card.untestable
        : local.testFailure === "no_latest"
          ? W.card.noLatest
          : upload && !local.held
            ? W.card.addOne
            : W.card.waits;
  return {
    kind: "pending",
    head,
    title,
    line,
    // Never a placeholder: the latest post's own cover, once the build has read it.
    cover: upload ? null : (b?.coverUrl ?? null),
    running,
    failed,
    picks: upload && !running && !failed && !local.held,
  };
}

export interface UploadRowView {
  line: string;
  busy: boolean;
}

/** The row under the card ("Test a video you haven't posted"); null when the card itself takes the video. */
export function uploadRowOf(fr: FirstRunData, local: FirstRunLocal): UploadRowView | null {
  if (testsUpload(fr, local)) return null;
  if (local.extraRunning) return { line: W.upload.playing, busy: true };
  if (local.held) return { line: isReady(fr) ? W.upload.afterLatest : W.upload.waits, busy: false };
  return { line: isReady(fr) && firstTestSent(fr) ? W.upload.ready : W.upload.afterLatest, busy: false };
}

export interface SheetView {
  title: string;
  ready: boolean;
  lit: number;
  steps: Array<{ name: string; at: "done" | "now" | "next" }>;
  line: string;
  button: { label: string; action: "close" | "result" };
  evidence: { count: number; covers: string[] } | null;
}

export function sheetOf(fr: FirstRunData): SheetView {
  const b = fr.build;
  const described = fr.noAccount || b?.kind === "described";
  const plan = described ? CALIBRATION_PLAN_DESCRIBED : CALIBRATION_PLAN;
  const ready = isReady(fr);
  const step = ready ? plan.length : (b?.step ?? 0);
  const going = b !== null && isBuilding(fr);
  const result = fr.test.status === "done" && fr.test.resultId !== null;
  return {
    title: ready ? W.sheet.ready : W.sheet.building,
    ready,
    lit: litOf(fr),
    steps: plan.map((name, i) => ({ name, at: i < step ? "done" : i === step && going ? "now" : "next" })),
    line: !ready
      ? W.sheet.background
      : result
        ? W.sheet.resultIn
        : described || fr.test.subject === "upload"
          ? W.sheet.readyNoAccount
          : W.sheet.playing,
    button: !ready ? { label: W.sheet.lookAround, action: "close" } : result ? { label: W.sheet.seeResult, action: "result" } : { label: W.sheet.done, action: "close" },
    evidence: !described && b && b.videosRead > 0 ? { count: b.videosRead, covers: b.coverUrl ? [b.coverUrl] : [] } : null,
  };
}

/** How often the read is asked (spec: every 3 s while the build runs, every 10 s while the Test runs; else not). */
export function pollMsOf(read: FirstRunRead | null | undefined): number | false {
  const fr = read?.firstRun;
  if (!fr) return false;
  // Before the plan, the plan wait asks (`usePlanLanded`), and the read follows when it lands.
  if (!fr.plan) return false;
  if (!fr.build) return fr.noAccount ? false : 3000;
  if (isBuilding(fr)) return 3000;
  if (isReady(fr) && (fr.test.status === "ready" || fr.test.status === "running")) return 10_000;
  return false;
}

/** "Good afternoon, Sierra." once the build has read the account; before that, no name. */
export function greetingNameOf(fr: FirstRunData): string | null {
  return firstNameOf(fr.build?.displayName);
}
```

- [ ] **Step 4: Run it, expect PASS** — same command → green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/funnel-v3/first-run-state.ts src/lib/funnel-v3/__tests__/first-run-state.test.ts
git commit -m "feat(funnel-v3): the first run's view: ring, status line, card, upload row, sheet, polls"
```

---

### Task 16: The held Test, and the field's Test held while the audience builds

**Files:**
- Create: `src/lib/funnel-v3/held-test.ts`, `src/lib/funnel-v3/__tests__/held-test.test.ts`
- Modify: `src/components/app/home/composer.tsx` (`handleSubmit`'s Test path, line ~3517; `runBroughtVideo`, line ~4121), `src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx` (one `describe`)

**Interfaces:**
- Consumes: `FirstTestInput` (`@/lib/funnel-next/first-test`), `browserStorage`, the browser Supabase client.
- Produces: `type HeldTest = FirstTestInput`; `HELD_TTL_MS = 20 h`; `readHeld(store?, now?): HeldTest | null`; `writeHeld(test, store?, now?): void`; `clearHeld(store?): void`; `subscribeHeld(cb: () => void): () => void` (held changes and the switch); `setFirstRunHold(on: boolean): void`; `firstRunHoldOn(): boolean`; `uploadTestVideo(file: File): Promise<string | null>` (the composer's own upload: bucket `videos`, `<userId>/<nanoid>.<ext>`); `holdLinkForFirstRun(url: string): boolean`; `holdUploadForFirstRun(file: File, platform: string): Promise<boolean>`.

The hold sits at the client's analyze send (spec part 2, "The first Test"): while the first-run provider (Task 18) has the switch on (a first-run build active, or the audience ready and the first Test not yet sent), the composer's Test send and the Simulate door's brought video put the Test in the held store and clear the field, instead of calling `/api/analyze` on General. One held Test per browser: a newer one replaces it (spec deviation 8), kept 20 h (under the orphan sweep's 24 h, `sweep-orphan-videos/route.ts:28`).

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-v3/__tests__/held-test.test.ts`:

```ts
/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn(async (..._args: unknown[]) => ({ error: null as null | { message: string } }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    storage: { from: (bucket: string) => ({ upload: (...args: unknown[]) => upload(bucket, ...args) }) },
  }),
}));

import {
  clearHeld,
  firstRunHoldOn,
  HELD_TTL_MS,
  holdLinkForFirstRun,
  holdUploadForFirstRun,
  readHeld,
  setFirstRunHold,
  subscribeHeld,
  writeHeld,
} from "../held-test";

afterEach(() => {
  clearHeld();
  setFirstRunHold(false);
  upload.mockClear();
});

describe("the held Test", () => {
  it("holds a link; a newer Test replaces it", () => {
    holdLinkForFirstRun("https://www.tiktok.com/@a/video/1");
    expect(readHeld()).toEqual({ kind: "link", url: "https://www.tiktok.com/@a/video/1" });
    holdLinkForFirstRun("https://www.tiktok.com/@a/video/2");
    expect(readHeld()).toEqual({ kind: "link", url: "https://www.tiktok.com/@a/video/2" });
  });

  it("an upload goes to the videos bucket first; the held Test is its storage path", async () => {
    const file = new File(["bytes"], "Take.MOV", { type: "video/quicktime" });
    expect(await holdUploadForFirstRun(file, "instagram")).toBe(true);
    expect(upload).toHaveBeenCalledWith("videos", expect.stringMatching(/^u1\/[\w-]+\.mov$/), file, { contentType: "video/quicktime", upsert: false });
    expect(readHeld()).toEqual({ kind: "upload", storagePath: expect.stringMatching(/^u1\//), platform: "instagram" });
  });

  it("a refused upload holds nothing", async () => {
    upload.mockResolvedValueOnce({ error: { message: "too big" } });
    expect(await holdUploadForFirstRun(new File(["b"], "a.mp4", { type: "video/mp4" }), "tiktok")).toBe(false);
    expect(readHeld()).toBeNull();
  });

  it("an old or unreadable entry is no held Test", () => {
    const now = Date.now();
    writeHeld({ kind: "link", url: "https://www.tiktok.com/@a/video/1" }, window.localStorage, now - HELD_TTL_MS - 1);
    expect(readHeld(window.localStorage, now)).toBeNull();
    window.localStorage.setItem("attila.firstRun.held", "{not json");
    expect(readHeld()).toBeNull();
    window.localStorage.setItem("attila.firstRun.held", JSON.stringify({ test: { kind: "upload" }, at: now }));
    expect(readHeld(window.localStorage, now)).toBeNull();
  });

  it("the hold switch, and who hears it", () => {
    const heard = vi.fn();
    const stop = subscribeHeld(heard);
    expect(firstRunHoldOn()).toBe(false);
    setFirstRunHold(true);
    expect(firstRunHoldOn()).toBe(true);
    holdLinkForFirstRun("https://www.tiktok.com/@a/video/1");
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    clearHeld();
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
```

Add to the end of `src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx` (it uses that file's own `renderComposer`, `pickSkill`, `text`, `send` and `requests`; add `import { clearHeld, readHeld, setFirstRunHold } from "@/lib/funnel-v3/held-test";` with the other imports):

```tsx
describe("funnel v3's first run: a Test from the field waits for the buyer's audience", () => {
  afterEach(() => {
    setFirstRunHold(false);
    clearHeld();
  });

  it("with the hold on, a link is held, not sent to General: no /api/analyze, the field clears", async () => {
    setFirstRunHold(true);
    await renderComposer();
    await pickSkill("Simulate");
    const link = "https://www.tiktok.com/@creator/video/7460113355847362834";
    fireEvent.change(text(), { target: { value: link } });
    fireEvent.click(send());
    await waitFor(() => expect(readHeld()).toEqual({ kind: "link", url: link }));
    expect(requests("/api/analyze")).toHaveLength(0);
    expect(requests("/api/threads/new")).toHaveLength(0);
    expect(text().value).toBe("");
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/held-test.test.ts` and then `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx` → FAIL (no module; the composer sends to `/api/analyze`).

- [ ] **Step 3: Implement `src/lib/funnel-v3/held-test.ts`**

```ts
/**
 * held-test.ts — a Test held for the buyer's audience (spec part 2, "The first Test"; "An upload here is held until
 * the audience is ready and the first Test has been sent, then sent (held in this browser; a reload keeps it)").
 *
 * The held Test is a `FirstTestInput` (`runFirstTest` sends it when its time comes), kept in local storage: a link,
 * or a video already uploaded to storage (a File cannot survive a reload). One per browser; a newer one replaces it.
 * The switch (`setFirstRunHold`) is the first-run provider's: on, the composer holds a Test from the field here
 * instead of sending it to General.
 */
import { nanoid } from "nanoid";

import type { FirstTestInput } from "@/lib/funnel-next/first-test";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { createClient } from "@/lib/supabase/client";

export type HeldTest = FirstTestInput;

const KEY = "attila.firstRun.held";
/** Under the orphan sweep's 24 h, so a held upload is never swept before it is sent. */
export const HELD_TTL_MS = 20 * 60 * 60_000;

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let holdOn = false;

function valid(t: unknown): t is HeldTest {
  if (!t || typeof t !== "object") return false;
  const x = t as Record<string, unknown>;
  if (x.kind === "link") return typeof x.url === "string" && x.url.startsWith("https://");
  return x.kind === "upload" && typeof x.storagePath === "string" && x.storagePath !== "" && (x.platform === "tiktok" || x.platform === "instagram");
}

export function readHeld(store: Storage | null = browserStorage("local"), now: number = Date.now()): HeldTest | null {
  try {
    const raw = JSON.parse(store?.getItem(KEY) ?? "null") as { test?: unknown; at?: unknown } | null;
    if (!raw || typeof raw.at !== "number" || now - raw.at > HELD_TTL_MS || !valid(raw.test)) return null;
    return raw.test;
  } catch {
    return null;
  }
}

export function writeHeld(test: HeldTest, store: Storage | null = browserStorage("local"), now: number = Date.now()): void {
  store?.setItem(KEY, JSON.stringify({ test, at: now }));
  emit();
}

export function clearHeld(store: Storage | null = browserStorage("local")): void {
  store?.removeItem(KEY);
  emit();
}

export function subscribeHeld(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function setFirstRunHold(on: boolean): void {
  if (holdOn === on) return;
  holdOn = on;
  emit();
}

export function firstRunHoldOn(): boolean {
  return holdOn;
}

/** The composer's upload (bucket `videos`, the user's folder); the storage path, or null when it did not go. */
export async function uploadTestVideo(file: File): Promise<string | null> {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  const userId = data.user?.id;
  if (!userId) return null;
  const ext = (file.name.split(".").pop() ?? "mp4").toLowerCase();
  const path = `${userId}/${nanoid()}.${ext}`;
  const { error } = await supabase.storage.from("videos").upload(path, file, { contentType: file.type || "video/mp4", upsert: false });
  return error ? null : path;
}

export function holdLinkForFirstRun(url: string): boolean {
  writeHeld({ kind: "link", url });
  return true;
}

export async function holdUploadForFirstRun(file: File, platform: string): Promise<boolean> {
  const path = await uploadTestVideo(file);
  if (!path) return false;
  writeHeld({ kind: "upload", storagePath: path, platform: platform === "instagram" ? "instagram" : "tiktok" });
  return true;
}
```

- [ ] **Step 4: Hold at the composer's analyze send.** In `src/components/app/home/composer.tsx` add `import { firstRunHoldOn, holdLinkForFirstRun, holdUploadForFirstRun } from "@/lib/funnel-v3/held-test";` with the other `@/lib` imports. In `handleSubmit`, right after the comment block that opens `// ── Test tool path (pendingSealRef/stream.start exclusive here) ─` and before `if (file !== null) {`, insert:

```tsx
    // Funnel v3's first run (spec 2026-12-10 part 2, "The first Test"): while the buyer's audience builds, a Test from
    // the field is held for it (the first-run card says "Runs when your audience is ready"), never sent to General.
    // Nothing else of a send happens: no turn, no chat, no run.
    if (firstRunHoldOn() && (file !== null || isValidVideoLink)) {
      setSubmitError(null);
      const held = file !== null ? await holdUploadForFirstRun(file, platform) : holdLinkForFirstRun(trimmedUrl);
      if (!held) {
        setSubmitError(ERROR_UPLOAD_FAILED);
        return;
      }
      if (file !== null) setFile(null);
      else setUrl("");
      return;
    }
```

In `runBroughtVideo`, right after `if (!file && url.length === 0) return;`, insert:

```tsx
      // Funnel v3's first run: a brought video waits for the buyer's audience as the field's does.
      if (firstRunHoldOn()) {
        const held = file ? await holdUploadForFirstRun(file, platform) : holdLinkForFirstRun(url);
        if (!held) setSubmitError(ERROR_UPLOAD_FAILED);
        return;
      }
```

- [ ] **Step 5: Run them, expect PASS** — the two commands of Step 2 (one suite at a time) → green, and the rest of that composer file still green (the hold is off by default).

- [ ] **Step 6: Commit**

```bash
git add src/lib/funnel-v3/held-test.ts src/lib/funnel-v3/__tests__/held-test.test.ts src/components/app/home/composer.tsx src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx
git commit -m "feat(funnel-v3): a Test from the field waits for the buyer's audience instead of running on General"
```

---

### Task 17: Confirming the email, never blocking (claim code once, the line, the sheet, Settings, the plan move on)

**Files:**
- Create: `src/lib/funnel-next/claim-sent.ts`, `src/lib/funnel-v3/claim-once.ts`, `src/lib/funnel-v3/confirm-pending.ts`, `src/components/home-next/first-run/confirm-email.tsx`, `src/lib/funnel-v3/__tests__/claim-once.test.ts`, `src/lib/funnel-v3/__tests__/confirm-pending.test.ts`, `src/components/home-next/first-run/__tests__/confirm-email.test.tsx`
- Modify: `src/components/funnel-next/cards/account-card.tsx` (lines 21-62 move to `claim-sent.ts`; props `initialEmail`, `bare`), `src/lib/funnel-next/restore.ts:11` (`PLAN_MOVE_READY = true`), `src/components/funnel-next/__tests__/account-card.test.tsx` (pin the move off for its off-path cases), `src/app/(app)/audience/new/__tests__/page.funnel.test.ts:64-72` (pin the move off when `planMove` is false), `src/app/(app)/settings/page.tsx:41-49`

**Interfaces:**
- Consumes: `sendClaimCode` (`claim-code.ts`), `AccountCard`, `AnswerSheet`, `readLead` (Task 6), `hasPlan` (Task 11), `trackStep` (Task 6), `FIRST_RUN_WORDS` (Task 5).
- Produces: `claim-sent.ts`: `type ClaimSent = { userId: string; email: string; phase: "code" | "taken-code" }`, `readSent(userId): ClaimSent | null`, `keepSent(sent: ClaimSent | null): void`, `markCodeSent(userId, email): void`; `claim-once.ts`: `type ClaimState = "sent" | "taken"`, `claimStateOf(userId, store?): ClaimState | null`, `sendCodeOnce(userId, email, store?): Promise<ClaimState | null>`; `confirm-pending.ts`: `confirmPendingFor(db, user: { id: string; is_anonymous?: boolean }, now: Date): Promise<{ email: string } | null>`; `AccountCard({ userId, next, onDone, initialEmail?, bare? })`; `confirm-email.tsx`: `ConfirmEmailLine({ email, userId, dismissable? })`, `ConfirmEmailSheet({ open, onOpenChange, email, userId, returnFocus })`, `ConfirmEmailSettings({ email, userId })`.

The spec's steps (part 2, "Confirming the email, never blocking"): (1) on the first-run Home, once, the browser asks Supabase to set the lead's email on the anonymous user (`sendCodeOnce` → `sendClaimCode` → `updateUser({ email })`; the provider calls it in Task 18); (2) the template is the owner's ("Later"); (3) `/auth/confirm` is Task 13; (4) after the first result was opened, the quiet line over the field opens a sheet with the account card's code step, dismissable, back next visit until confirmed, and the same line in Settings; (5) an email that already has an account: the sheet says so and the existing restore path moves the trial (`PLAN_MOVE_READY` on now that part 1's webhook writes `whop_email`).

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-v3/__tests__/claim-once.test.ts`:

```ts
/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const supa = vi.hoisted(() => ({ updateUser: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { updateUser: supa.updateUser, getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => ({ upsert: async () => ({ error: null }) }),
  }),
}));

import { readSent } from "@/lib/funnel-next/claim-sent";

import { claimStateOf, sendCodeOnce } from "../claim-once";

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  supa.updateUser.mockReset();
});

describe("sendCodeOnce", () => {
  it("asks Supabase once; the account card then opens at the code", async () => {
    supa.updateUser.mockResolvedValue({ data: { user: { id: "u1", new_email: "buyer@example.com" } }, error: null });
    expect(await sendCodeOnce("u1", "Buyer@Example.com ")).toBe("sent");
    expect(await sendCodeOnce("u1", "buyer@example.com")).toBe("sent");
    expect(supa.updateUser).toHaveBeenCalledTimes(1);
    expect(supa.updateUser).toHaveBeenCalledWith({ email: "buyer@example.com" });
    expect(readSent("u1")).toEqual({ userId: "u1", email: "buyer@example.com", phase: "code" });
  });

  it("an email that already has an account is kept as taken (the sheet says so)", async () => {
    supa.updateUser.mockResolvedValue({ data: { user: null }, error: { code: "email_exists", message: "already registered" } });
    expect(await sendCodeOnce("u1", "member@example.com")).toBe("taken");
    expect(claimStateOf("u1")).toBe("taken");
  });

  it("a send that did not go is tried again next time; another user's state is not this one's", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    supa.updateUser.mockResolvedValue({ data: { user: null }, error: { message: "rate limited" } });
    expect(await sendCodeOnce("u1", "buyer@example.com")).toBeNull();
    expect(claimStateOf("u1")).toBeNull();
    window.localStorage.setItem("attila.firstRun.claim", JSON.stringify({ userId: "someone-else", state: "sent" }));
    expect(claimStateOf("u1")).toBeNull();
  });
});
```

`src/lib/funnel-v3/__tests__/confirm-pending.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { fakeDb } from "@/test/fake-db";

import { confirmPendingFor } from "../confirm-pending";

const NOW = new Date("2026-12-10T12:00:00Z");
const ANON = { id: "u1", is_anonymous: true };

describe("confirmPendingFor (Settings' line)", () => {
  it("an anonymous buyer with a lead email", async () => {
    const db = fakeDb({ funnel_leads: [{ user_id: "u1", email: "buyer@example.com", paid_at: "2026-12-10T11:00:00Z" }] });
    expect(await confirmPendingFor(db.client, ANON, NOW)).toEqual({ email: "buyer@example.com" });
  });
  it("nothing for a member, a lead without an email, or an anonymous visitor who did not pay", async () => {
    expect(await confirmPendingFor(fakeDb({ funnel_leads: [{ user_id: "u1", email: "a@b.co", paid_at: "x" }] }).client, { id: "u1", is_anonymous: false }, NOW)).toBeNull();
    expect(await confirmPendingFor(fakeDb({ funnel_leads: [{ user_id: "u1", email: null, paid_at: "x" }] }).client, ANON, NOW)).toBeNull();
    expect(await confirmPendingFor(fakeDb({ funnel_leads: [{ user_id: "u1", email: "a@b.co", paid_at: null }] }).client, ANON, NOW)).toBeNull();
  });
});
```

`src/components/home-next/first-run/__tests__/confirm-email.test.tsx`:

```tsx
/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { updateUser: vi.fn(), verifyOtp: vi.fn(), getUser: async () => ({ data: { user: { id: "u1" } } }) }, from: () => ({ upsert: async () => ({ error: null }) }) }),
}));

import { settleClock } from "@/components/thread-next/answer-sheet";
import { markCodeSent } from "@/lib/funnel-next/claim-sent";
import { FIRST_RUN_WORDS as W } from "@/lib/funnel-v3/first-run-words";

import { ConfirmEmailLine } from "../confirm-email";

let tick = 0;
beforeEach(() => {
  settleClock.now = () => (tick += 1000);
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(cleanup);

describe("ConfirmEmailLine", () => {
  it("one quiet line; Enter code opens the sheet at the code (the code went out on the first run)", async () => {
    markCodeSent("u1", "buyer@example.com");
    render(<ConfirmEmailLine email="buyer@example.com" userId="u1" />);
    expect(screen.getByText(W.confirm.line)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: W.confirm.action }));
    expect(await screen.findByRole("heading", { name: W.confirm.title })).toBeTruthy();
    expect(screen.getByLabelText("The code from your email")).toBeTruthy();
  });

  it("dismissed: gone for this visit", () => {
    render(<ConfirmEmailLine email="buyer@example.com" userId="u1" />);
    fireEvent.click(screen.getByRole("button", { name: W.confirm.dismiss }));
    expect(screen.queryByText(W.confirm.line)).toBeNull();
    cleanup();
    render(<ConfirmEmailLine email="buyer@example.com" userId="u1" />);
    expect(screen.queryByText(W.confirm.line)).toBeNull();
  });

  it("not dismissable in Settings", () => {
    render(<ConfirmEmailLine email="buyer@example.com" userId="u1" dismissable={false} />);
    expect(screen.queryByRole("button", { name: W.confirm.dismiss })).toBeNull();
  });

  it("Settings: the confirm line and the trial's cancel on Whop", () => {
    render(<ConfirmEmailSettings email="buyer@example.com" userId="u1" />);
    expect(screen.getByText(W.confirm.line)).toBeTruthy();
    expect(screen.getByText("Cancel anytime on Whop: sign in there with buyer@example.com.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Manage on Whop" }).getAttribute("href")).toBe("https://whop.com/hub/memberships");
  });

  it("an email that has an account: the sheet says so, and that only the trial moves", async () => {
    window.localStorage.setItem("attila.firstRun.claim", JSON.stringify({ userId: "u1", state: "taken" }));
    render(<ConfirmEmailLine email="member@example.com" userId="u1" />);
    fireEvent.click(screen.getByRole("button", { name: W.confirm.action }));
    expect(await screen.findByText(W.confirm.taken)).toBeTruthy();
    expect(screen.getByText(W.confirm.takenNote)).toBeTruthy();
    // The email step, prefilled with the lead's email: Send code signs in to that account (the plan move).
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("member@example.com");
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/claim-once.test.ts src/lib/funnel-v3/__tests__/confirm-pending.test.ts src/components/home-next/first-run/__tests__/confirm-email.test.tsx` → FAIL: modules missing.

- [ ] **Step 3: `src/lib/funnel-next/claim-sent.ts`** (lines 21-62 of `account-card.tsx`, moved so the first run can mark a code sent without importing a component)

```ts
import { browserStorage } from "@/lib/onboarding/browser-storage";

/**
 * The code on its way, kept for this tab with the user it was sent for (card 7, and the first run's confirm sheet):
 * the account card mounts again while the buyer saves, and the code already sent is still the one to type. Another
 * user's entry (or one naming none) is not theirs. Gone once saved, or on "Use a different email".
 *
 * `code`: Supabase sent the email-change code (the user id stays). `taken-code`: the address has an account and a
 * sign-in code went there (the plan move).
 */
export type ClaimSent = { userId: string; email: string; phase: "code" | "taken-code" };

const SENT_KEY = "attila.funnel.claim";

export function readSent(userId: string): ClaimSent | null {
  try {
    const raw = JSON.parse(browserStorage("session")?.getItem(SENT_KEY) ?? "null") as Partial<ClaimSent> | null;
    if (
      raw &&
      raw.userId === userId &&
      typeof raw.email === "string" &&
      raw.email.includes("@") &&
      (raw.phase === "code" || raw.phase === "taken-code")
    ) {
      return { userId, email: raw.email, phase: raw.phase };
    }
  } catch {
    // An unreadable value is no code on its way.
  }
  return null;
}

export function keepSent(sent: ClaimSent | null): void {
  try {
    const store = browserStorage("session");
    if (sent) store?.setItem(SENT_KEY, JSON.stringify(sent));
    else store?.removeItem(SENT_KEY);
  } catch (e) {
    console.warn("[funnel] the code on its way not kept", e);
  }
}

/** The first run sent the email-change code: the account card opens at its code step. */
export function markCodeSent(userId: string, email: string): void {
  keepSent({ userId, email: email.trim().toLowerCase(), phase: "code" });
}
```

In `src/components/funnel-next/cards/account-card.tsx`: delete `type Sent`, `SENT_KEY`, `readSent`, `keepSent` and their comment (lines 23-62, keep `type Phase`), import `import { keepSent, readSent } from "@/lib/funnel-next/claim-sent";`, drop the now unused `browserStorage` import only if nothing else uses it (the `save` function still does: keep it), and change the component's signature and first states:

```tsx
export function AccountCard({
  userId,
  next,
  onDone,
  initialEmail,
  bare = false,
}: {
  userId: string;
  next: string;
  onDone(notice?: string): Promise<boolean>;
  /** The address to start from (the first run's confirm sheet: the lead's email). */
  initialEmail?: string;
  /** Inside a sheet with its own title: no title and no lead line. */
  bare?: boolean;
}) {
```

`const [email, setEmail] = useState(kept?.email ?? initialEmail ?? "");`, and wrap the title block:

```tsx
      {!bare && (
        <div>
          <CardTitle>{w.title}</CardTitle>
          <p className="mt-1 text-ui text-foreground-secondary">{w.lead}</p>
        </div>
      )}
```

- [ ] **Step 4: Turn the plan move on.** `src/lib/funnel-next/restore.ts:11` → `export const PLAN_MOVE_READY = true;` and its doc comment's last sentence → "On since part 1's webhook writes Whop's buyer email (`onTrialStarted`, 2026-12-10)." Keep the off path tested where it is tested:
  - `src/components/funnel-next/__tests__/account-card.test.tsx`, after the `vi.mock("@/lib/funnel-next/navigate", …)` line:

```ts
// These cases are card 7 with the plan move OFF (its own file, account-card.plan-move.test.tsx, has it on).
vi.mock("@/lib/funnel-next/restore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/funnel-next/restore")>()),
  PLAN_MOVE_READY: false,
}));
```

  - `src/app/(app)/audience/new/__tests__/page.funnel.test.ts`, in `load()`, replace the `if (planMove) { vi.doMock(…) }` block with one that always pins it:

```ts
  vi.doMock("@/lib/funnel-next/restore", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/funnel-next/restore")>()),
    PLAN_MOVE_READY: planMove,
  }));
```

- [ ] **Step 5: `src/lib/funnel-v3/claim-once.ts`**

```ts
/**
 * claim-once.ts — the first run asks Supabase, once, to set the lead's email on the anonymous user (spec part 2,
 * "Confirming the email", 1: `sendClaimCode` → `updateUser({ email })`, the user id stays; Supabase mails its "Change
 * email address" template, the code and the /auth/confirm button). Kept per user in this browser: `sent` (the
 * account card then opens at its code step) or `taken` (the address already has an account: the sheet offers the
 * plan move). A send that did not go is tried again next time.
 */
import { sendClaimCode } from "@/lib/funnel-next/claim-code";
import { markCodeSent } from "@/lib/funnel-next/claim-sent";
import { browserStorage } from "@/lib/onboarding/browser-storage";

export type ClaimState = "sent" | "taken";

const KEY = "attila.firstRun.claim";

export function claimStateOf(userId: string, store: Storage | null = browserStorage("local")): ClaimState | null {
  try {
    const raw = JSON.parse(store?.getItem(KEY) ?? "null") as { userId?: unknown; state?: unknown } | null;
    return raw && raw.userId === userId && (raw.state === "sent" || raw.state === "taken") ? raw.state : null;
  } catch {
    return null;
  }
}

export async function sendCodeOnce(userId: string, email: string, store: Storage | null = browserStorage("local")): Promise<ClaimState | null> {
  const kept = claimStateOf(userId, store);
  if (kept) return kept;
  const r = await sendClaimCode(email);
  const state: ClaimState | null = r.ok ? "sent" : r.taken ? "taken" : null;
  if (state) store?.setItem(KEY, JSON.stringify({ userId, state }));
  if (r.ok) markCodeSent(userId, email);
  else if (!state) console.warn("[funnel-v3] the confirm code did not go", r.error);
  return state;
}
```

- [ ] **Step 6: `src/lib/funnel-v3/confirm-pending.ts`**

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

import { hasPlan } from "./first-run-read";
import { readLead } from "./lead";

/**
 * Settings' confirm line (spec part 2, "The same line sits in Settings"): an anonymous user who pays and gave an
 * email in the funnel. Settings shows an anonymous session nothing else (an account site; spec deviation 4).
 */
export async function confirmPendingFor(
  db: SupabaseClient,
  user: { id: string; is_anonymous?: boolean },
  now: Date,
): Promise<{ email: string } | null> {
  if (user.is_anonymous !== true) return null;
  const lead = await readLead(db, user.id);
  if (!lead?.email) return null;
  const paid = lead.paid_at !== null || (await hasPlan(db, user.id, now));
  return paid ? { email: lead.email } : null;
}
```

- [ ] **Step 7: `src/components/home-next/first-run/confirm-email.tsx`**

```tsx
"use client";

import { useRef, useState } from "react";

import { AccountCard } from "@/components/funnel-next/cards/account-card";
import { AnswerSheet } from "@/components/thread-next/answer-sheet";
import { claimStateOf } from "@/lib/funnel-v3/claim-once";
import { trackStep } from "@/lib/funnel-v3/events";
import { FIRST_RUN_WORDS } from "@/lib/funnel-v3/first-run-words";
import { browserStorage } from "@/lib/onboarding/browser-storage";

const W = FIRST_RUN_WORDS.confirm;
/** Dismissed for this visit (a tab); back on the next. */
const DISMISS_KEY = "attila.firstRun.confirmDismissed";

/**
 * The confirm sheet (spec part 2, "Confirming the email", 4-5): the account card's code step, the lead's email filled
 * in. When that email already has an account, two lines first: it does, and only the trial moves there (the audience
 * and the first result stay on this user). Confirmed or moved: Home loads again with the new session.
 */
export function ConfirmEmailSheet({
  open,
  onOpenChange,
  email,
  userId,
  returnFocus,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  email: string;
  userId: string;
  returnFocus: HTMLElement | null;
}) {
  const taken = claimStateOf(userId) === "taken";
  return (
    <AnswerSheet open={open} onOpenChange={onOpenChange} title={W.title} returnFocus={returnFocus}>
      {taken && (
        <div className="mb-4 px-0.5">
          <p className="text-ui text-foreground">{W.taken}</p>
          <p className="mt-1 text-meta text-foreground-secondary">{W.takenNote}</p>
        </div>
      )}
      <AccountCard
        bare
        userId={userId}
        next="/home"
        initialEmail={email}
        onDone={async () => {
          trackStep("email_confirmed");
          window.location.assign("/home");
          return true;
        }}
      />
    </AnswerSheet>
  );
}

/** "Confirm your email to keep your account · Enter code": one quiet line over the field (and in Settings). */
export function ConfirmEmailLine({ email, userId, dismissable = true }: { email: string; userId: string; dismissable?: boolean }) {
  const [hidden, setHidden] = useState(() => dismissable && browserStorage("session")?.getItem(DISMISS_KEY) === "1");
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  if (hidden) return null;
  return (
    <>
      <div data-confirm-line="" className="flex min-h-11 items-center gap-1 px-2 text-meta text-foreground-secondary">
        <span className="min-w-0 truncate">{W.line}</span>
        <span aria-hidden>·</span>
        <button ref={opener} type="button" onClick={() => setOpen(true)} className="tap-44 shrink-0 font-[620] text-foreground">
          {W.action}
        </button>
        {dismissable && (
          <button
            type="button"
            aria-label={W.dismiss}
            onClick={() => {
              browserStorage("session")?.setItem(DISMISS_KEY, "1");
              setHidden(true);
            }}
            className="tap-44 ml-auto flex size-8 shrink-0 items-center justify-center rounded-full text-foreground-secondary hover:bg-hover"
          >
            <svg aria-hidden width={12} height={12} viewBox="0 0 12 12">
              <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      <ConfirmEmailSheet open={open} onOpenChange={setOpen} email={email} userId={userId} returnFocus={opener.current} />
    </>
  );
}

/** The trial's cancel, for a buyer who has not confirmed yet: part 1 promises "Cancel anytime in Settings". */
const WHOP_MEMBERSHIPS = "https://whop.com/hub/memberships";

/** Settings for an anonymous buyer: the confirm line (not dismissable) and the trial's cancel (spec deviation 4). */
export function ConfirmEmailSettings({ email, userId }: { email: string; userId: string }) {
  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-col gap-4 px-4 py-10">
      <ConfirmEmailLine email={email} userId={userId} dismissable={false} />
      <section className="flex items-center justify-between gap-4 rounded-2xl bg-surface p-4 shadow-[var(--shadow-rest)]">
        <span className="flex min-w-0 flex-col">
          <span className="text-ui font-[640] text-foreground">{W.settings.trialTitle}</span>
          <span className="text-meta text-foreground-secondary">{W.settings.trialLine(email)}</span>
        </span>
        <Button variant="secondary" asChild>
          <a href={WHOP_MEMBERSHIPS} target="_blank" rel="noopener noreferrer">
            {W.settings.manage}
          </a>
        </Button>
      </section>
    </main>
  );
}
```

- [ ] **Step 8: Settings.** Add to `FIRST_RUN_WORDS.confirm` (Task 5's file; the component's `W` is `FIRST_RUN_WORDS.confirm`) `settings: { trialTitle: "Your trial", trialLine: (email: string) => \`Cancel anytime on Whop: sign in there with ${email}.\`, manage: "Manage on Whop" }` (import `ConfirmEmailSettings` in the component test alongside `ConfirmEmailLine`; the test asserts the literal strings; add `import { Button } from "@/components/ui/button";` to the component). In `src/app/(app)/settings/page.tsx`, new-look branch, replace `if (!user || isSealedVisitor(user)) return null;` with:

```tsx
    if (!user) return null;
    if (isSealedVisitor(user)) {
      // Funnel v3 (spec part 2, "The same line sits in Settings"): an anonymous buyer sees the confirm line and the trial's cancel.
      const pending = await confirmPendingFor(createServiceClient() as unknown as SupabaseClient, user, new Date()).catch(() => null);
      return pending ? <ConfirmEmailSettings email={pending.email} userId={user.id} /> : null;
    }
```

with the imports `import type { SupabaseClient } from "@supabase/supabase-js";`, `import { createServiceClient } from "@/lib/supabase/service";`, `import { confirmPendingFor } from "@/lib/funnel-v3/confirm-pending";`, `import { ConfirmEmailSettings } from "@/components/home-next/first-run/confirm-email";`.

- [ ] **Step 9: Run the new tests and the account card's and the audience page's, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/claim-once.test.ts src/lib/funnel-v3/__tests__/confirm-pending.test.ts src/components/home-next/first-run/__tests__/confirm-email.test.tsx src/components/funnel-next/__tests__ "src/app/(app)/audience/new/__tests__" src/lib/onboarding/__tests__/seal-sites.test.ts` → green.

- [ ] **Step 10: Commit**

```bash
git add src/lib/funnel-next/claim-sent.ts src/lib/funnel-v3/claim-once.ts src/lib/funnel-v3/confirm-pending.ts src/components/home-next/first-run/confirm-email.tsx src/lib/funnel-v3/__tests__/claim-once.test.ts src/lib/funnel-v3/__tests__/confirm-pending.test.ts src/components/home-next/first-run/__tests__/confirm-email.test.tsx src/components/funnel-next/cards/account-card.tsx src/lib/funnel-next/restore.ts src/components/funnel-next/__tests__/account-card.test.tsx "src/app/(app)/audience/new/__tests__/page.funnel.test.ts" "src/app/(app)/settings/page.tsx"
git commit -m "feat(funnel-v3): confirm the email without blocking: the code once, a quiet line, the sheet, the plan move on"
```

---

### Task 18: The first-run provider: the read, the plan wait, the first Test in the browser, toasts, events

**Files:**
- Create: `src/lib/paywall/use-plan-landed.ts`, `src/components/home-next/first-run/use-first-run-read.ts`, `src/components/home-next/first-run/first-run-provider.tsx`, `src/components/home-next/first-run/__tests__/first-run-provider.test.tsx`
- Modify: `src/components/funnel-next/cards/unlocking-card.tsx` (its wait becomes the hook), `src/components/shell/next-shell.tsx:146` (mount the provider inside `GuideBuildProvider`)

**Interfaces:**
- Consumes: `useFunnelV3On` (part 1), `waitForPlan`, `planShows` (`@/lib/paywall/open`), `runFirstTest`, `latestPostUrl`, `FirstTestError`, `FirstTestInput` (`@/lib/funnel-next/first-test`), `sendCodeOnce` (Task 17), `trackStep` (Task 6), the view helpers (Task 15), the held store (Task 16), `resultHref`, `validateVideoFile` (`@/lib/video-file`), `useToast`.
- Produces:
  - `usePlanLanded(enabled: boolean, onLanded: () => void): { still: boolean }` (UnlockingCard's logic: `waitForPlan` 25 s, then one `planShows` every `QUIET_MS` = 10 s) and `QUIET_MS` (re-exported by `unlocking-card.tsx`).
  - `FIRST_RUN_KEY`, `notePaidReturn(): boolean`, `useFirstRunRead(enabled: boolean, paidReturn: boolean)` (TanStack query; `refetchInterval: pollMsOf`, never in the background).
  - `FirstRunProvider({ children })`, `useFirstRun(): FirstRun` where `interface FirstRun { read: FirstRunData | null; userId: string | null; confirm: { email: string } | null; local: FirstRunLocal; sheetOpen: boolean; openSheet(): void; closeSheet(): void; refresh(): void; giveNiche(description: string): Promise<boolean>; addAccount(a: { platform: "tiktok" | "instagram"; handle: string }): Promise<boolean>; retryBuild(): Promise<void>; retryTest(): void; pickVideo(file: File): Promise<void>; openResult(): void }`. Without the provider (or with v3 off) every field is inert (`read: null`).

What the provider does (spec part 2): reads `GET /api/funnel/first-run` only with v3 on for the browser; while the plan is not there, the plan wait asks and the read follows when it lands; the hold switch is on from the first read until the first Test is sent; when the read says the audience is ready and no first Test started, it runs today's `runFirstTest` once on the audience with `latestPostUrl(platform)` (or the held video when the card is an upload), stamping the lead first (`test_started`) and `test_failed` when it ends without a result (never for `unknown`: the run may still finish, and the read finds it); a held Test goes after the first; the claim code is asked once; toasts one at a time ("Trial started · $1 paid" when the plan shows in the tab that paid, "Your simulated audience is ready · View" once per build in this browser, "Your first result is in" once per result); events `home_first_run`, `trial_ready`, `niche_given`, `first_test_sent`, `first_result_seen`.

- [ ] **Step 1: Write the failing test** (`src/components/home-next/first-run/__tests__/first-run-provider.test.tsx`)

```tsx
/** @vitest-environment happy-dom */
/**
 * The first-run provider (spec part 2, D4 "the browser runs it"). Real: the provider, the read hook, the view rules,
 * runFirstTest, latestPostUrl, the held store, the claim. Stood in for: the network (`fetch`, by address) and
 * Supabase's browser client (the claim's `updateUser`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import type { FirstRunData, FirstRunRead } from "@/lib/funnel-v3/first-run-types";
import { clearHeld, firstRunHoldOn, holdLinkForFirstRun, readHeld } from "@/lib/funnel-v3/held-test";
import { renderWithClient } from "@/test/render-with-client";

const h = vi.hoisted(() => ({
  read: null as unknown,
  calls: [] as Array<{ url: string; method: string; body: unknown }>,
  analyze: { status: 200, body: {} as unknown },
  updateUser: vi.fn(async () => ({ data: { user: { id: "u1", new_email: "a@b.co" } }, error: null })),
  push: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { updateUser: h.updateUser, getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => ({ upsert: async () => ({ error: null }) }),
  }),
}));

import { FirstRunProvider, useFirstRun } from "../first-run-provider";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method ?? "GET";
  let body: unknown = null;
  try {
    body = init?.body ? JSON.parse(String(init.body)) : null;
  } catch {
    body = String(init?.body); // the analytics beacon's text, say
  }
  h.calls.push({ url, method, body });
  if (url.startsWith("/api/funnel/first-run")) {
    if (method === "GET") return json(h.read);
    // As the server does: a start makes the read say "running"; a failure makes it "ready" again.
    const { action } = JSON.parse(String(init!.body)) as { action: string };
    const read = h.read as FirstRunRead;
    const status = action === "test_started" ? "running" : action === "test_failed" ? "ready" : null;
    if (read.firstRun && status) read.firstRun = { ...read.firstRun, test: { ...read.firstRun.test, status } };
    return new Response(null, { status: 204 });
  }
  if (url.startsWith("/api/account-posts/latest")) return json({ url: "https://www.tiktok.com/@sierra/video/7391234567890123456", coverUrl: null, postedAt: "2026-12-09T10:00:00.000Z", views: 604 });
  if (url === "/api/threads/new") return json({ threadId: "t1" });
  if (url.startsWith("/api/threads/")) return json({});
  if (url === "/api/analyze") return json(h.analyze.body, h.analyze.status);
  if (url.startsWith("/api/subscription")) return json({ tier: "starter", isTrial: true });
  return json({}, 404);
});

const base: FirstRunData = {
  plan: true, goal: "grow", platform: "tiktok", handle: "sierra", noAccount: false,
  build: { id: "b1", kind: "account", status: "done", step: 3, videosRead: 12, avatarUrl: null, displayName: "Sierra Lane", coverUrl: null, audienceId: "aud-1", handle: "sierra", retrying: false },
  test: { status: "ready", subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null },
  email: { address: "a@b.co", confirmed: true, pending: false },
};
const readOf = (over: Partial<FirstRunData> = {}): FirstRunRead => ({ userId: "u1", confirm: null, firstRun: { ...base, ...over } });
const sent = (path: string) => h.calls.filter((c) => c.url.startsWith(path));
const actions = () => sent("/api/funnel/first-run").filter((c) => c.method === "POST").map((c) => (c.body as { action: string }).action);

function Probe() {
  const f = useFirstRun();
  return (
    <div>
      <p data-testid="probe">{JSON.stringify({ test: f.read?.test.status ?? null, failure: f.local.testFailure })}</p>
      <button type="button" onClick={f.refresh}>refresh</button>
    </div>
  );
}
const mount = () => renderWithClient(<FirstRunProvider><Probe /></FirstRunProvider>);
const probe = () => JSON.parse(screen.getByTestId("probe").textContent ?? "{}") as { test: string | null; failure: string | null };

beforeEach(() => {
  document.cookie = "funnel_v3=1; path=/";
  window.localStorage.clear();
  window.sessionStorage.clear();
  h.calls = [];
  h.analyze = { status: 200, body: {} };
  h.updateUser.mockClear();
  h.push.mockClear();
  vi.stubGlobal("fetch", fetchStub);
});
afterEach(() => {
  cleanup();
  clearHeld();
  vi.unstubAllGlobals();
  document.cookie = "funnel_v3=; path=/; max-age=0";
});

describe("FirstRunProvider", () => {
  it("v3 off for this browser: no read at all", async () => {
    document.cookie = "funnel_v3=; path=/; max-age=0";
    h.read = readOf();
    mount();
    await new Promise((r) => setTimeout(r, 50));
    expect(sent("/api/funnel/first-run")).toEqual([]);
  });

  it("audience ready, no Test yet: runs the first Test once on the latest post, the lead stamped first", async () => {
    h.read = readOf();
    mount();
    await waitFor(() => expect(sent("/api/analyze")).toHaveLength(1));
    // The Test's own requests and the lead's stamp, in order (the reads and the analytics beacon left out).
    const flow = h.calls.filter((c) => /^\/api\/(account-posts|threads|analyze)/.test(c.url) || (c.url.startsWith("/api/funnel/first-run") && c.method === "POST"));
    expect(flow.map((c) => `${c.method} ${c.url.split("?")[0]}`)).toEqual([
      "GET /api/account-posts/latest",
      "POST /api/funnel/first-run",
      "POST /api/threads/new",
      "PATCH /api/threads/t1",
      "POST /api/analyze",
    ]);
    expect(sent("/api/analyze")[0]!.body).toMatchObject({ input_mode: "video_url", video_url: "https://www.tiktok.com/@sierra/video/7391234567890123456" });
    expect(actions()).toEqual(["test_started"]);
    fireEvent.click(screen.getByRole("button", { name: "refresh" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(sent("/api/analyze")).toHaveLength(1);
  });

  it("a latest post that is a photo: test_failed, the card becomes the upload, no second run", async () => {
    h.read = readOf();
    h.analyze = { status: 422, body: { cause: "postIsPhoto" } };
    mount();
    await waitFor(() => expect(probe().failure).toBe("untestable"));
    expect(actions()).toEqual(["test_started", "test_failed"]);
    fireEvent.click(screen.getByRole("button", { name: "refresh" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(sent("/api/analyze")).toHaveLength(1);
  });

  it("the hold is on while the audience builds", async () => {
    h.read = readOf({ build: { ...base.build!, status: "running", step: 1, audienceId: null }, test: { ...base.test, status: "waiting" } });
    mount();
    await waitFor(() => expect(firstRunHoldOn()).toBe(true));
    expect(sent("/api/analyze")).toHaveLength(0);
  });

  it("a held video goes right after the first Test, then it is no longer held", async () => {
    holdLinkForFirstRun("https://www.tiktok.com/@sierra/video/7000000000000000001");
    h.read = readOf();
    mount();
    await waitFor(() => expect(sent("/api/analyze")).toHaveLength(2));
    expect(sent("/api/analyze").map((c) => (c.body as { video_url: string }).video_url)).toEqual([
      "https://www.tiktok.com/@sierra/video/7391234567890123456",
      "https://www.tiktok.com/@sierra/video/7000000000000000001",
    ]);
    expect(readHeld()).toBeNull();
  });

  it("an unconfirmed email: the claim code is asked once", async () => {
    h.read = readOf({ build: { ...base.build!, status: "running", audienceId: null }, test: { ...base.test, status: "waiting" }, email: { address: "a@b.co", confirmed: false, pending: false } });
    mount();
    await waitFor(() => expect(h.updateUser).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "refresh" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(h.updateUser).toHaveBeenCalledTimes(1);
    expect(h.updateUser).toHaveBeenCalledWith({ email: "a@b.co" });
  });

  it("the first result in: one toast", async () => {
    h.read = readOf({ test: { ...base.test, status: "done", subject: "latest", resultId: "r1", headline: "A third leave by 0:03.", completion: 20 } });
    mount();
    expect(await screen.findByText("Your first result is in")).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/home-next/first-run/__tests__/first-run-provider.test.tsx` → FAIL: no provider.

- [ ] **Step 3: `src/lib/paywall/use-plan-landed.ts`** (UnlockingCard's wait, without its card)

```ts
"use client";

import { useEffect, useRef, useState } from "react";

import { planShows, waitForPlan } from "./open";

/** After the 25 s check, one quiet read this far apart until the webhook's plan lands (spec §3 "Slow webhook"). */
export const QUIET_MS = 10_000;

/**
 * Paid, and the plan not on this user yet (Whop's webhook writes it): the paywall's 25 s check (`waitForPlan`), then
 * one quiet read every `QUIET_MS` while `enabled`. `onLanded` each time a read shows the plan (the caller reads its
 * facts again and turns `enabled` off). `still`: the 25 s passed without it. Never the price.
 */
export function usePlanLanded(enabled: boolean, onLanded: () => void): { still: boolean } {
  const [still, setStill] = useState(false);
  const onLandedRef = useRef(onLanded);
  useEffect(() => {
    onLandedRef.current = onLanded;
  }, [onLanded]);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const quietly = () => {
      timer = setTimeout(async () => {
        const shows = await planShows();
        if (!alive) return;
        if (shows) onLandedRef.current();
        quietly();
      }, QUIET_MS);
    };
    void waitForPlan(() => alive).then((shows) => {
      if (!alive) return;
      if (shows) onLandedRef.current();
      else setStill(true);
      quietly();
    });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [enabled]);

  return { still };
}
```

`src/components/funnel-next/cards/unlocking-card.tsx` becomes:

```tsx
"use client";

import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { usePlanLanded } from "@/lib/paywall/use-plan-landed";

import { CardTitle } from "./card-title";

export { QUIET_MS } from "@/lib/paywall/use-plan-landed";

const w = FUNNEL_WORDS.unlocking;

/**
 * Paid, and the plan not on this user yet: the plan wait (`usePlanLanded`), and its card: the title, then one quiet
 * sentence once the 25 s passed. The sentence's line is always in the card, a polite live region, empty until it
 * speaks. Gone, the card leaves no timer of its own behind.
 */
export function UnlockingCard({ onLanded }: { onLanded(): void }) {
  const { still } = usePlanLanded(true, onLanded);
  return (
    <div className="flex flex-col gap-3">
      <CardTitle>{w.title}</CardTitle>
      <p role="status" data-unlocking-still="" className={still ? "text-ui text-foreground-secondary" : "sr-only"}>
        {still ? w.still : ""}
      </p>
    </div>
  );
}
```

- [ ] **Step 4: `src/components/home-next/first-run/use-first-run-read.ts`**

```ts
"use client";

import { useQuery } from "@tanstack/react-query";

import { pollMsOf } from "@/lib/funnel-v3/first-run-state";
import type { FirstRunRead } from "@/lib/funnel-v3/first-run-types";
import { browserStorage } from "@/lib/onboarding/browser-storage";

export const FIRST_RUN_KEY = ["funnel", "first-run"] as const;

const PAID_KEY = "attila.firstRun.paidReturn";

/**
 * This tab came back from paying (`/home?funnel=paid`): kept for the tab, so a reload or another page still asks with
 * `paid=1` until the plan shows ("Starting your trial…" while Whop's webhook is on its way). Browser only.
 */
export function notePaidReturn(): boolean {
  if (typeof window === "undefined") return false;
  const store = browserStorage("session");
  const params = new URLSearchParams(window.location.search);
  const status = params.get("status");
  if (params.get("funnel") === "paid" && status !== "failed" && status !== "canceled") store?.setItem(PAID_KEY, "1");
  return store?.getItem(PAID_KEY) === "1";
}

/** GET /api/funnel/first-run, polled by `pollMsOf` (3 s building, 10 s while the Test runs), never in the background. */
export function useFirstRunRead(enabled: boolean, paidReturn: boolean) {
  return useQuery({
    queryKey: FIRST_RUN_KEY,
    enabled,
    queryFn: async (): Promise<FirstRunRead> => {
      const res = await fetch(`/api/funnel/first-run${paidReturn ? "?paid=1" : ""}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`first-run read ${res.status}`);
      return (await res.json()) as FirstRunRead;
    },
    refetchInterval: (q) => pollMsOf(q.state.data),
    refetchIntervalInBackground: false,
    staleTime: 0,
  });
}
```

- [ ] **Step 5: `src/components/home-next/first-run/first-run-provider.tsx`**

```tsx
"use client";

/**
 * The first run after paying (spec 2026-12-10 part 2), owned by the new-look shell so it outlives a page (the
 * sidebar's building note, the sheet and the toasts are not Home's alone). See the plan's Task 18 for the list of
 * what it does; the rules themselves are pure (`first-run-state.ts`), the server's are in the read.
 *
 * D4: the browser runs the first Test, here, the moment the read says the audience is ready, and, if the tab was
 * closed, the next time Home opens: today's `runFirstTest` (a thread pinned to the audience, then `/api/analyze`).
 */
import * as React from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { useToast } from "@/components/ui/toast";
import { FirstTestError, latestPostUrl, runFirstTest, type FirstTestInput } from "@/lib/funnel-next/first-test";
import { useFunnelV3On } from "@/lib/funnel-next/use-funnel-on";
import { sendCodeOnce } from "@/lib/funnel-v3/claim-once";
import { trackStep } from "@/lib/funnel-v3/events";
import { firstTestSent, isReady, NO_LOCAL, testsUpload, type FirstRunLocal } from "@/lib/funnel-v3/first-run-state";
import type { FirstRunAction, FirstRunData } from "@/lib/funnel-v3/first-run-types";
import { FIRST_RUN_WORDS } from "@/lib/funnel-v3/first-run-words";
import { clearHeld, readHeld, setFirstRunHold, subscribeHeld, uploadTestVideo, writeHeld } from "@/lib/funnel-v3/held-test";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { usePlanLanded } from "@/lib/paywall/use-plan-landed";
import { resultHref } from "@/lib/result/href";
import { validateVideoFile } from "@/lib/video-file";

import { notePaidReturn, useFirstRunRead } from "./use-first-run-read";

const W = FIRST_RUN_WORDS;

export interface FirstRun {
  read: FirstRunData | null;
  userId: string | null;
  confirm: { email: string } | null;
  local: FirstRunLocal;
  sheetOpen: boolean;
  openSheet(): void;
  closeSheet(): void;
  refresh(): void;
  giveNiche(description: string): Promise<boolean>;
  addAccount(a: { platform: "tiktok" | "instagram"; handle: string }): Promise<boolean>;
  retryBuild(): Promise<void>;
  retryTest(): void;
  pickVideo(file: File): Promise<void>;
  openResult(): void;
}

const noop = () => {};
const INERT: FirstRun = {
  read: null,
  userId: null,
  confirm: null,
  local: NO_LOCAL,
  sheetOpen: false,
  openSheet: noop,
  closeSheet: noop,
  refresh: noop,
  giveNiche: async () => false,
  addAccount: async () => false,
  retryBuild: async () => {},
  retryTest: noop,
  pickVideo: async () => {},
  openResult: noop,
};

const Ctx = createContext<FirstRun>(INERT);

export const useFirstRun = (): FirstRun => useContext(Ctx);

/** True the first time `key` is seen in `store` (a toast or an event said once). */
function once(store: Storage | null, key: string): boolean {
  if (!store || store.getItem(key) === "1") return false;
  store.setItem(key, "1");
  return true;
}

/** POST /api/funnel/first-run; `keepalive`, so a stamp sent as the page navigates still arrives. Never throws. */
async function act(body: FirstRunAction): Promise<Response | null> {
  try {
    return await fetch("/api/funnel/first-run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    });
  } catch {
    return null;
  }
}

export function FirstRunProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const v3 = useFunnelV3On();
  const [paidReturn] = useState(notePaidReturn);
  const query = useFirstRunRead(v3 === true, paidReturn);
  const { refetch } = query;
  const fr = query.data?.firstRun ?? null;
  const userId = query.data?.userId ?? null;
  const confirm = query.data?.confirm ?? null;
  const router = useRouter();
  const { toast, dismissAll } = useToast();
  const [local, setLocal] = useState<FirstRunLocal>(NO_LOCAL);
  const [sheetOpen, setSheetOpen] = useState(false);
  const running = useRef(false);
  const claimAsked = useRef(false);
  const refresh = useCallback(() => void refetch(), [refetch]);

  // The held Test as this browser keeps it.
  useEffect(() => {
    const read = () => setLocal((l) => ({ ...l, held: readHeld() }));
    read();
    return subscribeHeld(read);
  }, []);

  // The field holds a Test from the first read until the first Test is sent.
  const holdOn = fr !== null && !(isReady(fr) && firstTestSent(fr));
  useEffect(() => setFirstRunHold(holdOn), [holdOn]);
  useEffect(() => () => setFirstRunHold(false), []);

  // Before the plan lands: UnlockingCard's wait, without its card; the read follows when it lands.
  usePlanLanded(fr !== null && !fr.plan, refresh);

  // Events and the trial toast, once per tab.
  useEffect(() => {
    if (!fr) return;
    const tab = browserStorage("session");
    if (once(tab, "attila.firstRun.seen")) trackStep("home_first_run", { goal: fr.goal, noAccount: fr.noAccount });
    if (fr.plan && paidReturn && once(tab, "attila.firstRun.trial")) {
      trackStep("trial_ready");
      dismissAll();
      toast({ variant: "success", title: W.toast.trial });
    }
  }, [fr, paidReturn, toast, dismissAll]);

  // "Your simulated audience is ready · View", once per build in this browser.
  const readyBuild = fr && isReady(fr) ? fr.build!.id : null;
  useEffect(() => {
    if (!readyBuild || !once(browserStorage("local"), `attila.firstRun.ready.${readyBuild}`)) return;
    dismissAll();
    toast({ title: W.toast.ready, action: { label: W.toast.view, onClick: () => setSheetOpen(true) } });
  }, [readyBuild, toast, dismissAll]);

  // "Your first result is in", once per result.
  const resultId = fr?.test.status === "done" ? fr.test.resultId : null;
  useEffect(() => {
    if (!resultId || !once(browserStorage("local"), `attila.firstRun.result.${resultId}`)) return;
    dismissAll();
    toast({ variant: "success", title: W.toast.result });
  }, [resultId, toast, dismissAll]);

  // The confirm code, asked once (spec "Confirming the email", 1).
  useEffect(() => {
    if (!fr || !userId || claimAsked.current) return;
    const { address, confirmed, pending } = fr.email;
    if (!fr.plan || !address || confirmed || pending) return;
    claimAsked.current = true;
    void sendCodeOnce(userId, address);
  }, [fr, userId]);

  /** A Test held in this browser, sent once the first Test is out (a chat of its own, pinned to the audience). */
  const sendHeld = useCallback(
    async (audienceId: string) => {
      const held = readHeld();
      if (!held) return;
      clearHeld();
      setLocal((l) => ({ ...l, extraRunning: true }));
      try {
        await runFirstTest(audienceId, held);
        dismissAll();
        toast({ variant: "success", title: W.toast.heldDone, action: { label: W.toast.library, onClick: () => router.push("/library") } });
      } catch (e) {
        if (!(e instanceof FirstTestError && e.failure === "unknown")) toast({ variant: "error", title: W.card.failed });
      } finally {
        setLocal((l) => ({ ...l, extraRunning: false }));
      }
    },
    [router, toast, dismissAll],
  );

  const startFirstTest = useCallback(
    async (current: FirstRunData, failure: FirstRunLocal["testFailure"]) => {
      const audienceId = current.build?.audienceId;
      if (!audienceId || running.current) return;
      running.current = true;
      let out = false;
      try {
        let input: FirstTestInput | null = null;
        if (!testsUpload(current, { ...NO_LOCAL, testFailure: failure }) && current.platform) {
          let url: string | null;
          try {
            url = await latestPostUrl(current.platform);
          } catch {
            setLocal((l) => ({ ...l, testFailure: "failed" }));
            return;
          }
          if (!url) {
            // No post to test: the card becomes the upload; a held video starts the first Test from the effect.
            setLocal((l) => ({ ...l, testFailure: "no_latest" }));
            return;
          }
          input = { kind: "link", url };
        } else {
          input = readHeld();
          if (!input) return;
          clearHeld();
        }
        await act({ action: "test_started" });
        trackStep("first_test_sent");
        refresh();
        try {
          await runFirstTest(audienceId, input);
          out = true;
        } catch (e) {
          const kind = e instanceof FirstTestError ? e.failure : "failed";
          if (kind === "unknown") out = true; // the run may still finish: the read finds it
          else {
            await act({ action: "test_failed" });
            setLocal((l) => ({ ...l, testFailure: kind === "untestable" ? "untestable" : "failed" }));
          }
        }
        refresh();
      } finally {
        running.current = false;
      }
      if (out) void sendHeld(audienceId);
    },
    [refresh, sendHeld],
  );

  // The audience is ready and no first Test started: run it (on the latest post, or on the held video).
  useEffect(() => {
    if (!fr || !isReady(fr) || fr.test.status !== "ready" || local.testFailure === "failed") return;
    if (!testsUpload(fr, local) || local.held) void startFirstTest(fr, local.testFailure);
  }, [fr, local, startFirstTest]);

  const pickVideo = useCallback(
    async (file: File) => {
      const problem = validateVideoFile(file);
      if (problem) {
        toast({ variant: "error", title: problem });
        return;
      }
      const path = await uploadTestVideo(file);
      if (!path) {
        toast({ variant: "error", title: W.upload.failed });
        return;
      }
      writeHeld({ kind: "upload", storagePath: path, platform: fr?.platform ?? "tiktok" });
      const audienceId = fr?.build?.audienceId;
      if (fr && audienceId && isReady(fr) && firstTestSent(fr) && !running.current) void sendHeld(audienceId);
      else if (!fr || !isReady(fr)) {
        dismissAll();
        toast({ title: W.toast.held });
      }
    },
    [fr, sendHeld, toast, dismissAll],
  );

  const giveNiche = useCallback(
    async (description: string) => {
      trackStep("niche_given");
      const res = await act({ action: "niche", description });
      refresh();
      return res?.ok === true;
    },
    [refresh],
  );

  const addAccount = useCallback(
    async (a: { platform: "tiktok" | "instagram"; handle: string }) => {
      const res = await act({ action: "account", platform: a.platform, handle: a.handle });
      refresh();
      return res?.ok === true;
    },
    [refresh],
  );

  const retryBuild = useCallback(async () => {
    await act({ action: "retry" });
    refresh();
  }, [refresh]);

  const retryTest = useCallback(() => {
    setLocal((l) => ({ ...l, testFailure: null }));
    // The server may hold a start that never finished: cleared, the read says "ready" and the effect runs it.
    void act({ action: "test_failed" }).then(refresh);
  }, [refresh]);

  const openResult = useCallback(() => {
    const id = fr?.test.resultId;
    if (!id) return;
    void act({ action: "result_seen" });
    trackStep("first_result_seen");
    setSheetOpen(false);
    router.push(resultHref(id));
  }, [fr, router]);

  const value = useMemo<FirstRun>(
    () => ({
      read: fr,
      userId,
      confirm,
      local,
      sheetOpen,
      openSheet: () => setSheetOpen(true),
      closeSheet: () => setSheetOpen(false),
      refresh,
      giveNiche,
      addAccount,
      retryBuild,
      retryTest,
      pickVideo,
      openResult,
    }),
    [fr, userId, confirm, local, sheetOpen, refresh, giveNiche, addAccount, retryBuild, retryTest, pickVideo, openResult],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
```

- [ ] **Step 6: Mount it in the shell.** In `src/components/shell/next-shell.tsx` add `import { FirstRunProvider } from "@/components/home-next/first-run/first-run-provider";` and wrap the shell's content right inside `<GuideBuildProvider>` (line 146): `<GuideBuildProvider><FirstRunProvider>…</FirstRunProvider></GuideBuildProvider>`.

- [ ] **Step 7: Run it, the unlocking card's tests and the shell's, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/home-next/first-run/__tests__/first-run-provider.test.tsx`, then `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/funnel-next/__tests__/funnel-reveal.test.tsx src/components/shell/__tests__` → green. (The shell's tests set no `funnel_v3` cookie: the provider reads nothing there.)

- [ ] **Step 8: Commit**

```bash
git add src/lib/paywall/use-plan-landed.ts src/components/funnel-next/cards/unlocking-card.tsx src/components/home-next/first-run/use-first-run-read.ts src/components/home-next/first-run/first-run-provider.tsx src/components/home-next/first-run/__tests__/first-run-provider.test.tsx src/components/shell/next-shell.tsx
git commit -m "feat(funnel-v3): the first-run provider runs the first Test in the browser when the audience is ready"
```

---

### Task 19: Home's first run on screen (phone first; desktop's centred column): the face ring, the status line, the first Test card, the niche card, the build sheet, the confirm line

**Files:**
- Create: `src/components/home-next/first-run/ten-arcs.tsx`, `src/components/home-next/first-run/first-run-head.tsx`, `src/components/home-next/first-run/first-test-card.tsx`, `src/components/home-next/first-run/first-run-card.tsx`, `src/components/home-next/first-run/build-sheet.tsx`, and tests `src/components/home-next/first-run/__tests__/ten-arcs.test.tsx`, `…/first-test-card.test.tsx`, `…/build-sheet.test.tsx`, `src/components/home-next/__tests__/home-screen.first-run.test.tsx`
- Modify: `src/components/audience-next/building-view.tsx:81-145` (export `BuildingRing` with an optional `centre`, `StepMark`, `EvidenceCard`), `src/components/home-next/home-screen.tsx:78-110,270-350` (props `firstRun`, `aboveField`), `src/components/home-next/home-next.tsx:155-240`, `src/components/shell/next-shell.tsx` (the sheet inside the provider)

**Interfaces:**
- Consumes: `useFirstRun` (Task 18); `litOf`, `statusOf`, `cardOf`, `uploadRowOf`, `sheetOf`, `isReady`, `greetingNameOf`, `CardView`, `UploadRowView`, `SheetView` (Task 15); `FIRST_RUN_WORDS` (Task 5); `ConfirmEmailLine` (Task 17); `AccountScreen` (part 1, `src/components/funnel-v3/account-screen.tsx`: `{ handle?, platform?, onDone({ handle, platform }), onNoAccount() }`); `cleanNiche`, `NICHE_MAX`; `FIELD_BOX`, `FIELD_INPUT` (`@/components/start/start-parts`); `AnswerSheet`; `Avatar`; `Button`; `initialsOf`, `firstNameOf`, `greetingFor`.
- Produces: `arcPaths(size: number, stroke: number, gapDeg: number): string[]`; `TenArcs({ size, stroke, gapDeg?, linecap?, tone(i): { color: string; opacity: number } })`; `FirstRunFace({ fallback: HomeFace | null })`; `FirstRunStatus()`; `FirstTestCard({ card, upload, onOpen, onRetry, onPick })`; `ResultRing({ completion })`; `ProblemCard({ problem, onOtherHandle, onDescribe, onRetry })`; `NicheCard({ ready, onGive, onAccount })`; `FirstRunCard()`; `BuildSheetView({ open, onOpenChange, sheet, face, onAction })`; `BuildSheet()`; `HomeScreenProps.firstRun?: { face: ReactNode; status: ReactNode; card: ReactNode } | null`; `HomeScreenProps.aboveField?: ReactNode`.

Drawn from the v6 board (artifact `Pn1ZwmEujxsTc8QbEqe8oj`, `project/Main.dc.html` lines 236-330 and its sheet): the face 52 with ten arcs (stroke 2.5, round caps; lit 1, unlit 0.13; a full circle fades in once done) and the avatar 40 inside; the status line 13 px under the greeting (a spinner while busy, one dot once ready); the first Test card in the carousel's place (`rounded-2xl`, the cover 40 × 56, never a placeholder: the play mark until a cover is read); the result as After posting's tiles (`after-posting-card.tsx:19-25`); the result ring 64, ten wedges, stroke 8, coral for who left; the upload row under a hairline; the skills card and the field unchanged. Desktop: the same parts in Home's centred column, the face above the greeting. The sheet: `AnswerSheet` (a bottom sheet on a phone, the centred 560 dialog from 768), the audience ring 286 (`BuildingRing`), the three steps, the line, the evidence card, one ink button.

- [ ] **Step 1: Write the failing tests**

`src/components/home-next/first-run/__tests__/ten-arcs.test.tsx`:

```tsx
/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";

import { arcPaths, TenArcs } from "../ten-arcs";

describe("TenArcs", () => {
  it("ten arcs, the first starting just right of 12 o'clock", () => {
    const paths = arcPaths(52, 2.5, 8);
    expect(paths).toHaveLength(10);
    const [x, y] = paths[0]!.slice(1).split(" A")[0]!.split(" ").map(Number);
    expect(x).toBeGreaterThan(26);
    expect(y).toBeLessThan(5);
  });
  it("paints each wedge as told", () => {
    const { container } = render(<TenArcs size={52} stroke={2.5} tone={(i) => ({ color: "red", opacity: i < 3 ? 1 : 0.13 })} />);
    const ops = [...container.querySelectorAll("path")].map((p) => p.style.opacity);
    expect(ops).toEqual(["1", "1", "1", "0.13", "0.13", "0.13", "0.13", "0.13", "0.13", "0.13"]);
  });
});
```

`src/components/home-next/first-run/__tests__/first-test-card.test.tsx`:

```tsx
/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { FIRST_RUN_WORDS as W } from "@/lib/funnel-v3/first-run-words";

import { FirstTestCard, NicheCard, ProblemCard } from "../first-test-card";

afterEach(cleanup);
const noop = () => {};

describe("FirstTestCard", () => {
  it("pending: the goal, the subject, the line; the play mark until a cover is read", () => {
    const { container } = render(
      <FirstTestCard card={{ kind: "pending", head: "Your first Test · More views", title: "Your latest post", line: W.card.waits, cover: null, running: false, failed: false, picks: false }} upload={{ line: W.upload.afterLatest, busy: false }} onOpen={noop} onRetry={noop} onPick={noop} />,
    );
    expect(screen.getByText("Your first Test · More views")).toBeTruthy();
    expect(screen.getByText("Runs when your audience is ready")).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("button", { name: /Test a video you haven't posted/ })).toBeTruthy();
  });

  it("the result: the sentence, Attila said, It got, Open", () => {
    const onOpen = vi.fn();
    render(
      <FirstTestCard card={{ kind: "result", head: "Your first Test · More views", title: "Your latest post", headline: "A third leave by 0:03.", completion: 20, got: { number: "604", unit: "views so far" }, resultId: "r1" }} upload={null} onOpen={onOpen} onRetry={noop} onPick={noop} />,
    );
    expect(screen.getByText("A third leave by 0:03.")).toBeTruthy();
    expect(screen.getByText("Attila said")).toBeTruthy();
    expect(screen.getByText("20%")).toBeTruthy();
    expect(screen.getByText("watch to the end")).toBeTruthy();
    expect(screen.getByText("It got")).toBeTruthy();
    expect(screen.getByText("604")).toBeTruthy();
    expect(screen.getByText("views so far")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("no views: no It got tile", () => {
    render(<FirstTestCard card={{ kind: "result", head: "h", title: "Your first video", headline: null, completion: 40, got: null, resultId: "r1" }} upload={null} onOpen={noop} onRetry={noop} onPick={noop} />);
    expect(screen.queryByText("It got")).toBeNull();
  });

  it("failed: Try again; an upload card: Choose a video", () => {
    const onRetry = vi.fn();
    const onPick = vi.fn();
    const { rerender } = render(<FirstTestCard card={{ kind: "pending", head: "h", title: "t", line: W.card.failed, cover: null, running: false, failed: true, picks: false }} upload={null} onOpen={noop} onRetry={onRetry} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    rerender(<FirstTestCard card={{ kind: "pending", head: "h", title: "Your first video", line: W.card.addOne, cover: null, running: false, failed: false, picks: true }} upload={null} onOpen={noop} onRetry={onRetry} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose a video" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledTimes(1);
  });
});

describe("NicheCard", () => {
  it("Build my audience waits for a niche the app takes, and sends it cleaned", async () => {
    const onGive = vi.fn(async () => true);
    render(<NicheCard ready onGive={onGive} onAccount={noop} />);
    const build = screen.getByRole("button", { name: "Build my audience" }) as HTMLButtonElement;
    expect(build.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("What's your niche?"), { target: { value: "  busy   parents who meal-prep " } });
    expect(build.disabled).toBe(false);
    fireEvent.click(build);
    expect(onGive).toHaveBeenCalledWith("busy parents who meal-prep");
  });
  it("before the plan: the button stays dimmed", () => {
    render(<NicheCard ready={false} onGive={vi.fn()} onAccount={noop} />);
    fireEvent.change(screen.getByLabelText("What's your niche?"), { target: { value: "busy parents" } });
    expect((screen.getByRole("button", { name: "Build my audience" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("ProblemCard", () => {
  it("could not read: another @ or a niche; ours: Try again", () => {
    const calls: string[] = [];
    const { rerender } = render(<ProblemCard problem="thin" onOtherHandle={() => calls.push("handle")} onDescribe={() => calls.push("niche")} onRetry={() => calls.push("retry")} />);
    fireEvent.click(screen.getByRole("button", { name: "Use a different @" }));
    fireEvent.click(screen.getByRole("button", { name: "Describe your niche instead" }));
    rerender(<ProblemCard problem="failed" onOtherHandle={noop} onDescribe={noop} onRetry={() => calls.push("retry")} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(calls).toEqual(["handle", "niche", "retry"]);
  });
});
```

`src/components/home-next/first-run/__tests__/build-sheet.test.tsx`:

```tsx
/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { settleClock } from "@/components/thread-next/answer-sheet";
import { CALIBRATION_PLAN } from "@/lib/audience/calibration-stages";
import type { SheetView } from "@/lib/funnel-v3/first-run-state";
import { FIRST_RUN_WORDS as W } from "@/lib/funnel-v3/first-run-words";

import { BuildSheetView } from "../build-sheet";

let tick = 0;
beforeEach(() => {
  settleClock.now = () => (tick += 1000);
});
afterEach(cleanup);

const BUILDING: SheetView = {
  title: "Building your audience", ready: false, lit: 3,
  steps: [{ name: CALIBRATION_PLAN[0]!, at: "done" }, { name: CALIBRATION_PLAN[1]!, at: "now" }, { name: CALIBRATION_PLAN[2]!, at: "next" }],
  line: W.sheet.background, button: { label: "Look around", action: "close" }, evidence: { count: 12, covers: [] },
};

describe("BuildSheetView", () => {
  it("building: the ring, the three steps, the background line, the evidence, Look around closes", () => {
    const onAction = vi.fn();
    const { container } = render(<BuildSheetView open onOpenChange={vi.fn()} sheet={BUILDING} face={{ initial: "S", picture: null }} onAction={onAction} />);
    expect(screen.getByRole("heading", { name: "Building your audience" })).toBeTruthy();
    expect(document.querySelector("[data-building-ring]")?.getAttribute("data-lit")).toBe("3");
    expect([...document.querySelectorAll("[data-step]")].map((li) => li.getAttribute("data-step"))).toEqual(["done", "now", "next"]);
    expect(screen.getByText(W.sheet.background)).toBeTruthy();
    expect(screen.getByText("12 read")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Look around" }));
    expect(onAction).toHaveBeenCalledWith("close");
    expect(container).toBeTruthy();
  });

  it("ready with the result in: 1,000 simulated viewers in the ring, See your first result", () => {
    const onAction = vi.fn();
    render(
      <BuildSheetView open onOpenChange={vi.fn()} sheet={{ ...BUILDING, title: "Your audience is ready", ready: true, lit: 10, line: W.sheet.resultIn, button: { label: "See your first result", action: "result" }, evidence: null }} face={{ initial: "S", picture: null }} onAction={onAction} />,
    );
    expect(screen.getByText("1,000")).toBeTruthy();
    expect(screen.getByText("simulated viewers")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "See your first result" }));
    expect(onAction).toHaveBeenCalledWith("result");
  });
});
```

`src/components/home-next/__tests__/home-screen.first-run.test.tsx`:

```tsx
/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { HomeScreen, type HomeScreenProps } from "../home-screen";

afterEach(cleanup);

const props = (over: Partial<HomeScreenProps> = {}): HomeScreenProps => ({
  greeting: "Good afternoon, Sierra.",
  field: <div data-testid="field" />,
  activeSkill: null,
  onPickSkill: vi.fn(),
  onClearSkill: vi.fn(),
  onFill: vi.fn(),
  onUpload: vi.fn(),
  recent: [],
  onOpenThread: vi.fn(),
  recentOnDesktop: false,
  remixes: <div data-testid="carousel" />,
  ...over,
});

describe("HomeScreen, the first run", () => {
  it("the face and the status line in the greeting's row; the first Test card in the carousel's place", () => {
    render(
      <HomeScreen
        {...props({
          firstRun: { face: <span data-testid="ring-face" />, status: <span data-testid="status">Building your audience</span>, card: <div data-testid="first-test" /> },
        })}
      />,
    );
    expect(screen.getByRole("heading", { name: "Good afternoon, Sierra." })).toBeTruthy();
    expect(screen.getByTestId("status")).toBeTruthy();
    expect(screen.getAllByTestId("ring-face").length).toBeGreaterThan(0);
    expect(screen.getByTestId("first-test")).toBeTruthy();
    expect(screen.queryByTestId("carousel")).toBeNull();
    // The skills card stays.
    expect(screen.getByText("Explore")).toBeTruthy();
  });

  it("the usual Home without it; the confirm line over the field when given", () => {
    render(<HomeScreen {...props({ aboveField: <p>Confirm your email to keep your account</p> })} />);
    expect(screen.getByTestId("carousel")).toBeTruthy();
    expect(screen.queryByTestId("first-test")).toBeNull();
    expect(screen.getByText("Confirm your email to keep your account")).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/home-next/first-run/__tests__/ten-arcs.test.tsx src/components/home-next/first-run/__tests__/first-test-card.test.tsx src/components/home-next/first-run/__tests__/build-sheet.test.tsx src/components/home-next/__tests__/home-screen.first-run.test.tsx` → FAIL.

- [ ] **Step 3: Export the building parts** in `src/components/audience-next/building-view.tsx`: add `type ReactNode` to the `react` import; `function StepMark` → `export function StepMark`; `function EvidenceCard` → `export function EvidenceCard`; and `BuildingRing` becomes:

```tsx
/** Ten equal wedges, the first `lit` full (clockwise from the top), the rest pale; the face in the middle, or
 *  `centre` in its place (the first run's "1,000 simulated viewers" once ready). */
export function BuildingRing({ lit, face, centre }: { lit: number; face: FaceModel; centre?: ReactNode }) {
  const { layout } = equalRing(WEDGES, AUDIENCE_RING.r1, AUDIENCE_RING.R, 1000);
  const looks = useMemo(
    () => layout.wedges.map((w, i): WedgeLook => ({ on: i < lit ? w.dots.length : 0, coral: false, outline: false })),
    [layout, lit],
  );
  return (
    <div data-building-ring="" data-lit={lit} className="relative mx-auto shrink-0" style={{ width: layout.size, height: layout.size }}>
      <AudienceRing layout={layout} looks={looks} />
      {centre ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center">{centre}</div>
      ) : (
        <Face face={face} size={64} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" />
      )}
    </div>
  );
}
```

- [ ] **Step 4: `src/components/home-next/first-run/ten-arcs.tsx`**

```tsx
"use client";

import { useMemo } from "react";

/** Ten arcs round a circle, clockwise from 12 o'clock, `gapDeg` between them (the face's build ring, the result ring). */
export function arcPaths(size: number, stroke: number, gapDeg: number): string[] {
  const c = size / 2;
  const r = c - stroke / 2 - 0.5;
  const span = 36 - gapDeg;
  const at = (a: number) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
  return Array.from({ length: 10 }, (_, i) => {
    const a0 = ((-90 + i * 36 + gapDeg / 2) * Math.PI) / 180;
    const a1 = a0 + (span * Math.PI) / 180;
    return `M${at(a0)} A${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${at(a1)}`;
  });
}

export function TenArcs({
  size,
  stroke,
  gapDeg = 8,
  linecap = "round",
  tone,
}: {
  size: number;
  stroke: number;
  gapDeg?: number;
  linecap?: "round" | "butt";
  tone(i: number): { color: string; opacity: number };
}) {
  const paths = useMemo(() => arcPaths(size, stroke, gapDeg), [size, stroke, gapDeg]);
  return (
    <svg aria-hidden viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="block">
      {paths.map((d, i) => {
        const t = tone(i);
        return (
          <path
            key={i}
            data-arc={i}
            d={d}
            fill="none"
            stroke={t.color}
            strokeWidth={stroke}
            strokeLinecap={linecap}
            style={{ opacity: t.opacity }}
            className="motion-safe:transition-opacity motion-safe:duration-[450ms]"
          />
        );
      })}
    </svg>
  );
}
```

- [ ] **Step 5: `src/components/home-next/first-run/first-test-card.tsx`** (presentational; the container is Step 7)

```tsx
"use client";

import * as React from "react";
import { useId, useState } from "react";

import { FIELD_BOX, FIELD_INPUT } from "@/components/start/start-parts";
import { Button } from "@/components/ui/button";
import type { CardView, UploadRowView } from "@/lib/funnel-v3/first-run-state";
import { FIRST_RUN_WORDS } from "@/lib/funnel-v3/first-run-words";
import { cleanNiche, NICHE_MAX } from "@/lib/onboarding/answers";
import { cn } from "@/lib/utils";

import { TenArcs } from "./ten-arcs";

const W = FIRST_RUN_WORDS;
export const FIRST_RUN_CARD = "overflow-hidden rounded-2xl bg-surface shadow-[var(--shadow-rest)]";
const TILE = "min-w-0 rounded-xl bg-surface-sunken px-3 pb-2 pt-2";
const LABEL = "text-meta text-foreground-secondary";
const FIGURE = "mt-0.5 text-heading font-bold leading-7 tracking-[-0.03em] text-foreground tabular-nums";
const TITLE = "text-[16px] font-semibold leading-[21px] text-foreground";

/** The latest post's cover once the build has read it; until then the play mark (never a placeholder picture). */
function Cover({ src }: { src: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span aria-hidden className="relative flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-sunken text-foreground-muted">
      <svg width={11} height={11} viewBox="0 0 24 24" fill="currentColor">
        <path d="M7 4.5v15l12.5-7.5L7 4.5z" />
      </svg>
      {src && failed !== src && (
        // eslint-disable-next-line @next/next/no-img-element -- a cover's stored address; nothing for next/image to do
        <img src={src} alt="" onError={() => setFailed(src)} className="absolute inset-0 size-full object-cover" />
      )}
    </span>
  );
}

function Spinner({ size = 20 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="shrink-0 rounded-full border-2 border-foreground/15 border-t-foreground motion-safe:animate-spin"
      style={{ width: size, height: size }}
    />
  );
}

/** Ten wedges: the share that watched to the end in ink, who left in coral (the app's one coral, `--color-below`). */
export function ResultRing({ completion }: { completion: number }) {
  const stayed = Math.round(Math.max(0, Math.min(100, completion)) / 10);
  return (
    <TenArcs
      size={64}
      stroke={8}
      gapDeg={6}
      linecap="butt"
      tone={(i) => ({ color: i < stayed ? "var(--color-foreground)" : "var(--color-below)", opacity: 1 })}
    />
  );
}

export interface FirstTestCardProps {
  card: Extract<CardView, { kind: "pending" | "result" }>;
  upload: UploadRowView | null;
  onOpen(): void;
  onRetry(): void;
  onPick(): void;
}

export function FirstTestCard({ card, upload, onOpen, onRetry, onPick }: FirstTestCardProps): React.JSX.Element {
  return (
    <section data-first-test={card.kind} aria-label={card.head} className={FIRST_RUN_CARD}>
      {card.kind === "result" ? (
        <div className="p-4">
          <div className="flex h-8 items-center justify-between gap-3">
            <span className={LABEL}>{card.head}</span>
            <Button type="button" variant="primary" size="sm" onClick={onOpen} className="px-3.5">
              {W.card.open}
            </Button>
          </div>
          <div className="mt-3 flex items-center gap-3">
            {card.completion !== null && <ResultRing completion={card.completion} />}
            <span className="min-w-0 flex-1">
              {card.headline && <span className={cn("block", TITLE)}>{card.headline}</span>}
              <span className={cn("block", LABEL, card.headline && "mt-0.5")}>{card.title}</span>
            </span>
          </div>
          {card.completion !== null && (
            <dl className="mt-3 grid grid-cols-2 gap-2">
              <div className={TILE}>
                <dt className={LABEL}>{W.card.said}</dt>
                <dd className={FIGURE}>{card.completion}%</dd>
                <dd className={LABEL}>{W.card.watchEnd}</dd>
              </div>
              {card.got && (
                <div className={TILE}>
                  <dt className={LABEL}>{W.card.got}</dt>
                  <dd className={FIGURE}>{card.got.number}</dd>
                  <dd className={LABEL}>{card.got.unit}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-3 p-4">
          <Cover src={card.cover} />
          <span role="status" aria-live="polite" className="min-w-0 flex-1">
            <span className={cn("block", LABEL)}>{card.head}</span>
            <span className={cn("block", TITLE)}>{card.title}</span>
            <span className={cn("mt-px block", LABEL)}>{card.line}</span>
          </span>
          {card.running && <Spinner />}
          {card.failed && (
            <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
              {W.card.tryAgain}
            </Button>
          )}
          {card.picks && (
            <Button type="button" variant="primary" size="sm" onClick={onPick}>
              {W.card.choose}
            </Button>
          )}
        </div>
      )}
      {upload && (
        <>
          <div aria-hidden className="ml-4 h-px bg-border" />
          <button
            type="button"
            onClick={onPick}
            disabled={upload.busy}
            className="flex w-full items-center gap-3 px-4 py-3 text-left disabled:opacity-60"
          >
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-foreground">
              <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-ui font-semibold text-foreground">{W.upload.title}</span>
              <span className={cn("block", LABEL)}>{upload.line}</span>
            </span>
            {upload.busy ? (
              <Spinner size={16} />
            ) : (
              <svg aria-hidden width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="shrink-0 opacity-40">
                <path d="M9 6l6 6-6 6" />
              </svg>
            )}
          </button>
        </>
      )}
    </section>
  );
}

/** The build could not read the account (thin): another @ or a niche; or it failed on our side: Try again. */
export function ProblemCard({
  problem,
  onOtherHandle,
  onDescribe,
  onRetry,
}: {
  problem: "thin" | "failed";
  onOtherHandle(): void;
  onDescribe(): void;
  onRetry(): void;
}): React.JSX.Element {
  return (
    <section data-first-run-problem={problem} className={cn(FIRST_RUN_CARD, "flex flex-col gap-2 p-4")}>
      {problem === "failed" ? (
        <Button type="button" variant="primary" size="lg" className="w-full" onClick={onRetry}>
          {W.problem.tryAgain}
        </Button>
      ) : (
        <>
          <Button type="button" variant="primary" size="lg" className="w-full" onClick={onOtherHandle}>
            {W.problem.otherHandle}
          </Button>
          <Button type="button" variant="secondary" size="lg" className="w-full" onClick={onDescribe}>
            {W.problem.describe}
          </Button>
        </>
      )}
    </section>
  );
}

/** No account (spec part 2, "No account"): the niche, then "Build my audience" (the described path). */
export function NicheCard({
  ready,
  onGive,
  onAccount,
}: {
  /** The plan is there: a build can be queued. */
  ready: boolean;
  onGive(description: string): Promise<boolean>;
  onAccount(): void;
}): React.JSX.Element {
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const niche = cleanNiche(text);
  return (
    <form
      noValidate
      className={cn(FIRST_RUN_CARD, "flex flex-col gap-3 p-4")}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!niche || !ready || busy) return;
        setBusy(true);
        if (!(await onGive(niche))) setBusy(false);
      }}
    >
      <label htmlFor={id} className={TITLE}>
        {W.niche.title}
      </label>
      <div className={FIELD_BOX}>
        <input
          id={id}
          className={FIELD_INPUT}
          value={text}
          maxLength={NICHE_MAX}
          placeholder={W.niche.placeholder}
          autoComplete="off"
          enterKeyHint="go"
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!niche || !ready || busy} aria-busy={busy || undefined}>
        {W.niche.submit}
      </Button>
      <button type="button" onClick={onAccount} className="h-11 text-ui font-[560] text-foreground-secondary underline-offset-4 hover:underline">
        {W.niche.account}
      </button>
    </form>
  );
}
```

- [ ] **Step 6: `src/components/home-next/first-run/first-run-head.tsx`**

```tsx
"use client";

import { Avatar } from "@/components/ui/avatar";
import { isReady, litOf, statusOf } from "@/lib/funnel-v3/first-run-state";
import { cn } from "@/lib/utils";

import { initialsOf } from "../greeting";
import type { HomeFace } from "../home-screen";
import { useFirstRun } from "./first-run-provider";
import { TenArcs } from "./ten-arcs";

/** The face with the build ring (52: ten arcs lit 3, 7, 10 by step, a full circle once done). Opens the build sheet. */
export function FirstRunFace({ fallback }: { fallback: HomeFace | null }) {
  const f = useFirstRun();
  if (!f.read) return null;
  const fr = f.read;
  const lit = litOf(fr);
  const done = isReady(fr);
  const picture = fr.build?.avatarUrl ?? fallback?.picture ?? null;
  const initials = initialsOf(fr.build?.displayName || fr.handle || "You").slice(0, 1);
  return (
    <button type="button" onClick={f.openSheet} aria-label={statusOf(fr).text} data-first-run-face={lit} className="relative size-[52px] shrink-0 rounded-full">
      <span className="absolute inset-0">
        <TenArcs size={52} stroke={2.5} tone={(i) => ({ color: "var(--color-foreground)", opacity: i < lit ? 1 : 0.13 })} />
      </span>
      <svg
        aria-hidden
        viewBox="0 0 52 52"
        width={52}
        height={52}
        className="absolute inset-0 motion-safe:transition-opacity motion-safe:delay-300 motion-safe:duration-[600ms]"
        style={{ opacity: done ? 1 : 0 }}
      >
        <circle cx={26} cy={26} r={24.5} fill="none" stroke="var(--color-foreground)" strokeWidth={2.5} />
      </svg>
      <Avatar src={picture ?? undefined} alt="" fallback={initials} size="sm" className="absolute left-1.5 top-1.5 size-10" />
    </button>
  );
}

/** The status line under the greeting. Opens the build sheet. */
export function FirstRunStatus() {
  const f = useFirstRun();
  if (!f.read) return null;
  const s = statusOf(f.read);
  return (
    <button
      type="button"
      onClick={f.openSheet}
      data-first-run-status={s.tone}
      className={cn(
        "mt-1 flex max-w-full items-center gap-2 text-left text-meta md:mx-auto",
        s.tone === "done" ? "font-[600] text-foreground" : s.tone === "problem" ? "text-foreground" : "text-foreground-secondary",
      )}
    >
      {s.busy && <span aria-hidden className="size-3 shrink-0 rounded-full border-[1.8px] border-foreground/15 border-t-foreground motion-safe:animate-spin" />}
      {s.tone === "done" && <span aria-hidden className="size-2 shrink-0 rounded-full bg-above" />}
      <span role="status" aria-live="polite" className={cn("min-w-0 tabular-nums", s.tone === "problem" ? "text-pretty" : "truncate")}>
        {s.text}
      </span>
    </button>
  );
}
```

- [ ] **Step 7: `src/components/home-next/first-run/first-run-card.tsx`** (the container in the carousel's place)

```tsx
"use client";

import { useRef, useState } from "react";

import { AccountScreen } from "@/components/funnel-v3/account-screen";
import { cardOf, uploadRowOf } from "@/lib/funnel-v3/first-run-state";
import { cn } from "@/lib/utils";

import { FIRST_RUN_CARD, FirstTestCard, NicheCard, ProblemCard } from "./first-test-card";
import { useFirstRun } from "./first-run-provider";

/**
 * The first Test card (spec part 2, "Home after paying" 3), or in its place the niche card (no account), the problem
 * card (thin / failed), or part 1's account step inline ("Add your account instead", "Use a different @").
 */
export function FirstRunCard() {
  const f = useFirstRun();
  const [mode, setMode] = useState<"card" | "niche" | "account">("card");
  const picker = useRef<HTMLInputElement>(null);
  const [now] = useState(() => new Date());
  if (!f.read) return null;
  const fr = f.read;

  if (mode === "account") {
    return (
      <section className={cn(FIRST_RUN_CARD, "p-4")}>
        <AccountScreen
          platform={fr.platform ?? undefined}
          onDone={(a) => {
            void f.addAccount(a).then(() => setMode("card"));
          }}
          onNoAccount={() => setMode("niche")}
        />
      </section>
    );
  }
  const card = cardOf(fr, f.local, now);
  if (mode === "niche" || card.kind === "niche") {
    return (
      <NicheCard
        ready={fr.plan}
        onGive={async (d) => {
          const ok = await f.giveNiche(d);
          if (ok) setMode("card");
          return ok;
        }}
        onAccount={() => setMode("account")}
      />
    );
  }
  if (card.kind === "problem") {
    return <ProblemCard problem={card.problem} onOtherHandle={() => setMode("account")} onDescribe={() => setMode("niche")} onRetry={() => void f.retryBuild()} />;
  }
  return (
    <>
      <input
        ref={picker}
        type="file"
        accept="video/*"
        hidden
        data-first-run-picker=""
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void f.pickVideo(file);
        }}
      />
      <FirstTestCard card={card} upload={uploadRowOf(fr, f.local)} onOpen={f.openResult} onRetry={f.retryTest} onPick={() => picker.current?.click()} />
    </>
  );
}
```

- [ ] **Step 8: `src/components/home-next/first-run/build-sheet.tsx`**

```tsx
"use client";

import { BuildingRing, EvidenceCard, StepMark } from "@/components/audience-next/building-view";
import { AnswerSheet } from "@/components/thread-next/answer-sheet";
import { Button } from "@/components/ui/button";
import type { Face } from "@/lib/audience-next/audience-model";
import { sheetOf, type SheetView } from "@/lib/funnel-v3/first-run-state";
import { FIRST_RUN_WORDS } from "@/lib/funnel-v3/first-run-words";
import { cn } from "@/lib/utils";

import { initialsOf } from "../greeting";
import { useFirstRun } from "./first-run-provider";

const W = FIRST_RUN_WORDS.sheet;

/**
 * The build sheet (spec part 2): the face with its ring ("1,000 simulated viewers" in it once ready), the three steps
 * with their marks, the line, the evidence card (own account only), one ink button. A bottom sheet on a phone, the
 * centred dialog from 768 (`AnswerSheet`): the desktop's "centred dialog".
 */
export function BuildSheetView({
  open,
  onOpenChange,
  sheet,
  face,
  onAction,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  sheet: SheetView;
  face: Face;
  onAction(action: "close" | "result"): void;
}) {
  return (
    <AnswerSheet open={open} onOpenChange={onOpenChange} title={sheet.title}>
      <div className="mt-2">
        <BuildingRing
          lit={sheet.lit}
          face={face}
          centre={
            sheet.ready ? (
              <>
                <span className="text-[28px] font-bold leading-8 tracking-[-0.045em] text-foreground tabular-nums">{W.viewers}</span>
                <span className="text-meta text-foreground-secondary">{W.viewersWord}</span>
              </>
            ) : undefined
          }
        />
      </div>
      <ol className="mt-5 flex flex-col gap-3 px-1">
        {sheet.steps.map((s) => (
          <li key={s.name} data-step={s.at} className={cn("flex items-center gap-3 text-ui", s.at === "next" ? "text-foreground-secondary" : "text-foreground", s.at === "now" && "font-semibold")}>
            <StepMark at={s.at} />
            <span>{s.name}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 px-1 text-meta text-foreground-secondary">{sheet.line}</p>
      {sheet.evidence && (
        <div className="mt-4">
          <EvidenceCard whose="your" count={sheet.evidence.count} covers={sheet.evidence.covers} />
        </div>
      )}
      <Button type="button" variant="primary" size="lg" className="mt-5 w-full" onClick={() => onAction(sheet.button.action)}>
        {sheet.button.label}
      </Button>
    </AnswerSheet>
  );
}

/** The sheet with the provider's state; mounted once in the shell (the sidebar, the status line and a toast open it). */
export function BuildSheet() {
  const f = useFirstRun();
  if (!f.read) return null;
  const fr = f.read;
  const face: Face = { initial: initialsOf(fr.build?.displayName || fr.handle || "You").slice(0, 1), picture: fr.build?.avatarUrl ?? null };
  return (
    <BuildSheetView
      open={f.sheetOpen}
      onOpenChange={(o) => (o ? f.openSheet() : f.closeSheet())}
      sheet={sheetOf(fr)}
      face={face}
      onAction={(a) => (a === "result" ? f.openResult() : f.closeSheet())}
    />
  );
}
```

- [ ] **Step 9: `HomeScreen`** (`src/components/home-next/home-screen.tsx`). Add to `HomeScreenProps`:

```ts
  /**
   * Funnel v3's first run (spec 2026-12-10 part 2): the face with its build ring and the status line in the greeting's
   * row, and the first Test card in the carousel's place (the phone has no room for both; the carousel returns with
   * the usual Home). Null or absent: the usual Home.
   */
  firstRun?: { face: React.ReactNode; status: React.ReactNode; card: React.ReactNode } | null;
  /** A quiet line over the field (the "Confirm your email" line). */
  aboveField?: React.ReactNode;
```

destructure `firstRun = null, aboveField = null`, and in the home branch's page (the `data-part="page"` div) replace the face block, the head row, the guide and the carousel with:

```tsx
          {firstRun ? (
            <div data-part="face" className="mb-4 hidden justify-center md:flex">
              {firstRun.face}
            </div>
          ) : (
            face && <FaceBlock face={face} />
          )}
          <div data-part="head" className="mt-4 flex items-center gap-3 px-1 md:mt-0">
            {firstRun ? (
              <span data-part="face-phone" className="flex shrink-0 md:hidden">
                {firstRun.face}
              </span>
            ) : (
              face && (
                <span data-part="face-phone" aria-hidden className="flex shrink-0 md:hidden">
                  <Avatar src={face.picture ?? undefined} alt="" fallback={face.initials} size="sm" className="h-9 w-9" />
                </span>
              )
            )}
            {firstRun ? (
              <div className="min-w-0 flex-1">
                {heading}
                {firstRun.status}
              </div>
            ) : (
              heading
            )}
          </div>

          {firstRun && <div className="mt-6 md:mx-auto md:mt-8 md:w-full md:max-w-[720px]">{firstRun.card}</div>}

          {guide(firstRun ? "mt-4 md:mx-auto md:mt-4 md:max-w-[720px]" : "mt-6 md:mx-auto md:mt-8 md:max-w-[720px]")}

          {remixes && !firstRun && (
            <div className={cn("mx-auto mt-7 w-full max-w-[720px] md:mt-8", CAROUSEL_FIT)}>
              <div className={CAROUSEL_TIGHT}>{remixes}</div>
            </div>
          )}
```

where `heading` is the existing `<h1 …>` (unchanged except that its size picks the face-present size when either a face or a first run is drawn), defined before the `return` of the home branch:

```tsx
  const heading = (
    <h1
      className={`min-w-0 flex-1 font-bold leading-[1.17] text-balance text-foreground md:text-center md:text-4xl md:leading-10 ${
        face || firstRun ? "text-[length:clamp(22px,calc((100vw-88px)*0.08),30px)]" : "text-[length:clamp(24px,calc((100vw-40px)*0.08),30px)]"
      }`}
      style={{ letterSpacing: "-0.035em" }}
      aria-busy={greeting === null || undefined}
    >
      {greeting ?? " "}
    </h1>
  );
```

and in the dock put the line over the field: `<div className="pointer-events-auto relative mx-auto mt-2 w-full max-w-[720px]">{aboveField}{field}<ScrollEdge … /></div>`. Keep every existing comment above the parts it describes; the non-first-run markup must render exactly as before (`home-screen.test.tsx` proves it).

- [ ] **Step 10: `HomeNext`** (`src/components/home-next/home-next.tsx`): add the imports

```ts
import { greetingNameOf } from "@/lib/funnel-v3/first-run-state";

import { ConfirmEmailLine } from "./first-run/confirm-email";
import { FirstRunCard } from "./first-run/first-run-card";
import { FirstRunFace, FirstRunStatus } from "./first-run/first-run-head";
import { useFirstRun } from "./first-run/first-run-provider";
```

inside `HomeNext` after `const [now] = useState(…)`:

```ts
  // Funnel v3's first run (spec 2026-12-10 part 2), on Home only (never on the empty New chat).
  const firstRun = useFirstRun();
  const fr = mode === "home" ? firstRun.read : null;
  const name = (fr && greetingNameOf(fr)) ?? firstNameOf(profile?.name);
```

and on `<HomeScreen …>` change `greeting` and add the two props:

```tsx
      greeting={profilePending && !fr ? null : greetingFor(now, name)}
      firstRun={fr ? { face: <FirstRunFace fallback={faceOf(profile)} />, status: <FirstRunStatus />, card: <FirstRunCard /> } : null}
      aboveField={mode === "home" && firstRun.confirm && firstRun.userId ? <ConfirmEmailLine email={firstRun.confirm.email} userId={firstRun.userId} /> : null}
```

- [ ] **Step 11: The sheet in the shell.** In `src/components/shell/next-shell.tsx` add `import { BuildSheet } from "@/components/home-next/first-run/build-sheet";` and render `<BuildSheet />` as the last child inside `<FirstRunProvider>` (Task 18), so the status line, a toast or the sidebar opens it on any page.

- [ ] **Step 12: Run them and Home's and the shell's suites, expect PASS** — the four new files (Step 2's command), then `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/home-next src/components/audience-next/__tests__`, then `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/shell/__tests__` → green.

- [ ] **Step 13: Type-check** — `npx tsc --noEmit -p .` → no errors. (The look in a real browser, phone and desktop beside the v6 boards, is Task 21's; this UI is not called done before it.)

- [ ] **Step 14: Commit**

```bash
git add src/components/home-next/first-run src/components/home-next/home-screen.tsx src/components/home-next/home-next.tsx src/components/home-next/__tests__/home-screen.first-run.test.tsx src/components/audience-next/building-view.tsx src/components/shell/next-shell.tsx
git commit -m "feat(funnel-v3): Home's first run: the face ring, the status line, the first Test card, the build sheet"
```


---

### Task 20: Desktop: the sidebar's Audience row shows the build

**Files:**
- Modify: `src/components/shell/side-nav.tsx:107-245` (the places' map), `src/components/home-next/first-run/first-run-provider.tsx` (export the context for the sidebar's test), `src/components/shell/__tests__/side-nav.test.tsx` (one `describe`)

**Interfaces:**
- Consumes: `useFirstRun` (Task 18), `isBuilding`, `litOf` (Task 15), `TenArcs` (Task 19), `FIRST_RUN_WORDS.sidebar.building`.
- Produces: `FirstRunContext` and `INERT_FIRST_RUN` exported from `first-run-provider.tsx` (a test seam: a component under test is given a first run without the network). While the buyer's audience builds (or before its build is queued, with an account), the sidebar's Audience row is a button: the small ring (ten arcs, 18 px) in the icon's place, "Audience", and "Building" at the right; it opens the build sheet, which from 768 is the centred dialog (`AnswerSheet`). Otherwise the row is the usual link.

- [ ] **Step 1: Write the failing test.** Append to `src/components/shell/__tests__/side-nav.test.tsx` (its `renderNav`, `Harness`, `nav` helpers and its `beforeEach` width of 1440), with these imports added at the top:

```tsx
import { FirstRunContext, INERT_FIRST_RUN } from '@/components/home-next/first-run/first-run-provider';
import type { FirstRunData } from '@/lib/funnel-v3/first-run-types';
```

```tsx
describe('the first run (funnel v3): the Audience row while the audience builds', () => {
  const building: FirstRunData = {
    plan: true, goal: 'grow', platform: 'tiktok', handle: 'sierra', noAccount: false,
    build: { id: 'b1', kind: 'account', status: 'running', step: 1, videosRead: 4, avatarUrl: null, displayName: null, coverUrl: null, audienceId: null, handle: 'sierra', retrying: false },
    test: { status: 'waiting', subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null },
    email: { address: null, confirmed: false, pending: false },
  };

  it('shows the ring and "Building", and opens the build sheet', () => {
    const openSheet = vi.fn();
    renderNav(
      <FirstRunContext.Provider value={{ ...INERT_FIRST_RUN, read: building, openSheet }}>
        <Harness />
      </FirstRunContext.Provider>,
    );
    const row = within(nav()).getByRole('button', { name: /Audience/ });
    expect(row.textContent).toContain('Building');
    expect(row.querySelectorAll('path[data-arc]')).toHaveLength(10);
    fireEvent.click(row);
    expect(openSheet).toHaveBeenCalledTimes(1);
  });

  it('once the audience is ready, the usual link', () => {
    renderNav(
      <FirstRunContext.Provider value={{ ...INERT_FIRST_RUN, read: { ...building, build: { ...building.build!, status: 'done', step: 3 } } }}>
        <Harness />
      </FirstRunContext.Provider>,
    );
    expect(within(nav()).getByRole('link', { name: /Audience/ })).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/shell/__tests__/side-nav.test.tsx` → FAIL: `FirstRunContext` is not exported; the row is a link.

- [ ] **Step 3: Export the seam** in `src/components/home-next/first-run/first-run-provider.tsx`, after `const Ctx = …`:

```tsx
/** For tests of a component that reads the first run: give it one without the network. */
export const FirstRunContext = Ctx;
export const INERT_FIRST_RUN: FirstRun = INERT;
```

- [ ] **Step 4: The row.** In `src/components/shell/side-nav.tsx` add the imports

```tsx
import { useFirstRun } from "@/components/home-next/first-run/first-run-provider";
import { TenArcs } from "@/components/home-next/first-run/ten-arcs";
import { isBuilding, litOf } from "@/lib/funnel-v3/first-run-state";
import { FIRST_RUN_WORDS } from "@/lib/funnel-v3/first-run-words";
```

near the top of `SideNav` (after `const { collapsed, toggle } = useSideNavCollapse();`):

```tsx
  // Funnel v3's first run (spec 2026-12-10 part 2, desktop): while the buyer's audience builds, the Audience row
  // shows the small ring and "Building" and opens the build sheet (the centred dialog from 768).
  const firstRun = useFirstRun();
  const fr = firstRun.read;
  const building = fr !== null && (fr.build ? isBuilding(fr) : !fr.noAccount);
```

and in `SIDE_NAV_ORDER.map((id) => { … })`, right after `const active = …;`:

```tsx
        if (place.id === "audience" && building && fr) {
          const lit = litOf(fr);
          return (
            <Hint key={place.id} label={`${place.label} · ${FIRST_RUN_WORDS.sidebar.building}`} show={collapsed}>
              <button
                type="button"
                onClick={firstRun.openSheet}
                aria-label={collapsed ? `${place.label}, ${FIRST_RUN_WORDS.sidebar.building}` : undefined}
                data-first-run-nav=""
                className={rowClass(active, collapsed)}
              >
                <span aria-hidden className="flex size-[18px] shrink-0 items-center justify-center">
                  <TenArcs size={18} stroke={2} gapDeg={10} tone={(i) => ({ color: "var(--color-foreground)", opacity: i < lit ? 1 : 0.18 })} />
                </span>
                {!collapsed && (
                  <>
                    <span className="truncate">{place.label}</span>
                    <span className="ml-auto text-label text-foreground-secondary">{FIRST_RUN_WORDS.sidebar.building}</span>
                  </>
                )}
              </button>
            </Hint>
          );
        }
```

- [ ] **Step 5: Run it, expect PASS** — same command → green (the rest of the file too: without a provider the context is inert and the row is the link).

- [ ] **Step 6: Commit**

```bash
git add src/components/shell/side-nav.tsx src/components/shell/__tests__/side-nav.test.tsx src/components/home-next/first-run/first-run-provider.tsx
git commit -m "feat(funnel-v3): the sidebar's Audience row shows the build and opens the build sheet"
```

---

### Task 21: The first run in a real browser (Playwright, production build, 390×844 and 1440×900)

**Files:**
- Create: `e2e/funnel-v3-first-run.spec.ts`

**Interfaces:**
- Consumes: everything above; part 1's `FUNNEL_V3=preview` and `/?funnel=v3` opt-in cookie; the `chromium` project's signed-in state (`e2e/auth.setup.ts`, which needs `E2E_USER_EMAIL` / `E2E_USER_PASSWORD` in the environment: the owner's; never read from a file). Part 1's `testIgnore` for the `chromium` project matches `funnel-v3.spec.ts` only, so this file runs there.
- Produces: the walk the spec asks for — `/home?funnel=paid` → "Starting your trial…" → the trial toast → the status line and counts → a reload mid-build keeps the ring and the count → the ready toast → the first Test sent on the latest post → the result card → the build sheet → Open → the confirm line; the no-account niche path; the desktop sidebar's building note; `status=failed` back to the locked screen. Screenshots in `test-results/funnel-v3-first-run/`.

The read is a script the test moves through by hand (`state.stage`), so every wait is on a real poll of the real provider; the build and the Test are stubbed at the network edge (`/api/funnel/first-run`, `/api/subscription`, `/api/account-posts/latest`, `/api/threads/new`, `/api/threads/t-e2e`, `/api/analyze`, the cover's address). Nothing is built, run, mailed or billed.

- [ ] **Step 1: Write the spec** (`e2e/funnel-v3-first-run.spec.ts`)

```ts
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

/*
 * Funnel v3's first run on a production build (spec 2026-12-10 part 2, "Testing"), the server on preview:
 *   NEXT_PUBLIC_NEW_LOOK=true npm run build
 *   FUNNEL_V3=preview npx next start -H 127.0.0.1 -p 3049
 *   E2E_BASE_URL=http://127.0.0.1:3049 npx playwright test --config=e2e/playwright.config.ts --project=chromium e2e/funnel-v3-first-run.spec.ts
 * Signed in as the e2e account. Its first-run read, the Test and the cover are stubbed here.
 */

const VIEWPORTS = [
  { name: "phone", viewport: { width: 390, height: 844 } },
  { name: "desktop", viewport: { width: 1440, height: 900 } },
] as const;
const OUT = "test-results/funnel-v3-first-run";
const COVER = "https://cover.attila.test/latest.webp";
const LATEST = "https://www.tiktok.com/@meals.with.sierra/video/7391234567890123456";
const YESTERDAY = new Date(Date.now() - 86_400_000).toISOString();

type Stage = "trial" | "niche" | "queued" | "read4" | "read12" | "ready" | "running" | "result";
type State = { stage: Stage; noAccount: boolean; confirm: boolean; posts: Array<Record<string, unknown>>; analyze: Array<Record<string, unknown>> };

function readAt(stage: Stage, noAccount: boolean) {
  const build = (over: Record<string, unknown>) => ({
    id: "b-e2e", kind: noAccount ? "described" : "account", status: "running", step: 0, videosRead: 0, avatarUrl: null,
    displayName: null, coverUrl: null, audienceId: null, handle: noAccount ? null : "meals.with.sierra", retrying: false, ...over,
  });
  const testOf = (over: Record<string, unknown>) => ({ status: "waiting", subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null, ...over });
  const ready = { status: "done", step: 3, videosRead: noAccount ? 0 : 12, displayName: noAccount ? null : "Sierra", coverUrl: noAccount ? null : COVER, audienceId: "aud-e2e" };
  const byStage: Record<Stage, { build: unknown; test: unknown }> = {
    trial: { build: null, test: testOf({}) },
    niche: { build: null, test: testOf({}) },
    queued: { build: build({ status: "queued" }), test: testOf({}) },
    read4: { build: build({ step: 1, videosRead: 4, displayName: "Sierra", coverUrl: COVER }), test: testOf({}) },
    read12: { build: build({ step: 2, videosRead: 12, displayName: "Sierra", coverUrl: COVER }), test: testOf({}) },
    ready: { build: build(ready), test: testOf({ status: "ready" }) },
    running: { build: build(ready), test: testOf({ status: "running", subject: "latest", resultId: "r-e2e" }) },
    result: {
      build: build(ready),
      test: testOf({ status: "done", subject: "latest", resultId: "r-e2e", headline: "A third leave by 0:03.", completion: 20, views: 604, postedAt: YESTERDAY }),
    },
  };
  return {
    plan: stage !== "trial",
    goal: "grow",
    platform: noAccount ? null : "tiktok",
    handle: noAccount ? null : "meals.with.sierra",
    noAccount,
    email: { address: "e2e+v3@example.com", confirmed: true, pending: false },
    ...byStage[stage],
  };
}

async function stub(page: Page, state: State) {
  await page.route("**/api/funnel/first-run**", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const body = JSON.parse(req.postData() ?? "{}") as Record<string, unknown>;
      state.posts.push(body);
      if (body.action === "test_started") state.stage = "running";
      if (body.action === "niche") state.stage = "queued";
      return route.fulfill({ status: 204 });
    }
    if (state.confirm) return route.fulfill({ json: { userId: "u-e2e", firstRun: null, confirm: { email: "e2e+v3@example.com" } } });
    return route.fulfill({ json: { userId: "u-e2e", firstRun: readAt(state.stage, state.noAccount), confirm: null } });
  });
  await page.route("**/api/subscription", (r) => r.fulfill({ json: { tier: "starter", isTrial: true } }));
  await page.route("**/api/account-posts/latest**", (r) => r.fulfill({ json: { url: LATEST, coverUrl: COVER, postedAt: YESTERDAY, views: 604 } }));
  await page.route("**/api/threads/new", (r) => r.fulfill({ json: { threadId: "t-e2e" } }));
  await page.route("**/api/threads/t-e2e", (r) => r.fulfill({ json: {} }));
  await page.route("**/api/analyze", (r) => {
    state.analyze.push(JSON.parse(r.request().postData() ?? "{}") as Record<string, unknown>);
    return r.fulfill({ json: { id: "r-e2e" } });
  });
  await page.route(COVER, (r) => r.fulfill({ path: path.join(__dirname, "../public/landing/vs/flop.webp"), contentType: "image/webp" }));
}

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${OUT}/${name}.png`, animations: "disabled", caret: "hide", clip: { x: 0, y: 0, ...page.viewportSize()! } });

const fresh = (): State => ({ stage: "trial", noAccount: false, confirm: false, posts: [], analyze: [] });

for (const v of VIEWPORTS) {
  test.describe(`funnel v3 first run (${v.name})`, () => {
    test.use({ viewport: v.viewport });

    test("paid → building → ready → the first Test → the result → the sheet → Open → the confirm line", async ({ page }) => {
      test.setTimeout(150_000);
      const state = fresh();
      await stub(page, state);
      await page.goto("/?funnel=v3");
      await page.goto("/home?funnel=paid");

      const status = page.locator("[data-first-run-status]");
      await expect(status).toHaveText("Starting your trial…");
      await shot(page, `${v.name}-1-starting`);

      state.stage = "queued";
      await expect(page.getByText("Trial started · $1 paid")).toBeVisible({ timeout: 30_000 });
      await expect(status).toHaveText("Building your audience");

      state.stage = "read4";
      await expect(status).toHaveText("Building your audience · 4 videos read", { timeout: 10_000 });
      if (v.name === "desktop") await expect(page.locator("[data-first-run-nav]")).toContainText("Building");
      await shot(page, `${v.name}-2-building`);

      // A reload mid-build keeps the ring and the count (the server holds them).
      await page.reload();
      await expect(status).toHaveText("Building your audience · 4 videos read");
      await expect(page.locator("[data-first-run-face]").first()).toHaveAttribute("data-first-run-face", "3");

      state.stage = "read12";
      await expect(status).toHaveText("Building your audience · 12 videos read", { timeout: 10_000 });
      await expect(page.locator('section[data-first-test="pending"] img')).toHaveAttribute("src", COVER);

      state.stage = "ready";
      await expect(page.getByText("Your simulated audience is ready")).toBeVisible({ timeout: 10_000 });
      await expect.poll(() => state.analyze.length, { timeout: 10_000 }).toBe(1);
      expect(state.analyze[0]).toMatchObject({ input_mode: "video_url", video_url: LATEST });
      expect(state.posts.map((p) => p.action)).toContain("test_started");
      await expect(page.getByText("Playing it to your simulated audience").first()).toBeVisible({ timeout: 15_000 });
      await shot(page, `${v.name}-3-playing`);

      state.stage = "result";
      await expect(page.getByText("A third leave by 0:03.")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText("20%")).toBeVisible();
      await expect(page.getByText("604")).toBeVisible();
      await expect(page.getByText("views so far")).toBeVisible();
      await expect(page.getByText("Your first result is in")).toBeVisible();
      await shot(page, `${v.name}-4-result`);

      await status.click();
      await expect(page.getByRole("heading", { name: "Your audience is ready" })).toBeVisible();
      await expect(page.getByText("Your first result is in. It's on Home.")).toBeVisible();
      await shot(page, `${v.name}-5-sheet`);
      await page.keyboard.press("Escape");

      await page.getByRole("button", { name: "Open" }).click();
      await expect(page).toHaveURL(/\/simulation\/r-e2e/);
      await expect.poll(() => state.posts.map((p) => p.action)).toContain("result_seen");

      state.confirm = true;
      await page.goto("/home");
      await expect(page.getByText("Confirm your email to keep your account")).toBeVisible({ timeout: 10_000 });
      await shot(page, `${v.name}-6-confirm-line`);
    });

    test("no account: the niche, then the build from it, then the first video", async ({ page }) => {
      const state: State = { ...fresh(), stage: "niche", noAccount: true };
      await stub(page, state);
      await page.goto("/?funnel=v3");
      await page.goto("/home?funnel=paid");
      await expect(page.getByLabel("What's your niche?")).toBeVisible();
      await shot(page, `${v.name}-7-niche`);
      await page.getByLabel("What's your niche?").fill("busy parents who meal-prep");
      await page.getByRole("button", { name: "Build my audience" }).click();
      await expect(page.locator("[data-first-run-status]")).toHaveText("Building your audience from your niche", { timeout: 10_000 });
      expect(state.posts).toContainEqual({ action: "niche", description: "busy parents who meal-prep" });
      state.stage = "ready";
      await expect(page.getByText("Add one to test it on them")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText("Your first video")).toBeVisible();
      expect(state.analyze).toHaveLength(0);
      await shot(page, `${v.name}-8-first-video`);
    });
  });
}

test("Whop's failed off-site payment goes back to the locked screen", async ({ page }) => {
  const res = await page.request.get("/home?funnel=paid&status=failed", { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(res.headers().location).toBe("/start?step=locked&payment=failed");
});
```

- [ ] **Step 2: Build and run** (one server, stopped afterwards):

```bash
NEXT_PUBLIC_NEW_LOOK=true npm run build
FUNNEL_V3=preview npx next start -H 127.0.0.1 -p 3049 &   # note the PID; check the port first: lsof -ti:3049 -sTCP:LISTEN
E2E_BASE_URL=http://127.0.0.1:3049 npx playwright test --config=e2e/playwright.config.ts --project=chromium e2e/funnel-v3-first-run.spec.ts
kill <PID>; lsof -ti:3049 -sTCP:LISTEN   # must print nothing
```

Expected: every test passes. Fix and re-run on failure (no `test.only`, no retries added). If the `Location` header comes back absolute (`http://127.0.0.1:3049/start?…`), compare its path and query instead.

- [ ] **Step 3: Look at the screenshots** (`test-results/funnel-v3-first-run/*.png`, read each image) next to the v6 boards (artifact `Pn1ZwmEujxsTc8QbEqe8oj`, `project/Main.dc.html` for the phone, `project/Desktop.dc.html` for the desktop; the Home states with their ring, status line, first Test card, sheet and toasts). On the phone: one screen, nothing scrolls, nothing under the field, the card where the carousel was, the result card's tiles as After posting's. On desktop: the face over the greeting, the card in the 720 column, the sidebar's "Building". Note every visible difference in the progress notes; fix the ones that are bugs (spacing, cut text, overflow, the page scrolling on the phone); list the rest for the owner.

- [ ] **Step 4: Commit**

```bash
git add e2e/funnel-v3-first-run.spec.ts
git commit -m "test(funnel-v3): the first run on a production build, phone and desktop"
```

---

### Task 22: Final verification

- [ ] **Step 1:** `npx tsc --noEmit -p .` → no errors.
- [ ] **Step 2:** `NEXT_PUBLIC_NEW_LOOK=true npm run build` → succeeds (a `next build` can fail where `tsc` passes).
- [ ] **Step 3:** The full suite: `NODE_OPTIONS=--no-experimental-webstorage npx vitest run` → green. A failure is read, not re-run into green; the known flakes (`suite-flakes-scraping-omni`) are re-run alone before being called flakes.
- [ ] **Step 4:** `npm run lint` → no new errors in the touched files.
- [ ] **Step 5:** Both parts' Playwright on that build (one server, `FUNNEL_V3=preview`, stopped afterwards): part 1's `--project=funnel-v3` (its `e2e/funnel-v3.spec.ts`) and this one's `--project=chromium e2e/funnel-v3-first-run.spec.ts`; then the landing suite with `FUNNEL_V3` unset (`--project=landing`) → the landing as today.
- [ ] **Step 6:** `FUNNEL_V3=off` (unset) on the same build: open `/home` signed in (Task 21's stubs not loaded) and check that no `/api/funnel/first-run` request is made and Home is as today (the carousel, no ring); a screenshot beside one from `main`.
- [ ] **Step 7:** Report: the commits, the test counts, the screenshots, and what was not verified (below and "Later"). No push.

---

## Later (owner 2026-12-10: noted, done later; not tasks here)

1. **The migration** (Task 1, Step 7): apply `20261210130000_funnel_v3_builds.sql` and run its check in the Supabase SQL editor, on the owner's word, after part 1's `20261210120000_funnel_v3_leads.sql`.
2. **Before `preview`, probe (a), the confirm link:** an anonymous throwaway user adds a `+alias` email (`updateUser`), the edited template's button is opened in another browser, and `/auth/confirm` signs it in as the same user id (compare `auth.users.id`; check `is_anonymous` turns false). Also note how long the link stays valid (the project's OTP expiry).
3. **Before `preview`, probe (b), one real build through the runner** with the tab never opened: queue it for a throwaway user (Home's read or `POST /api/builds/run` with the cron secret), time `queued → done` from the row's `started_at` / `finished_at` and `build_ready.seconds`, and read its Apify cost (`usageTotalUsd`) in the usage ledger.
4. **Before `preview`:** the Supabase dashboard's "Change email address" template becomes "Confirm your email for Attila": the code (`{{ .Token }}`) and a button to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change&next=/home`; "Confirm email" stays on (12-07).
5. **Live, part 1's walk continued (spec "Testing"):** after the $1 inside TikTok's in-app browser, Home shows at once; close the app mid-build; the ready mail arrives; its button and the confirm mail's button open Attila signed in, in Safari.
6. Part 1's "Later" items: Resend (no ready mail is sent before `RESEND_API_KEY`), the postal address, `LANDING_MOCK_PROOF=off`, Vercel Pro after 2026-12-17 (the 15-minute cron also recovers builds; on a daily cron a stalled build would wait up to a day).

## Not verified by this plan (say so when reporting)

- `/auth/confirm` with a real `email_change` token hash in a second browser (probe a), and whether "Secure email change" asks the old address too (an anonymous user has none).
- A real build through `POST /api/builds/run` on Vercel: `after()` keeping the function alive to `maxDuration` 300 after the 202, its time and cost (probe b).
- The ready mail's magic link: Supabase's `generateLink` answer shape (`properties.hashed_token`) is from its documentation; the link's lifetime is the project's OTP expiry (default one hour), after which the button lands on `/login` with `CONFIRM_FAILED`.
- The plan move from the confirm sheet end to end (part 1 turned on `whop_email`; the move itself is the 12-08 code, tested there).
- Real Mobile Safari (the phone frame and the sheet over the keyboard): part 1's recipe, not run here.

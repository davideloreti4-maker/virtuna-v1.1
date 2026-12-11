-- Funnel v3, part 2 (spec docs/superpowers/specs/2026-12-10-funnel-v3-first-run-design.md, "The build runs on the
-- server"): the buyer's audience build as a row the server runs, and the first run's columns on funnel_leads.
-- Apply once in the Supabase SQL editor after 20261210150000_funnel_v3_leads.sql. Never `supabase db push`.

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
-- Every row by its user (the index above covers active rows only): the build count's read, the cascade of a user's
-- delete, the RLS policy's filter.
create index if not exists audience_builds_user_id_idx on public.audience_builds (user_id);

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
-- The lead by its build: the ready mail's join, and `on delete set null` when a build row goes.
create index if not exists funnel_leads_build_id_idx on public.funnel_leads (build_id);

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

-- A running build whose heartbeat stopped. One that already saved its audience (the runner writes `audience_id` the
-- moment the run reports `done`, before its best-effort tail and its last write) is done: running it again would
-- scrape and pay twice. It keeps its attempts; the ready mail comes from `pick_ready_mails` (finished_at is now).
-- Any other is queued once more while it has an attempt left, else failed.
create or replace function public.recover_stale_audience_builds(p_stale_before timestamptz)
returns setof public.audience_builds
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.audience_builds
     set status = case when audience_id is not null then 'done' when attempts < 2 then 'queued' else 'failed' end,
         step = case when audience_id is not null then 3 else step end,
         error = case when audience_id is not null then null else 'stalled' end,
         heartbeat_at = now(),
         finished_at = case when audience_id is null and attempts < 2 then null else now() end
   where status = 'running' and heartbeat_at < p_stale_before
  returning *;
$$;

-- The ready mail's pick and stamp in one statement: a done build, Home not seen since p_seen_before nor since the
-- build finished (whoever watched it finish got the toast, so a later cron never mails them), never sent, not
-- unsubscribed. p_user null: every due lead (the cron); else that user's (the runner).
-- Bounded as part 1's claims are: at most p_limit leads, oldest finished first, and only builds finished in the last
-- 72 hours (a done build without finished_at is never picked). A stamped lead is mailed or un-stamped by the caller
-- within its run, so a run cut off by the route's time limit strands at most one batch. `for update of f skip locked`:
-- two concurrent picks never stamp the same lead (the second skips rows the first still holds, and a row the first
-- already stamped and committed is re-checked as it is locked, where `ready_mail_at is null` no longer holds); only
-- funnel_leads rows are locked, never the build.
-- The two-argument version is dropped first: left beside this one, a call naming two arguments would be ambiguous.
drop function if exists public.pick_ready_mails(timestamptz, uuid);
create or replace function public.pick_ready_mails(p_seen_before timestamptz, p_user uuid default null, p_limit int default 10)
returns table (user_id uuid, email text, handle text, no_account boolean, funnel_session_id uuid, build_id uuid)
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.funnel_leads l
     set ready_mail_at = now(), updated_at = now()
   where l.user_id in (
     select f.user_id
       from public.funnel_leads f
       join public.audience_builds b on b.id = f.build_id
      where b.status = 'done'
        and b.finished_at > p_seen_before - interval '72 hours'
        and f.ready_mail_at is null
        and f.unsubscribed_at is null
        and f.email is not null
        and (f.last_seen_at is null or f.last_seen_at < least(p_seen_before, b.finished_at))
        and (p_user is null or f.user_id = p_user)
      order by b.finished_at
      limit p_limit
      for update of f skip locked
   )
  returning l.user_id, l.email, l.handle, l.no_account, l.funnel_session_id, l.build_id;
$$;

revoke all on function public.claim_audience_build(uuid) from public, anon, authenticated;
grant execute on function public.claim_audience_build(uuid) to service_role;
revoke all on function public.recover_stale_audience_builds(timestamptz) from public, anon, authenticated;
grant execute on function public.recover_stale_audience_builds(timestamptz) to service_role;
revoke all on function public.pick_ready_mails(timestamptz, uuid, int) from public, anon, authenticated;
grant execute on function public.pick_ready_mails(timestamptz, uuid, int) to service_role;

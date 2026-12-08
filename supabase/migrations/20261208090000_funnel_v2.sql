-- The $1 funnel in the app (spec docs/superpowers/specs/2026-12-07-funnel-redesign-design.md).

-- 1. One precomputed teaser per niche tile (+ 'something-else'). Filled by scripts/precompute-niche-teasers.ts.
create table if not exists public.niche_teasers (
  niche text primary key check (niche ~ '^[a-z0-9-]{1,40}$'),
  label text not null,
  outlier_count integer not null check (outlier_count >= 0),
  covers jsonb not null,
  teaser_teardown_id uuid not null,
  teaser_cover_url text not null,
  teaser_video_url text not null,
  result jsonb not null,
  audience jsonb not null,
  sort integer not null,
  engine_version text not null,
  computed_at timestamptz not null default now()
);
alter table public.niche_teasers enable row level security;
drop policy if exists "niche_teasers are readable by anyone" on public.niche_teasers;
create policy "niche_teasers are readable by anyone"
  on public.niche_teasers for select to anon, authenticated using (true);
-- No insert/update/delete policy: only the service role writes.
revoke insert, update, delete, truncate on public.niche_teasers from anon, authenticated;

-- 2. Whop's buyer email on the grant (the webhook writes it).
alter table public.user_subscriptions add column if not exists whop_email text;
create index if not exists user_subscriptions_whop_email_idx on public.user_subscriptions (lower(whop_email));

-- 3. Move a paid plan from an unclaimed anonymous user to the signed-in account whose email paid for it.
create or replace function public.move_paid_anonymous_plan(p_to uuid, p_email text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  src public.user_subscriptions%rowtype;
  dst public.user_subscriptions%rowtype;
  dst_trial timestamptz;
begin
  if p_to is null or p_email is null or length(trim(p_email)) = 0 then
    return 'none';
  end if;

  select s.* into src
    from public.user_subscriptions s
    join auth.users u on u.id = s.user_id
   where u.is_anonymous
     and s.user_id <> p_to
     and lower(s.whop_email) = lower(trim(p_email))
     and s.status = 'active'
     and s.virtuna_tier <> 'free'
   order by s.updated_at desc nulls last
   limit 1
   for update of s;
  if not found then
    return 'none';
  end if;

  select * into dst from public.user_subscriptions where user_id = p_to for update;
  if found then
    -- Any paid tier is a plan, whatever the status: past_due keeps its tier while Whop retries the charge.
    if dst.virtuna_tier <> 'free' then
      return 'target-has-plan';
    end if;
    -- The account's own row goes; its one-trial stamp stays (hasUsedTrial reads trial_used_at || trial_started_at).
    dst_trial := coalesce(dst.trial_used_at, dst.trial_started_at);
    delete from public.user_subscriptions where id = dst.id;
  end if;

  update public.user_subscriptions
     set user_id = p_to,
         trial_used_at = coalesce(src.trial_used_at, dst_trial),
         updated_at = now()
   where id = src.id;
  return 'moved';
end;
$$;
revoke all on function public.move_paid_anonymous_plan(uuid, text) from public, anon, authenticated;
grant execute on function public.move_paid_anonymous_plan(uuid, text) to service_role;

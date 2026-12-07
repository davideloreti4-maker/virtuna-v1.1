-- Proves 20261208090000_funnel_v2.sql on the real schema. Everything is rolled back.
begin;

insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values
  ('00000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-0000000000b1', 'authenticated', 'authenticated', 'buyer@example.com', false, now(), now()),
  ('00000000-0000-4000-8000-0000000000c1', 'authenticated', 'authenticated', 'member@example.com', false, now(), now());

insert into public.user_subscriptions (user_id, virtuna_tier, status, is_trial, whop_email)
values
  ('00000000-0000-4000-8000-0000000000a1', 'starter', 'active', true, 'Buyer@Example.com'),
  ('00000000-0000-4000-8000-0000000000c1', 'pro', 'active', false, 'member@example.com');

do $$
begin
  assert public.move_paid_anonymous_plan('00000000-0000-4000-8000-0000000000c1', 'buyer@example.com') = 'target-has-plan',
    'an account with a plan keeps it';
  assert public.move_paid_anonymous_plan('00000000-0000-4000-8000-0000000000b1', 'nobody@example.com') = 'none',
    'no matching purchase';
  assert public.move_paid_anonymous_plan('00000000-0000-4000-8000-0000000000b1', ' BUYER@example.com ') = 'moved',
    'case and spaces do not matter';
  assert (select user_id from public.user_subscriptions where whop_email = 'Buyer@Example.com')
    = '00000000-0000-4000-8000-0000000000b1', 'the row moved';
  assert public.move_paid_anonymous_plan('00000000-0000-4000-8000-0000000000b1', 'buyer@example.com') = 'none',
    'a moved plan is not moved twice';
end $$;

-- An account that already used its trial (free row, stamped) claims a full-price anonymous purchase (no stamp).
insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values
  ('00000000-0000-4000-8000-0000000000a2', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-0000000000d1', 'authenticated', 'authenticated', 'former@example.com', false, now(), now());

insert into public.user_subscriptions (user_id, virtuna_tier, status, is_trial, whop_email, trial_used_at)
values
  ('00000000-0000-4000-8000-0000000000a2', 'pro', 'active', false, 'former@example.com', null),
  ('00000000-0000-4000-8000-0000000000d1', 'free', 'active', false, null, '2026-11-01 00:00:00+00');

do $$
begin
  assert public.move_paid_anonymous_plan('00000000-0000-4000-8000-0000000000d1', 'former@example.com') = 'moved',
    'a free row does not block the move';
  assert (select trial_used_at from public.user_subscriptions where user_id = '00000000-0000-4000-8000-0000000000d1')
    is not null, 'the moved row keeps the account''s trial-used stamp';
  assert (select trial_used_at from public.user_subscriptions where user_id = '00000000-0000-4000-8000-0000000000d1')
    = timestamptz '2026-11-01 00:00:00+00', 'the stamp is the account''s own, unchanged';
end $$;

-- A past_due account keeps its tier while Whop retries the charge: it has a plan, and its row is never touched.
insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values
  ('00000000-0000-4000-8000-0000000000a3', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-0000000000e1', 'authenticated', 'authenticated', 'pastdue@example.com', false, now(), now());

insert into public.user_subscriptions (user_id, virtuna_tier, status, is_trial, whop_email)
values
  ('00000000-0000-4000-8000-0000000000a3', 'starter', 'active', true, 'late@example.com'),
  ('00000000-0000-4000-8000-0000000000e1', 'pro', 'past_due', false, 'pastdue@example.com');

do $$
declare
  before jsonb := (select to_jsonb(s) from public.user_subscriptions s
                    where s.user_id = '00000000-0000-4000-8000-0000000000e1');
begin
  assert public.move_paid_anonymous_plan('00000000-0000-4000-8000-0000000000e1', 'late@example.com') = 'target-has-plan',
    'a past_due account has a plan';
  assert (select to_jsonb(s) from public.user_subscriptions s
           where s.user_id = '00000000-0000-4000-8000-0000000000e1') = before,
    'the past_due row is unchanged';
  assert (select user_id from public.user_subscriptions where whop_email = 'late@example.com')
    = '00000000-0000-4000-8000-0000000000a3', 'the anonymous purchase stays where it was';
end $$;

-- Only the server may move a plan, and only from an anonymous user.
do $$
begin
  assert not has_function_privilege('anon', 'public.move_paid_anonymous_plan(uuid,text)', 'execute'),
    'anon cannot execute';
  assert not has_function_privilege('authenticated', 'public.move_paid_anonymous_plan(uuid,text)', 'execute'),
    'authenticated cannot execute';
  assert has_function_privilege('service_role', 'public.move_paid_anonymous_plan(uuid,text)', 'execute'),
    'service_role can execute';
  assert public.move_paid_anonymous_plan('00000000-0000-4000-8000-0000000000b1', 'member@example.com') = 'none',
    'a non-anonymous owner''s plan never moves';
  assert (select user_id from public.user_subscriptions where whop_email = 'member@example.com')
    = '00000000-0000-4000-8000-0000000000c1', 'member''s row stays on member';
end $$;

insert into public.niche_teasers (niche, label, outlier_count, covers, teaser_teardown_id, teaser_cover_url,
  teaser_video_url, result, audience, sort, engine_version)
values ('comedy', 'Comedy', 80, '[]', gen_random_uuid(), 'https://x/c.jpg', 'https://www.tiktok.com/@a/video/1',
  '{}', '{}', 0, 'check');
set local role anon;
do $$ begin assert (select count(*) from public.niche_teasers where niche = 'comedy') = 1, 'anon can read'; end $$;
reset role;

rollback;

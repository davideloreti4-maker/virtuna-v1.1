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

insert into public.niche_teasers (niche, label, outlier_count, covers, teaser_teardown_id, teaser_cover_url,
  teaser_video_url, result, audience, sort, engine_version)
values ('comedy', 'Comedy', 80, '[]', gen_random_uuid(), 'https://x/c.jpg', 'https://www.tiktok.com/@a/video/1',
  '{}', '{}', 0, 'check');
set local role anon;
do $$ begin assert (select count(*) from public.niche_teasers where niche = 'comedy') = 1, 'anon can read'; end $$;
reset role;

rollback;
